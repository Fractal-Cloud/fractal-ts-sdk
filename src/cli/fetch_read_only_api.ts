import type {ApiConfig} from '@fractal_cloud/sdk';
import {blueprintPath} from './api_paths';
import type {ReadOnlyApi} from './read_only_api';
import {ReadOnlyApiError} from './read_only_api_error';
import type {RemoteComponent} from './remote_component';
import type {RemoteLiveSystem} from './remote_live_system';

const DEFAULT_API_URL = 'https://api.fractal.cloud';

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

const optionalString = (v: unknown): string | undefined =>
  typeof v === 'string' && v !== '' ? v : undefined;

const toComponent = (raw: Record<string, unknown>): RemoteComponent => ({
  id: raw.id as string,
  status: typeof raw.status === 'string' ? raw.status : '',
  ...(typeof raw.type === 'string' ? {type: raw.type} : {}),
  ...(isRecord(raw.parameters) ? {parameters: raw.parameters} : {}),
  ...(Array.isArray(raw.dependencies)
    ? {dependencies: raw.dependencies.filter(d => typeof d === 'string')}
    : {}),
  ...(Array.isArray(raw.links) ? {links: raw.links} : {}),
  ...(optionalString(raw.lastOperationStatusMessage) === undefined
    ? {}
    : {lastOperationStatusMessage: raw.lastOperationStatusMessage as string}),
  ...(optionalString(raw.errorCode) === undefined
    ? {}
    : {errorCode: raw.errorCode as string}),
});

const toLiveSystem = (body: unknown): RemoteLiveSystem => {
  const record = isRecord(body) ? body : {};
  const components = Array.isArray(record.components)
    ? record.components.filter(
        (c): c is Record<string, unknown> =>
          isRecord(c) && typeof c.id === 'string',
      )
    : [];
  return {
    status: typeof record.status === 'string' ? record.status : '',
    components: components.map(toComponent),
  };
};

const reasonCode = async (res: Response): Promise<string> => {
  try {
    const body: unknown = await res.json();
    return isRecord(body) && typeof body.reasonCode === 'string'
      ? ` ${body.reasonCode}`
      : '';
  } catch {
    return '';
  }
};

/**
 * The read-only API over `fetch`. Sends the client credentials as headers and
 * never puts a header, or a response body, into an error.
 */
export const createFetchReadOnlyApi = (
  cfg: ApiConfig,
  fetchFn: typeof fetch = fetch,
): ReadOnlyApi => {
  const base = (cfg.baseUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
  const get = async (path: string): Promise<unknown> => {
    let res: Response;
    try {
      res = await fetchFn(`${base}${path}`, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'X-ClientID': cfg.clientId,
          'X-ClientSecret': cfg.clientSecret,
        },
      });
    } catch (err) {
      throw new ReadOnlyApiError(
        `GET ${path} failed: ${(err as Error).message}`,
        undefined,
      );
    }
    if (res.status === 404) {
      return null;
    }
    if (!res.ok) {
      throw new ReadOnlyApiError(
        `GET ${path} answered ${res.status}${await reasonCode(res)}`,
        res.status,
      );
    }
    return res.json();
  };
  return {
    blueprintExists: async fractal =>
      (await get(blueprintPath(fractal))) !== null,
    liveSystem: async id => {
      const body = await get(`/livesystems/${id}`);
      return body === null ? null : toLiveSystem(body);
    },
  };
};
