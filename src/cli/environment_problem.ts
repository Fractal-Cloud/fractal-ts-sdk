/**
 * environment_problem.ts — a Live System's id does not include its
 * environment, so `--env` can only choose where a *new* Live System goes. An
 * existing one is refused unless it is already in the target environment.
 */
import type {LiveSystem} from '@fractal_cloud/sdk';
import {environmentText} from './api_paths';
import type {RemoteLiveSystem} from './remote_live_system';

/** Owner ids are GUIDs: compared without regard to letter case. */
const comparable = (environment: string): string => {
  const [type, ownerId, ...name] = environment.split('/');
  return [type, (ownerId ?? '').toLowerCase(), ...name].join('/');
};

/**
 * Why the deployed Live System `remote` is not the one `ls` targets, naming
 * both environments; null when it is in the target environment.
 */
export const environmentProblem = (
  ls: LiveSystem,
  system: string,
  remote: RemoteLiveSystem,
): string | null => {
  const target = environmentText(ls);
  if (remote.environment === undefined) {
    return (
      `Live System ${system} already exists, and the control plane did not say ` +
      `which environment it is in, so it cannot be confirmed to be in ${target}.`
    );
  }
  if (comparable(remote.environment) === comparable(target)) {
    return null;
  }
  return (
    `Live System ${system} is deployed in environment ${remote.environment}, ` +
    `not ${target}. --env (and FRACTAL_ENVIRONMENT) choose the environment of a ` +
    `new Live System only; to have one in ${target} too, give it another name.`
  );
};
