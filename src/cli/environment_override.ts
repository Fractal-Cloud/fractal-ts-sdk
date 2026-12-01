import type {OwnerRef} from '@fractal_cloud/sdk';
import type {Deployment} from '@fractal_cloud/sdk/deployment';
import {CliUsageError} from './cli_usage_error';

const parseEnvironment = (value: string, current: OwnerRef): OwnerRef => {
  if (!value.includes('/')) {
    return {...current, name: value};
  }
  const parts = value.split('/');
  if (parts.length !== 3 || parts.some(p => p.trim() === '')) {
    throw new CliUsageError(
      `--env takes an environment name or a full <ownerType>/<ownerId>/<name> id, not '${value}'.`,
    );
  }
  const [ownerType, ownerId, name] = parts;
  return {ownerType, ownerId, name};
};

/**
 * The deployment with its Live System sent to another environment (`--env` or
 * `FRACTAL_ENVIRONMENT`): a bare name keeps the owner the file declares (or,
 * when it declares none, the Bounded Context's owner); a full id replaces it.
 * The exported object itself is never changed.
 */
export const withEnvironment = (
  deployment: Deployment,
  value: string,
): Deployment => {
  const ls = deployment.liveSystem;
  const current: OwnerRef = {
    ownerType: ls.environment.ownerType ?? ls.boundedContext.ownerType,
    ownerId: ls.environment.ownerId ?? ls.boundedContext.ownerId,
    name: ls.environment.name,
  };
  return {
    ...deployment,
    liveSystem: {...ls, environment: parseEnvironment(value, current)},
  };
};
