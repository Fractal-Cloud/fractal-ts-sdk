import type {ApiConfig} from '@fractal_cloud/sdk';
import {CliUsageError} from './cli_usage_error';

const PAIRS = [
  ['FRACTAL_CLIENT_ID', 'FRACTAL_CLIENT_SECRET'],
  ['SERVICE_ACCOUNT_ID', 'SERVICE_ACCOUNT_SECRET'],
] as const;

const isSet = (v: string | undefined): v is string =>
  v !== undefined && v.trim() !== '';

/** Every secret value the environment holds, so output can redact it. */
export const secretsInEnv = (
  env: Readonly<Record<string, string | undefined>>,
): string[] => PAIRS.map(([, secret]) => env[secret]).filter(isSet);

/**
 * The service account the runner deploys as, from the environment only:
 * `FRACTAL_CLIENT_ID` / `FRACTAL_CLIENT_SECRET`, or else `SERVICE_ACCOUNT_ID` /
 * `SERVICE_ACCOUNT_SECRET` (the names the SDK's guides use). The two halves
 * always come from the same pair. `FRACTAL_API_URL` overrides the control
 * plane. Throws naming the variable that is missing, never a value.
 */
export const credentialsFromEnv = (
  env: Readonly<Record<string, string | undefined>>,
): ApiConfig => {
  const pair =
    PAIRS.find(([id, secret]) => isSet(env[id]) || isSet(env[secret])) ??
    PAIRS[0];
  const [idVar, secretVar] = pair;
  const missing = [idVar, secretVar].filter(v => !isSet(env[v]));
  if (missing.length > 0) {
    throw new CliUsageError(
      `Set ${missing.join(' and ')}: the runner reads the service account it ` +
        'deploys as from the environment only.',
    );
  }
  const baseUrl = env.FRACTAL_API_URL;
  return {
    clientId: env[idVar] as string,
    clientSecret: env[secretVar] as string,
    ...(isSet(baseUrl) ? {baseUrl} : {}),
  };
};
