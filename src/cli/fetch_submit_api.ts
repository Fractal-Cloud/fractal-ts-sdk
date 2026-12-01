import type {ApiConfig} from '@fractal_cloud/sdk';
import {liveSystemPath} from './api_paths';
import {liveSystemBody} from './live_system_body';
import type {SubmitApi} from './submit_api';

const DEFAULT_API_URL = 'https://api.fractal.cloud';

/** The control plane applies an update before it answers; allow it time. */
export const SUBMIT_TIMEOUT_MS = 120_000;

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const answerBody = async (res: Response): Promise<Record<string, unknown>> => {
  try {
    const body: unknown = await res.json();
    return isRecord(body) ? body : {};
  } catch {
    return {};
  }
};

/**
 * Submit over `fetch`. The control plane answers `POST /livesystems` and
 * `PUT /livesystems/{id}` with the mutation it created
 * (`LiveSystemMutationDto`), whose `id` is what `deploy` then waits for: the
 * client's deploy discards that answer.
 *
 * Errors carry the method, path, status and `reasonCode` only: never a header
 * (the credentials) and never the answer's text. Not retried: a failed submit
 * is reported, and running `deploy` again is safe.
 */
export const createFetchSubmitApi = (
  cfg: ApiConfig,
  fetchFn: typeof fetch = fetch,
): SubmitApi => {
  const base = (cfg.baseUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
  return {
    submit: async (ls, exists) => {
      const method = exists ? 'PUT' : 'POST';
      const path = exists
        ? `/livesystems/${liveSystemPath(ls)}`
        : '/livesystems';
      let res: Response;
      try {
        res = await fetchFn(`${base}${path}`, {
          method,
          headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-ClientID': cfg.clientId,
            'X-ClientSecret': cfg.clientSecret,
          },
          body: JSON.stringify(liveSystemBody(ls)),
          signal: AbortSignal.timeout(SUBMIT_TIMEOUT_MS),
        });
      } catch (err) {
        throw new Error(
          `${method} ${path} failed: ${(err as Error).message}. Whether the ` +
            'control plane applied it is unknown; run deploy again.',
        );
      }
      const body = await answerBody(res);
      if (!res.ok) {
        const reason =
          typeof body.reasonCode === 'string' ? ` ${body.reasonCode}` : '';
        const hint =
          body.reasonCode === 'BlueprintDoesNotExist'
            ? '. The Fractal is not registered: export it from the file ' +
              '(defineDeployment({fractal, liveSystem})), or register it first ' +
              'with cloud.blueprints.create(fractal).'
            : '';
        throw new Error(
          `${method} ${path} answered ${res.status}${reason}${hint}`,
        );
      }
      return typeof body.id === 'string' && body.id !== ''
        ? body.id
        : undefined;
    },
  };
};
