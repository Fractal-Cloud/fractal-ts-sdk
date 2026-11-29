import {environmentText, liveSystemPath} from '../api_paths';
import type {CliCommand} from '../cli_command';
import type {CliDeps} from '../cli_deps';
import type {CliOutput} from '../cli_output';
import {credentialsFromEnv} from '../credentials_from_env';
import {loadCheckedDeployment} from '../load_checked_deployment';
import {reportValidation} from '../report_validation';

/**
 * `fractal-sdk validate <file>`: the local checks, then the control plane's
 * parameter validation (skipped with `--offline`). Sends no write request.
 */
export const validateCommand = async (
  cmd: CliCommand,
  deps: CliDeps,
  out: CliOutput,
): Promise<number> => {
  const deployment = await loadCheckedDeployment(cmd, deps, out);
  if (deployment === null) {
    return 1;
  }
  const ls = deployment.liveSystem;
  const system = liveSystemPath(ls);
  out.info('Local checks passed', {
    system,
    environment: environmentText(ls),
    components: ls.components.length,
  });
  if (cmd.offline) {
    out.info('Control-plane validation skipped (--offline)', {system});
    return 0;
  }
  const client = deps.createClient(credentialsFromEnv(deps.env));
  const result = await client.liveSystems.validate(ls);
  return reportValidation(result, system, out) ? 0 : 1;
};
