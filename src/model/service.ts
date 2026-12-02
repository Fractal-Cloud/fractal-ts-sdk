/**
 * service.ts — LiveSystem operations against the Fractal Cloud API.
 *
 * Builds the API payload from the model LiveSystem, submits (create or update),
 * and — in `wait` mode — polls to Active, emitting the canonical SDK wait-mode log
 * lines (see ~/Projects/CLAUDE.md "SDK — Wait Mode Log Format").
 *
 * A LiveSystem is a different entity from a Blueprint, so these operations touch
 * `/livesystems` ONLY. Registering the blueprint a LiveSystem instantiates is a
 * separate operation (`cloud.blueprints.create`, see client.ts) — deploying must
 * never publish one as a side effect, because a LiveSystem knows only resolved
 * Offers and would therefore register a vendor-locked blueprint.
 *
 * Reached through the client (client.ts), which holds credentials and base URL.
 *
 * NOTE: not runtime-verified here (no Fractal Cloud credentials) — covered by
 * mocked-HTTP unit tests in client.test.ts; smoke against the live API with real
 * credentials before release.
 */
import {withRetryLogging} from './retry';
import superagent from 'superagent';
import type {LiveSystem} from './core';
import {
  apiUrl,
  authHeaders,
  bcString,
  pathSegment,
  versionString,
  sleep,
  elapsedSec,
  log,
} from './http';
import type {ApiConfig} from './http';
import {FractalApiError, sanitizeApiError, send} from './api-error';
import type {ParameterValidationResult} from './validation/parameter_validation_result';
import {LiveSystemValidationError} from './validation/live_system_validation_error';
import {LiveSystemStructureError} from './validation/live_system_structure_error';
import {liveSystemProblems} from './live_system_problems';
import {LiveSystemConflictError} from './live_system_conflict_error';

const DEFAULT_POLL_INTERVAL_MS = 5_000;
const DEFAULT_TIMEOUT_MS = 600_000;
const TERMINAL_FAILURE_STATUSES = ['FailedMutation', 'Error'];

export type DeployOptions = {
  mode: 'wait' | 'fire-and-forget';
  quiet?: boolean;
  /**
   * Skip the control plane's parameter validation that runs before the Live
   * System is submitted. The control plane still checks the create or update
   * itself; this only drops the early, side-effect-free check.
   */
  skipValidation?: boolean;
  pollIntervalMs?: number;
  timeoutMs?: number;
  /**
   * Update the Live System only if it is still the one that was read: the
   * `etag` of {@link LiveSystemState} (from `cloud.liveSystems.outputs`), sent
   * verbatim as `If-Match`. When it changed since, or no longer exists, the
   * deploy throws a `LiveSystemConflictError` and nothing is written. Absent
   * (or `undefined`, as `etag` is when the control plane serves none), the
   * deploy is unconditional.
   */
  ifMatch?: string;
};

/** Reconciliation state + published output fields of a single deployed component. */
export type ComponentState = {
  status: string;
  /**
   * Output fields the agent published for this component — vendor-agnostic and identical in shape
   * across clouds. For a VM this includes `privateIp`, `publicIp`, `region`, `machineType`, etc.
   * (see the VM output-field contract). Never contains raw secrets — only references.
   */
  outputFields: Record<string, string>;
  /** The provider the component's offer is realized on (`AWS`, `GCP`, `Azure`, `CaaS`, …). */
  provider?: string;
};

/**
 * A deployed LiveSystem's state: its overall status plus every component's status and output
 * fields, keyed by component id. The shape is identical regardless of vendor — a consumer reads
 * `state.components['vllm-host'].outputFields.privateIp` without knowing the cloud.
 */
export type LiveSystemState = {
  status: string;
  components: Record<string, ComponentState>;
  /** The Fractal it instantiates, `<boundedContext>/<fractal>:<version>`. */
  fractalId?: string;
  /**
   * The Live System's entity tag as the control plane served it (opaque, quoted),
   * for `deploy(ls, {ifMatch: state.etag})`. Undefined when none is served.
   */
  etag?: string;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

// `GET /livesystems/{id}` (fractal-livesystems `LiveSystemDto`): the Live System
// itself, with NO components; they belong to its current mutation.
type LiveSystemBody = {
  status?: string;
  fractalId?: string;
  currentMutationId?: string;
};

// `GET /livesystems/{id}/mutations/{mutationId}` (`LiveSystemMutationDto`): the
// mutation's components keyed by id.
type ComponentBody = {
  status?: string;
  outputFields?: Record<string, unknown>;
  provider?: string;
};
type MutationBody = {
  componentsById?: Record<string, ComponentBody>;
};

const toLiveSystemState = (
  body: LiveSystemBody,
  etag: string | undefined,
  mutation: MutationBody | undefined,
): LiveSystemState => {
  const components: Record<string, ComponentState> = {};
  for (const [id, c] of Object.entries(mutation?.componentsById ?? {})) {
    if (!isRecord(c)) {
      continue;
    }
    const outputFields: Record<string, string> = {};
    for (const [key, value] of Object.entries(c.outputFields ?? {})) {
      // Output fields are string-valued by contract; coerce defensively so the typed shape holds. A
      // structured value becomes its JSON, which a caller can parse back, never `[object Object]`.
      outputFields[key] =
        value === null || value === undefined
          ? ''
          : typeof value === 'object'
            ? JSON.stringify(value)
            : String(value);
    }
    components[id] = {
      status: c.status ?? '',
      outputFields,
      ...(typeof c.provider === 'string' ? {provider: c.provider} : {}),
    };
  }
  return {
    status: body.status ?? '',
    components,
    ...(typeof body.fractalId === 'string' ? {fractalId: body.fractalId} : {}),
    ...(etag === undefined ? {} : {etag}),
  };
};

// ── id formatting (matches the Fractal Cloud API contract) ───────────────────
const liveSystemId = (ls: LiveSystem): string =>
  `${bcString(ls.boundedContext)}/${pathSegment(ls.name)}`;

/**
 * The path of a Live System given as the model or as its id string
 * `<ownerType>/<ownerId>/<boundedContext>/<name>`. Each part of a string id is
 * percent-encoded, and one that is not four non-empty parts, or has a `.` or
 * `..` part, is refused: it would name another path.
 */
const liveSystemPath = (target: LiveSystem | string): string => {
  if (typeof target !== 'string') {
    return liveSystemId(target);
  }
  const parts = target.split('/');
  if (
    parts.length !== 4 ||
    parts.some(p => p === '' || p === '.' || p === '..')
  ) {
    throw new Error(
      `'${target}' is not a Live System id: expected ` +
        '<ownerType>/<ownerId>/<boundedContext>/<name>.',
    );
  }
  return parts.map(pathSegment).join('/');
};

/** The Fractal (blueprint) this LiveSystem instantiates. Referenced by id only —
 *  the blueprint itself is registered by a separate operation. */
const fractalApiId = (ls: LiveSystem): string =>
  `${bcString(ls.boundedContext)}/${pathSegment(ls.fractalName)}:${versionString(ls.version)}`;

// ── payload ──────────────────────────────────────────────────────────────────
const buildBody = (ls: LiveSystem) => ({
  liveSystemId: liveSystemId(ls),
  fractalId: fractalApiId(ls),
  blueprintMap: ls.components.reduce(
    (acc, c) => {
      acc[c.id] = {
        type: c.type,
        id: c.id,
        displayName: c.displayName,
        provider: c.provider,
        deliveryModel: c.deliveryModel,
        // Only a referencing component carries the key, so every other body is
        // unchanged byte for byte.
        ...(c.reference === undefined
          ? {}
          : {
              reference: {
                liveSystemId: c.reference.liveSystemId,
                componentId: c.reference.componentId,
              },
            }),
        parameters: c.parameters,
        dependencies: [...c.dependencies],
        links: c.links.map(l => ({
          componentId: l.componentId,
          settings: l.settings,
        })),
      };
      return acc;
    },
    {} as Record<string, unknown>,
  ),
  environment: {
    id: {
      type: ls.environment.ownerType ?? 'Personal',
      ownerId: ls.environment.ownerId ?? '',
      shortName: ls.environment.name ?? '',
    },
    parameters: {},
  },
});

// ── HTTP ─────────────────────────────────────────────────────────────────────
// The API rejects a LiveSystem whose Fractal (blueprint) is not registered
// (`reasonCode: BlueprintDoesNotExist`). Registering it is the caller's separate
// step — `cloud.blueprints.create(fractal)` — not something deploy does for them.
/**
 * Deploying no longer registers the blueprint, so "Fractal not registered" is now
 * a reachable first-run failure. The API reports it as `BlueprintDoesNotExist`,
 * which surfaces as an opaque HTTP error — rethrow it naming the call the caller
 * is missing.
 */
const withBlueprintHint = (
  err: FractalApiError,
  ls: LiveSystem,
): FractalApiError | Error => {
  // Reads the sanitized `reasonCode`, not `err.response.body`: by the time an
  // error reaches here it has been through the boundary in api-error.ts, which
  // drops the response object because it holds the credential header block.
  if (err.reasonCode !== 'BlueprintDoesNotExist') {
    return err;
  }
  // No `cause: err` — inspection follows cause chains, and a cause is one more
  // place a future refactor could reintroduce request state. Nothing is lost: the
  // sanitized error's own message is folded in instead.
  return new Error(
    `Fractal '${fractalApiId(ls)}' is not registered, so the Live System cannot ` +
      'reference it. A blueprint and a Live System are separate entities: register ' +
      `the blueprint first with \`cloud.blueprints.create(fractal)\`. (${err.message})`,
  );
};

/** Does the Live System exist already (so a deploy updates it)? */
const liveSystemExists = async (
  ls: LiveSystem,
  cfg: ApiConfig,
): Promise<boolean> => {
  const existing = await send(cfg, () =>
    superagent
      .get(apiUrl(cfg, `/livesystems/${liveSystemId(ls)}`))
      .ok(res => res.status === 200 || res.status === 404)
      .set(authHeaders(cfg)),
  );
  return existing.status === 200;
};

/** An issue carries what `enforceValidation` and the error message read from it. */
const isIssue = (v: unknown): boolean =>
  isRecord(v) &&
  typeof v.blocking === 'boolean' &&
  typeof v.severity === 'string' &&
  typeof v.message === 'string';

const isIssueList = (v: unknown): boolean =>
  Array.isArray(v) && v.every(isIssue);

const isComponentResult = (v: unknown): boolean =>
  isRecord(v) &&
  typeof v.componentId === 'string' &&
  Array.isArray(v.fields) &&
  v.fields.every(
    f => isRecord(f) && typeof f.field === 'string' && isIssueList(f.issues),
  );

/**
 * The whole shape the SDK reads, nested parts included: a 200 answer that is
 * partial or from a differently versioned control plane is treated like no
 * validation at all (warned, then submitted), never a TypeError mid-deploy.
 */
const isValidationResult = (body: unknown): body is ParameterValidationResult =>
  isRecord(body) &&
  typeof body.valid === 'boolean' &&
  isRecord(body.summary) &&
  typeof body.summary.errors === 'number' &&
  typeof body.summary.warnings === 'number' &&
  isIssueList(body.liveSystemIssues) &&
  Array.isArray(body.components) &&
  body.components.every(isComponentResult);

/**
 * Asks the control plane what creating (or updating) the Live System would
 * answer about its component parameters, without changing anything. Undefined
 * when the control plane offers no validation (an older one answers 404),
 * cannot answer (a 5xx, a network error, a timeout), or answers with a result
 * whose shape the SDK cannot read.
 */
const requestValidation = async (
  ls: LiveSystem,
  cfg: ApiConfig,
  exists: boolean,
): Promise<ParameterValidationResult | undefined> => {
  const url = exists
    ? apiUrl(cfg, `/livesystems/${liveSystemId(ls)}/validate`)
    : apiUrl(cfg, '/livesystems/validate');
  let res;
  try {
    res = await send(cfg, () =>
      superagent
        .post(url)
        .ok(r => r.status === 200 || r.status === 404 || r.status === 405)
        .set(authHeaders(cfg))
        .send(buildBody(ls)),
    );
  } catch (err) {
    // An early check the control plane could not answer (a server error, the
    // network, a timeout) is treated like no validation: the create or update
    // validates again. A 4xx is an answer, and is not swallowed.
    if (
      err instanceof FractalApiError &&
      (err.status === undefined || err.status >= 500)
    ) {
      return undefined;
    }
    throw err;
  }
  return res.status === 200 && isValidationResult(res.body)
    ? res.body
    : undefined;
};

/**
 * The control plane's parameter validation of a Live System, before it is
 * deployed: every component's parameters against the contract of its offer.
 * Undefined when the control plane offers no validation.
 */
export async function validateLiveSystem(
  ls: LiveSystem,
  cfg: ApiConfig,
): Promise<ParameterValidationResult | undefined> {
  assertWellFormed(ls);
  return requestValidation(ls, cfg, await liveSystemExists(ls, cfg));
}

/**
 * Refuse, before any request, a Live System no agent could reconcile as
 * written (see `liveSystemProblems`). `toLiveSystem` already refuses one; this
 * covers a Live System written or changed by hand, which the control plane
 * would store unchecked and leave in Instantiating.
 */
const assertWellFormed = (ls: LiveSystem): void => {
  const problems = liveSystemProblems(ls);
  if (problems.length > 0) {
    throw new LiveSystemStructureError(ls.name, problems);
  }
};

/**
 * Reports a validation result in wait mode (one summary line on failure, one
 * line per warning) and refuses the deploy when any issue is blocking.
 */
const enforceValidation = (
  ls: LiveSystem,
  result: ParameterValidationResult | undefined,
  quiet: boolean,
): void => {
  const system = liveSystemId(ls);
  if (result === undefined) {
    log(quiet, 'WARN', 'Live System validation unavailable, submitting', {
      system,
    });
    return;
  }
  const warnings = [
    ...result.liveSystemIssues.map(issue => ({
      issue,
      component: '',
      field: '',
    })),
    ...result.components.flatMap(c =>
      c.fields.flatMap(f =>
        f.issues.map(issue => ({
          issue,
          component: c.componentId,
          field: f.field,
        })),
      ),
    ),
  ].filter(w => !w.issue.blocking);
  // A component the control plane could not check (no contract yet, ...) is
  // not refused, but never passes for checked either.
  for (const c of result.components.filter(c => c.validated === false)) {
    log(quiet, 'WARN', 'Live System validation skipped a component', {
      system,
      component: c.componentId,
      reason: c.unvalidatedReason ?? 'unknown',
    });
  }
  // A non-blocking issue is reported, never dropped: a warning, or an error the
  // control plane does not enforce (report mode).
  for (const {issue, component, field} of warnings) {
    const kind = issue.severity === 'warn' ? 'warning' : 'error (not enforced)';
    log(quiet, 'WARN', `Live System validation ${kind}: ${issue.message}`, {
      system,
      ...(component === '' ? {} : {component}),
      ...(field === '' ? {} : {field}),
      code: issue.code,
    });
  }
  if (!result.valid) {
    log(quiet, 'ERROR', 'Live System validation failed', {
      system,
      errors: result.summary.errors,
      warnings: result.summary.warnings,
    });
    throw new LiveSystemValidationError(system, result);
  }
};

const submit = async (
  ls: LiveSystem,
  cfg: ApiConfig,
  exists: boolean,
  ifMatch: string | undefined,
): Promise<void> => {
  const id = liveSystemId(ls);
  const url = apiUrl(cfg, `/livesystems/${id}`);
  const body = buildBody(ls);
  if (!exists && ifMatch !== undefined) {
    // A conditional deploy updates the Live System that was read; creating one
    // instead would write what the caller never read.
    throw new LiveSystemConflictError(id, 'does not exist');
  }
  try {
    if (exists) {
      await send(cfg, () =>
        superagent
          .put(url)
          .set({
            ...authHeaders(cfg),
            ...(ifMatch === undefined ? {} : {'If-Match': ifMatch}),
          })
          .send(body),
      );
    } else {
      await send(cfg, () =>
        superagent
          .post(apiUrl(cfg, '/livesystems'))
          .set(authHeaders(cfg))
          .send(body),
      );
    }
  } catch (err) {
    // Sanitize here as well as inside `send`: a request builder that throws
    // SYNCHRONOUSLY (a bad URL, a mocked client) never reaches `send`'s try, so
    // this is the only place that would see the raw object.
    const sanitized = sanitizeApiError(err, cfg);
    if (sanitized.status === 412 && ifMatch !== undefined) {
      throw new LiveSystemConflictError(id, 'was changed since it was read');
    }
    if (sanitized.reasonCode === 'OfferParametersInvalid') {
      throw new LiveSystemValidationError(id, undefined, sanitized.message);
    }
    throw withBlueprintHint(sanitized, ls);
  }
};

/** `GET /livesystems/{path}`: the body, and the `ETag` header when served. */
const fetchLiveSystem = async (
  path: string,
  cfg: ApiConfig,
): Promise<{body: LiveSystemBody; etag: string | undefined}> => {
  const res = await send(cfg, () =>
    superagent.get(apiUrl(cfg, `/livesystems/${path}`)).set(authHeaders(cfg)),
  );
  const header = (res.header ?? {}) as Record<string, unknown>;
  return {
    body: isRecord(res.body) ? (res.body as LiveSystemBody) : {},
    etag: typeof header.etag === 'string' ? header.etag : undefined,
  };
};

const getStatus = async (path: string, cfg: ApiConfig): Promise<string> => {
  return (await fetchLiveSystem(path, cfg)).body.status ?? '';
};

/** `GET /livesystems/{path}/mutations/{mutationId}`. */
const fetchMutation = async (
  path: string,
  mutationId: string,
  cfg: ApiConfig,
): Promise<MutationBody> => {
  const res = await send(cfg, () =>
    superagent
      .get(
        apiUrl(
          cfg,
          `/livesystems/${path}/mutations/${pathSegment(mutationId)}`,
        ),
      )
      .set(authHeaders(cfg)),
  );
  return isRecord(res.body) ? (res.body as MutationBody) : {};
};

const pollUntilActive = async (
  ls: LiveSystem,
  cfg: ApiConfig,
  opts: DeployOptions,
  startMs: number,
): Promise<void> => {
  const quiet = opts.quiet ?? false;
  const interval = opts.pollIntervalMs ?? DEFAULT_POLL_INTERVAL_MS;
  const deadline = Date.now() + (opts.timeoutMs ?? DEFAULT_TIMEOUT_MS);
  const id = liveSystemId(ls);
  let round = 0;
  while (Date.now() < deadline) {
    await sleep(interval);
    round++;
    let status: string;
    try {
      status = await getStatus(id, cfg);
    } catch (err) {
      const code = (err as {status?: number}).status;
      // 4xx will not self-heal (auth/not-found/etc.) — fail fast.
      if (code !== undefined && code >= 400 && code < 500) {
        log(quiet, 'ERROR', 'Fatal error polling Live System status', {
          system: id,
          round,
          elapsed: elapsedSec(startMs),
        });
        throw err;
      }
      // Transient (network error / 5xx) — log and retry on the next interval.
      log(quiet, 'WARN', 'Transient error polling status, retrying', {
        system: id,
        round,
        elapsed: elapsedSec(startMs),
      });
      continue;
    }
    if (status === 'Active') {
      return;
    }
    if (TERMINAL_FAILURE_STATUSES.includes(status)) {
      log(quiet, 'ERROR', 'Live System deployment failed', {
        system: id,
        status,
        elapsed: elapsedSec(startMs),
      });
      throw new Error(`Live system deployment failed with status: ${status}`);
    }
    log(quiet, 'CHECK', 'Polling Live System status', {
      system: id,
      round,
      status,
      elapsed: elapsedSec(startMs),
    });
  }
  log(quiet, 'ERROR', 'Live System deployment timed out', {
    system: id,
    elapsed: elapsedSec(startMs),
    timeoutMs: opts.timeoutMs ?? DEFAULT_TIMEOUT_MS,
  });
  throw new Error('Live system deployment timed out');
};

// ── operations (reached via the client's `liveSystems` namespace) ────────────
/** Deploy (create or update) a LiveSystem. `fire-and-forget` submits and returns `undefined`;
 *  `wait` polls until Active (or failure/timeout) emitting wait-mode log lines, then resolves to
 *  the deployed {@link LiveSystemState} so callers can read component output fields (e.g. a VM's
 *  `privateIp`) without a second round-trip. */
export async function deployLiveSystem(
  ls: LiveSystem,
  apiConfig: ApiConfig,
  opts: DeployOptions = {mode: 'fire-and-forget'},
): Promise<LiveSystemState | undefined> {
  // Fire-and-forget emits no logs (wait-mode contract), retry warnings included.
  const cfg = withRetryLogging(
    apiConfig,
    opts.mode === 'fire-and-forget' || (opts.quiet ?? false),
  );
  assertWellFormed(ls);
  const silent = opts.mode === 'fire-and-forget' || (opts.quiet ?? false);
  const quiet = opts.quiet ?? false;
  const startMs = Date.now();
  if (opts.mode === 'wait') {
    log(quiet, 'INFO', 'Deploying Live System', {
      system: liveSystemId(ls),
      fractal: fractalApiId(ls),
    });
  }
  let exists = await liveSystemExists(ls, cfg);
  if (!(opts.skipValidation ?? false)) {
    enforceValidation(ls, await requestValidation(ls, cfg, exists), silent);
    // Create or update is decided right before submitting: the Live System may
    // have been created (or deleted) while it was being validated.
    exists = await liveSystemExists(ls, cfg);
  }
  await submit(ls, cfg, exists, opts.ifMatch);
  if (opts.mode === 'fire-and-forget') {
    return undefined;
  }
  await pollUntilActive(ls, cfg, opts, startMs);
  log(quiet, 'INFO', 'Live System Active', {
    system: liveSystemId(ls),
    elapsed: elapsedSec(startMs),
  });
  return liveSystemOutputs(ls, cfg);
}

/**
 * Read a deployed LiveSystem's per-component output fields (vendor-neutral). Use this after a
 * `fire-and-forget` deploy to poll for outputs, or any time to re-read the current state. The
 * returned shape is identical regardless of vendor.
 *
 * Two reads, as the control plane serves a Live System: `GET /livesystems/{id}` (status, fractal
 * id, entity tag, current mutation id), then `GET /livesystems/{id}/mutations/{mutationId}` (the
 * components, with status, output fields and provider).
 *
 * @param target the model LiveSystem, or its live-system id string.
 */
export async function liveSystemOutputs(
  target: LiveSystem | string,
  cfg: ApiConfig,
): Promise<LiveSystemState> {
  const path = liveSystemPath(target);
  const {body, etag} = await fetchLiveSystem(path, cfg);
  const mutationId = body.currentMutationId;
  const mutation =
    typeof mutationId === 'string' && mutationId !== ''
      ? await fetchMutation(path, mutationId, cfg)
      : undefined;
  return toLiveSystemState(body, etag, mutation);
}

/**
 * Read one component's parameters as the Live System holds them now; `null` when the Live System
 * or the component does not exist. For a component referencing another Live System's component,
 * the referenced component's parameters.
 *
 * @param target the model LiveSystem, or its live-system id string.
 */
export async function liveSystemComponentParameters(
  target: LiveSystem | string,
  componentId: string,
  cfg: ApiConfig,
): Promise<Record<string, unknown> | null> {
  const path = liveSystemPath(target);
  const res = await send(cfg, () =>
    superagent
      .get(
        apiUrl(
          cfg,
          `/livesystems/${path}/components/${pathSegment(componentId)}/parameters`,
        ),
      )
      .ok(r => r.status === 200 || r.status === 404)
      .set(authHeaders(cfg)),
  );
  if (res.status === 404) {
    return null;
  }
  const body: unknown = res.body;
  return isRecord(body) && isRecord(body.parameters) ? body.parameters : {};
}

/** Destroy a deployed LiveSystem. The blueprint it instantiated is untouched. */
export async function destroyLiveSystem(
  ls: LiveSystem,
  cfg: ApiConfig,
): Promise<void> {
  await send(cfg, () =>
    superagent
      .delete(apiUrl(cfg, `/livesystems/${liveSystemId(ls)}`))
      .set(authHeaders(cfg)),
  );
}
