import {environmentText, liveSystemPath} from '../api_paths';
import type {CliCommand} from '../cli_command';
import type {CliDeps} from '../cli_deps';
import type {CliOutput} from '../cli_output';
import {credentialsFromEnv} from '../credentials_from_env';
import {environmentProblem} from '../environment_problem';
import {loadDeployment} from '../load_deployment';
import {POLL_INTERVAL_MS, readStatus} from '../watch_deployment';

/**
 * `fractal-sdk destroy <file> --yes`: delete the Live System, then wait until
 * the control plane no longer has it. The blueprint stays registered. Without
 * `--yes` it says what it would delete and sends nothing (exit 2). It deletes
 * nothing (exit 2) unless the control plane confirms the Live System is in the
 * target environment.
 */
export const destroyCommand = async (
  cmd: CliCommand,
  deps: CliDeps,
  out: CliOutput,
): Promise<number> => {
  const {liveSystem: ls} = await loadDeployment(cmd, deps);
  const system = liveSystemPath(ls);
  if (!cmd.yes) {
    out.error(
      `This deletes Live System ${system} (${ls.components.length} components) ` +
        `from environment ${environmentText(ls)}. Re-run with --yes to confirm.`,
    );
    return 2;
  }
  const cfg = credentialsFromEnv(deps.env);
  const api = deps.createReadApi(cfg);
  // The id does not include the environment: delete only what is confirmed to
  // be in the environment the confirmation above named.
  const remote = await api.liveSystem(system);
  if (remote === null) {
    out.info('No such Live System; nothing to delete', {
      system,
      environment: environmentText(ls),
    });
    return 0;
  }
  const problem = environmentProblem(ls, system, remote);
  if (problem !== null) {
    out.error(`${problem} Nothing was deleted.`);
    return 2;
  }
  out.info('Deleting Live System', {system, environment: environmentText(ls)});
  await deps.createClient(cfg).liveSystems.destroy(ls);
  if (!cmd.wait) {
    out.info('Deletion submitted; not waiting (--no-wait)', {system});
    return 0;
  }
  const startMs = deps.now();
  const deadline = startMs + cmd.timeoutMinutes * 60_000;
  let lastStatus = '';
  while (deps.now() < deadline) {
    await deps.sleep(POLL_INTERVAL_MS);
    const remote = await readStatus(api, system, out);
    // Gone, or still served as a row whose status is Deleted.
    if (remote === null || remote?.status === 'Deleted') {
      out.info('Live System deleted', {
        system,
        elapsed: `${Math.round((deps.now() - startMs) / 1000)}s`,
      });
      return 0;
    }
    if (remote !== undefined && remote.status !== lastStatus) {
      lastStatus = remote.status;
      out.check('Live System status', {system, status: remote.status});
    }
  }
  out.error('Live System deletion timed out', {
    system,
    status: lastStatus,
    timeoutMinutes: cmd.timeoutMinutes,
  });
  return 1;
};
