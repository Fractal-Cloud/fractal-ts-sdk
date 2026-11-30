import type {LiveSystem} from '@fractal_cloud/sdk';
import type {CliDeps} from './cli_deps';
import type {CliOutput} from './cli_output';
import type {ReadOnlyApi} from './read_only_api';
import {ReadOnlyApiError} from './read_only_api_error';
import type {RemoteComponent} from './remote_component';
import type {RemoteLiveSystem} from './remote_live_system';

/** How often the status is read, as the SDK's own wait mode does. */
export const POLL_INTERVAL_MS = 5_000;

/**
 * When the control plane reports no mutation id, how many reads showing only
 * the outcome of an earlier deploy (settled, or failed) are waited through
 * before that outcome is taken as this deploy's.
 */
export const GRACE_READS = 6;

/**
 * A component whose resource stands and whose agent has nothing left to do:
 * fractal-livesystems' `LiveSystemComponentStatusExtensions.IsSettled`
 * (Active; Drifted and ReconcileRequested, managed and being reconciled;
 * ManualOverride and ExternallyManaged, hands-off). `Ready` is not a component
 * status there; it is kept as the SDK's own wait mode accepts it.
 */
export const SETTLED_COMPONENT: ReadonlySet<string> = new Set([
  'Active',
  'Drifted',
  'ReconcileRequested',
  'ManualOverride',
  'ExternallyManaged',
  'Ready',
]);
const FAILED_COMPONENT = new Set(['Failed']);
const FAILED_LIVE_SYSTEM = new Set(['FailedMutation', 'Error']);

const elapsed = (deps: CliDeps, startMs: number): string =>
  `${Math.round((deps.now() - startMs) / 1000)}s`;

const componentFields = (c: RemoteComponent) => ({
  component: c.id,
  status: c.status,
  code: c.errorCode,
  reason: c.lastOperationStatusMessage,
});

const hasFailed = (remote: RemoteLiveSystem): boolean =>
  FAILED_LIVE_SYSTEM.has(remote.status) ||
  remote.components.some(c => FAILED_COMPONENT.has(c.status));

/** Whether the Live System is Active and every component of `ls` settled. */
const allSettled = (ls: LiveSystem, remote: RemoteLiveSystem): boolean => {
  const byId = new Map(remote.components.map(c => [c.id, c] as const));
  return (
    remote.status === 'Active' &&
    ls.components.every(c =>
      SETTLED_COMPONENT.has(byId.get(c.id)?.status ?? ''),
    )
  );
};

/**
 * One read of the Live System; undefined after a transient failure (logged,
 * read again next round). A 4xx will not heal by waiting, so it is rethrown.
 */
export const readStatus = async (
  api: ReadOnlyApi,
  system: string,
  out: CliOutput,
): Promise<RemoteLiveSystem | null | undefined> => {
  try {
    return await api.liveSystem(system);
  } catch (err) {
    if (
      err instanceof ReadOnlyApiError &&
      err.status !== undefined &&
      err.status >= 400 &&
      err.status < 500
    ) {
      throw err;
    }
    out.warn('Transient error reading status, retrying', {
      system,
      cause: (err as Error).message,
    });
    return undefined;
  }
};

/**
 * Stream each component's status as it changes until the Live System is
 * Active with every component of `ls` settled (0; a component settled other
 * than Active is named in a WARN line), or something failed or the time ran
 * out (1, with each failed or unsettled component's status and reason).
 *
 * Only this deploy's outcome counts. `mutationId` is the mutation the control
 * plane created for this submission: nothing is judged until it is the
 * current one. Without it, `before` (the Live System before this deploy, null
 * when new) is used: the current mutation id must differ from `before`'s, or,
 * with no mutation ids at all, a not-yet-finished state must be seen first
 * (after GRACE_READS reads the state is taken as it is, with a warning).
 */
export const watchDeployment = async (
  ls: LiveSystem,
  system: string,
  submission: {
    readonly before: RemoteLiveSystem | null;
    readonly mutationId: string | undefined;
  },
  api: ReadOnlyApi,
  deps: CliDeps,
  out: CliOutput,
  timeoutMinutes: number,
): Promise<number> => {
  const {before, mutationId} = submission;
  const startMs = deps.now();
  const deadline = startMs + timeoutMinutes * 60_000;
  const seen = new Map<string, string>();
  let last: RemoteLiveSystem | null = null;
  let current = mutationId === undefined && before === null;
  let reads = 0;
  let waitingShown = false;
  while (deps.now() < deadline) {
    await deps.sleep(POLL_INTERVAL_MS);
    const remote = await readStatus(api, system, out);
    if (remote === undefined) {
      continue;
    }
    if (remote === null) {
      out.warn('Live System not visible yet', {system});
      continue;
    }
    reads++;
    if (!current) {
      if (mutationId !== undefined && remote.mutationId !== undefined) {
        current = remote.mutationId === mutationId;
      } else if (
        before?.mutationId !== undefined &&
        remote.mutationId !== undefined
      ) {
        current = remote.mutationId !== before.mutationId;
      } else {
        const finished = hasFailed(remote) || allSettled(ls, remote);
        current = !finished || reads > GRACE_READS;
        if (current && finished) {
          out.warn(
            'Taking the reported state as this deploy’s outcome without proof ' +
              'it was picked up: the control plane reports no mutation id',
            {system, status: remote.status},
          );
        }
      }
    }
    if (!current) {
      if (!waitingShown) {
        waitingShown = true;
        out.check('Waiting for the control plane to pick up this deploy', {
          system,
          mutation: mutationId,
          current: remote.mutationId,
          status: remote.status,
        });
      }
      continue;
    }
    last = remote;
    for (const c of remote.components) {
      if (seen.get(c.id) !== c.status) {
        seen.set(c.id, c.status);
        out.check('Component status', {component: c.id, status: c.status});
      }
    }
    if (hasFailed(remote)) {
      const failed = remote.components.filter(c =>
        FAILED_COMPONENT.has(c.status),
      );
      out.error('Live System deployment failed', {
        system,
        status: remote.status,
        elapsed: elapsed(deps, startMs),
      });
      const culprits =
        failed.length > 0
          ? failed
          : remote.components.filter(c => !SETTLED_COMPONENT.has(c.status));
      for (const c of culprits) {
        out.error('Component failed', componentFields(c));
      }
      return 1;
    }
    if (allSettled(ls, remote)) {
      const local = new Set(ls.components.map(c => c.id));
      for (const c of remote.components) {
        if (local.has(c.id) && c.status !== 'Active') {
          out.warn(`Component settled as ${c.status}`, componentFields(c));
        }
      }
      out.info('Live System Active', {system, elapsed: elapsed(deps, startMs)});
      return 0;
    }
  }
  if (!current) {
    out.error('Deploy not picked up by the control plane before the timeout', {
      system,
      mutation: mutationId ?? before?.mutationId,
      elapsed: elapsed(deps, startMs),
      timeoutMinutes,
    });
    return 1;
  }
  out.error('Live System deployment timed out', {
    system,
    elapsed: elapsed(deps, startMs),
    timeoutMinutes,
  });
  for (const c of last?.components ?? []) {
    if (!SETTLED_COMPONENT.has(c.status)) {
      out.error('Component not settled', componentFields(c));
    }
  }
  return 1;
};
