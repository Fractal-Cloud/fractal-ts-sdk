import {environmentText, liveSystemPath} from '../api_paths';
import type {CliCommand} from '../cli_command';
import type {CliDeps} from '../cli_deps';
import type {CliOutput} from '../cli_output';
import {credentialsFromEnv} from '../credentials_from_env';
import {environmentProblem} from '../environment_problem';
import {loadCheckedDeployment} from '../load_checked_deployment';
import {planLiveSystem} from '../plan_live_system';

const SYMBOL = {create: '+', update: '~', unchanged: '=', delete: '-'} as const;

/**
 * `fractal-sdk plan <file>`: what a deploy would create (+), update (~), leave
 * unchanged (=) or delete (-), from GET requests only. Refused (2) when the
 * Live System is deployed in another environment than the target.
 */
export const planCommand = async (
  cmd: CliCommand,
  deps: CliDeps,
  out: CliOutput,
): Promise<number> => {
  const deployment = await loadCheckedDeployment(cmd, deps, out);
  if (deployment === null) {
    return 1;
  }
  const {fractal, liveSystem: ls} = deployment;
  const api = deps.createReadApi(credentialsFromEnv(deps.env));
  const system = liveSystemPath(ls);
  const version = `${ls.version.major}.${ls.version.minor}.${ls.version.patch}`;
  const remote = await api.liveSystem(system);
  if (remote !== null) {
    const problem = environmentProblem(ls, system, remote);
    if (problem !== null && remote.environment !== undefined) {
      out.error(problem);
      return 2;
    }
    if (problem !== null) {
      // Read-only: say so, and plan anyway.
      out.warn(problem);
    }
  }
  out.print(
    `Plan for Live System ${system} in environment ${environmentText(ls)}`,
  );
  if (fractal === undefined) {
    out.print(
      `= blueprint ${ls.fractalName} ${version}  (not exported: must already be registered)`,
    );
  } else if (await api.blueprintExists(fractal)) {
    out.print(
      `~ blueprint ${fractal.fractalName} ${version}  (registered: updated in place)`,
    );
  } else {
    out.print(
      `+ blueprint ${fractal.fractalName} ${version}  (registered by the deploy)`,
    );
  }
  const entries = planLiveSystem(ls, remote);
  for (const e of entries) {
    const detail =
      e.action === 'update'
        ? `  (${e.changes.join(', ')})`
        : e.action === 'delete'
          ? '  (deployed, not in the file)'
          : '';
    out.print(`${SYMBOL[e.action]} ${e.id}  ${e.type}${detail}`);
  }
  const count = (action: keyof typeof SYMBOL): number =>
    entries.filter(e => e.action === action).length;
  out.print(
    `Plan: ${count('create')} to create, ${count('update')} to update, ` +
      `${count('unchanged')} unchanged, ${count('delete')} to delete.`,
  );
  return 0;
};
