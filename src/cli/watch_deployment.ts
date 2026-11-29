import type {LiveSystem} from '@fractal_cloud/sdk';
import type {CliDeps} from './cli_deps';
import type {CliOutput} from './cli_output';
import type {ReadOnlyApi} from './read_only_api';
import {ReadOnlyApiError} from './read_only_api_error';
import type {RemoteComponent} from './remote_component';
import type {RemoteLiveSystem} from './remote_live_system';

/** How often the status is read, as the SDK's own wait mode does. */
export const POLL_INTERVAL_MS = 5_000;

const HEALTHY_COMPONENT = new Set(['Active', 'Ready']);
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
 * Stream each component's status as it changes until the Live System and
 * every component of `ls` are Active (0), or something failed or the time ran
 * out (1, with each failed or unfinished component's status and reason).
 */
export const watchDeployment = async (
  ls: LiveSystem,
  system: string,
  api: ReadOnlyApi,
  deps: CliDeps,
  out: CliOutput,
  timeoutMinutes: number,
): Promise<number> => {
  const startMs = deps.now();
  const deadline = startMs + timeoutMinutes * 60_000;
  const seen = new Map<string, string>();
  let last: RemoteLiveSystem | null = null;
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
    last = remote;
    for (const c of remote.components) {
      if (seen.get(c.id) !== c.status) {
        seen.set(c.id, c.status);
        out.check('Component status', {component: c.id, status: c.status});
      }
    }
    const failed = remote.components.filter(c =>
      FAILED_COMPONENT.has(c.status),
    );
    if (failed.length > 0 || FAILED_LIVE_SYSTEM.has(remote.status)) {
      out.error('Live System deployment failed', {
        system,
        status: remote.status,
        elapsed: elapsed(deps, startMs),
      });
      const culprits =
        failed.length > 0
          ? failed
          : remote.components.filter(c => !HEALTHY_COMPONENT.has(c.status));
      for (const c of culprits) {
        out.error('Component failed', componentFields(c));
      }
      return 1;
    }
    const byId = new Map(remote.components.map(c => [c.id, c] as const));
    const allActive = ls.components.every(c =>
      HEALTHY_COMPONENT.has(byId.get(c.id)?.status ?? ''),
    );
    if (remote.status === 'Active' && allActive) {
      out.info('Live System Active', {system, elapsed: elapsed(deps, startMs)});
      return 0;
    }
  }
  out.error('Live System deployment timed out', {
    system,
    elapsed: elapsed(deps, startMs),
    timeoutMinutes,
  });
  for (const c of last?.components ?? []) {
    if (!HEALTHY_COMPONENT.has(c.status)) {
      out.error('Component not Active', componentFields(c));
    }
  }
  return 1;
};
