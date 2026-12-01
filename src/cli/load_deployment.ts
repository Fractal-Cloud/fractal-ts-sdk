import {resolve} from 'node:path';
import type {Deployment} from '@fractal_cloud/sdk/deployment';
import type {CliCommand} from './cli_command';
import type {CliDeps} from './cli_deps';
import {withEnvironment} from './environment_override';
import {resolveDeployment} from './resolve_deployment';

/**
 * Import the command's file and return the deployment it exports, sent to the
 * environment `--env` (else `FRACTAL_ENVIRONMENT`) names, if either does.
 */
export const loadDeployment = async (
  cmd: CliCommand,
  deps: CliDeps,
): Promise<Deployment> => {
  const file = cmd.file as string;
  const mod = await deps.loadModule(resolve(deps.cwd, file));
  const deployment = resolveDeployment(mod, cmd.name, file);
  const env = cmd.env ?? deps.env.FRACTAL_ENVIRONMENT;
  return env === undefined || env.trim() === ''
    ? deployment
    : withEnvironment(deployment, env);
};
