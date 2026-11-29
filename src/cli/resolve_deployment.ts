import type {Deployment} from '@fractal_cloud/sdk/deployment';
import {DeploymentContractError} from './deployment_contract_error';
import {deploymentShapeProblem} from './deployment_shape';

const EXPECTED =
  'Expected: export default defineDeployment({fractal, liveSystem}), with ' +
  "defineDeployment imported from '@fractal_cloud/sdk/deployment'.";

/** The names of the module's exports that are deployments, default excluded. */
const deploymentExports = (mod: Record<string, unknown>): string[] =>
  Object.keys(mod)
    .filter(k => k !== 'default' && deploymentShapeProblem(mod[k]) === null)
    .sort();

/**
 * The deployment a project module exports: its default export, or the named
 * export `name` (`--name`). Throws a {@link DeploymentContractError} saying what
 * is wrong and what is expected.
 */
export const resolveDeployment = (
  mod: Record<string, unknown>,
  name: string | undefined,
  file = 'the file',
): Deployment => {
  const key = name ?? 'default';
  if (!(key in mod)) {
    const available = deploymentExports(mod);
    if (name !== undefined) {
      throw new DeploymentContractError(
        `There is no export named '${name}' in ${file}. ` +
          (available.length > 0
            ? `Deployments it exports: ${available.join(', ')}.`
            : 'It exports no deployment.'),
      );
    }
    throw new DeploymentContractError(
      available.length > 0
        ? `There is no default export in ${file}. Choose one of its deployments ` +
            `with ${available.map(a => `--name ${a}`).join(', ')}.`
        : `There is no default export in ${file}, and it exports no deployment. ${EXPECTED}`,
    );
  }
  const value = mod[key];
  const problem = deploymentShapeProblem(value);
  if (problem !== null) {
    const what = name === undefined ? 'default export' : `export '${name}'`;
    throw new DeploymentContractError(
      `The ${what} of ${file} ${problem}. ${EXPECTED}`,
    );
  }
  return value as Deployment;
};
