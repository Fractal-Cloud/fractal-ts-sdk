import type {ApiConfig} from '@fractal_cloud/sdk';
import {blueprintPath} from './api_paths';
import type {ReadOnlyApi} from './read_only_api';
import {ReadOnlyApiError} from './read_only_api_error';
import type {RemoteComponent} from './remote_component';
import type {RemoteLiveSystem} from './remote_live_system';

const DEFAULT_API_URL = 'https://api.fractal.cloud';

/** How long one read may take before it counts as a transient failure. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** The control plane's `EnvironmentType`, when it is sent as a number. */
const ENVIRONMENT_TYPES = ['Unknown', 'Personal', 'Organizational'];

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

const toComponents = (raw: unknown[]): RemoteComponent[] =>
  raw
    .filter(
      (c): c is Record<string, unknown> =>
        isRecord(c) && typeof c.id === 'string',
    )
    .map(toComponent);

/**
 * `<ownerType>/<ownerId>/<name>` from the Live System's `environment.id`
 * (`{type, ownerId, shortName}`); undefined when any part is missing.
 */
const toEnvironment = (raw: unknown): string | undefined => {
  const id = isRecord(raw) && isRecord(raw.id) ? raw.id : undefined;
  if (id === undefined) {
    return undefined;
  }
  const type =
    typeof id.type === 'number' ? ENVIRONMENT_TYPES[id.type] : id.type;
  const parts = [type, id.ownerId, id.shortName].map(optionalString);
  return parts.every(p => p !== undefined) ? parts.join('/') : undefined;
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
 * never puts a header, or a response body, into an error. Each read gives up
 * after `requestTimeoutMs`, as a transient failure.
 *
 * A Live System is two reads, as the control plane serves it:
 * `GET /livesystems/{id}` (status, environment, current mutation id; no
 * components), then `GET /livesystems/{id}/mutations/{mutationId}` (the
 * components, under `componentsById`).
 */
export const createFetchReadOnlyApi = (
  cfg: ApiConfig,
  fetchFn: typeof fetch = fetch,
  options: {readonly requestTimeoutMs?: number} = {},
): ReadOnlyApi => {
  const base = (cfg.baseUrl ?? DEFAULT_API_URL).replace(/\/+$/, '');
  const timeoutMs = options.requestTimeoutMs ?? REQUEST_TIMEOUT_MS;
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
        signal: AbortSignal.timeout(timeoutMs),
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
    try {
      return await res.json();
    } catch (err) {
      throw new ReadOnlyApiError(
        `GET ${path} failed: ${(err as Error).message}`,
        undefined,
      );
    }
  };
  const components = async (
    id: string,
    body: Record<string, unknown>,
    mutationId: string | undefined,
  ): Promise<RemoteComponent[]> => {
    // A control plane that serves the components inline is read as it is.
    if (Array.isArray(body.components)) {
      return toComponents(body.components);
    }
    if (mutationId === undefined) {
      return [];
    }
    const mutation = await get(
      `/livesystems/${id}/mutations/${encodeURIComponent(mutationId)}`,
    );
    return isRecord(mutation) && isRecord(mutation.componentsById)
      ? toComponents(
          Object.entries(mutation.componentsById).map(([key, c]) =>
            isRecord(c) ? {id: key, ...c} : c,
          ),
        )
      : [];
  };
  return {
    blueprintExists: async fractal =>
      (await get(blueprintPath(fractal))) !== null,
    liveSystem: async (id): Promise<RemoteLiveSystem | null> => {
      const raw = await get(`/livesystems/${id}`);
      if (raw === null) {
        return null;
      }
      const body = isRecord(raw) ? raw : {};
      const environment = toEnvironment(body.environment);
      const mutationId = optionalString(body.currentMutationId);
      return {
        status: typeof body.status === 'string' ? body.status : '',
        ...(environment === undefined ? {} : {environment}),
        ...(mutationId === undefined ? {} : {mutationId}),
        components: await components(id, body, mutationId),
      };
    },
  };
};
