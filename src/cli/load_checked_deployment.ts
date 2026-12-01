import type {Deployment} from '@fractal_cloud/sdk/deployment';
import {liveSystemPath} from './api_paths';
import type {CliCommand} from './cli_command';
import type {CliDeps} from './cli_deps';
import type {CliOutput} from './cli_output';
import {loadDeployment} from './load_deployment';
import {localProblems} from './local_problems';

/**
 * The deployment, once it passes every check that needs no network; null after
 * printing each problem when it does not.
 */
export const loadCheckedDeployment = async (
  cmd: CliCommand,
  deps: CliDeps,
  out: CliOutput,
): Promise<Deployment | null> => {
  const deployment = await loadDeployment(cmd, deps);
  const problems = localProblems(deployment);
  if (problems.length > 0) {
    out.error('Deployment check failed', {
      system: liveSystemPath(deployment.liveSystem),
      problems: problems.length,
    });
    for (const problem of problems) {
      out.error(problem);
    }
    return null;
  }
  return deployment;
};
