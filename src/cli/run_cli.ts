import {FractalApiError, LiveSystemStructureError} from '@fractal_cloud/sdk';
import type {CliDeps} from './cli_deps';
import type {CliOutput} from './cli_output';
import {CliUsageError} from './cli_usage_error';
import {deployCommand} from './commands/deploy_command';
import {destroyCommand} from './commands/destroy_command';
import {initCommand} from './commands/init_command';
import {planCommand} from './commands/plan_command';
import {validateCommand} from './commands/validate_command';
import {createCliOutput} from './create_cli_output';
import {secretsInEnv} from './credentials_from_env';
import {isInsecureApiUrl} from './insecure_api_url';
import {parseCliArgs} from './parse_args';
import {USAGE} from './usage';

/** Print why a command failed; its exit code. */
const reportFailure = (err: unknown, out: CliOutput): number => {
  if (err instanceof CliUsageError) {
    out.error(err.message);
    return 2;
  }
  if (err instanceof LiveSystemStructureError) {
    out.error('Deployment check failed', {problems: err.problems.length});
    for (const problem of err.problems) {
      out.error(problem);
    }
    return 1;
  }
  if (err instanceof FractalApiError) {
    out.error(err.message, {status: err.status, reasonCode: err.reasonCode});
    return 1;
  }
  const message = err instanceof Error ? err.message : String(err);
  for (const line of message.split('\n')) {
    out.error(line);
  }
  return 1;
};

/**
 * Run one `fractal-sdk` command line; resolves to the exit code: 0 success,
 * 1 failure, 2 a command line (or credential setup) it cannot act on.
 */
export const runCli = async (
  argv: readonly string[],
  deps: CliDeps,
): Promise<number> => {
  const out = createCliOutput(deps, secretsInEnv(deps.env));
  try {
    const cmd = parseCliArgs(argv);
    const contactsControlPlane =
      cmd.command === 'plan' ||
      cmd.command === 'deploy' ||
      cmd.command === 'destroy' ||
      (cmd.command === 'validate' && !cmd.offline);
    if (contactsControlPlane && isInsecureApiUrl(deps.env.FRACTAL_API_URL)) {
      out.warn(
        'FRACTAL_API_URL is not https: the client secret is sent in clear text',
      );
    }
    switch (cmd.command) {
      case 'help':
        out.print(USAGE);
        return 0;
      case 'init':
        return await initCommand(cmd, deps, out);
      case 'validate':
        return await validateCommand(cmd, deps, out);
      case 'plan':
        return await planCommand(cmd, deps, out);
      case 'deploy':
        return await deployCommand(cmd, deps, out);
      case 'destroy':
        return await destroyCommand(cmd, deps, out);
    }
  } catch (err) {
    const code = reportFailure(err, out);
    if (code === 2) {
      out.print('Run fractal-sdk --help for usage.');
    }
    return code;
  }
};
