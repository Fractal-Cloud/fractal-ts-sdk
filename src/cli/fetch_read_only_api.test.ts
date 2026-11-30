/**
 * fetch_read_only_api.test.ts — the read-only API against the control plane's
 * real response shapes (fractal-livesystems `LiveSystemDto`, which carries no
 * components, and `LiveSystemMutationDto`, which does).
 */
import {describe, expect, it} from 'vitest';
import {createFetchReadOnlyApi} from './fetch_read_only_api';
import {ReadOnlyApiError} from './read_only_api_error';

const cfg = {clientId: 'id', clientSecret: 'secret', baseUrl: 'https://api.test'};
const ID = 'Personal/owner-1/team/net-dev';

const json = (status: number, body?: unknown) =>
  new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: {'content-type': 'application/json'},
  });

const fakeFetch =
  (answers: Record<string, Response>, seen: string[] = []) =>
  async (input: string | URL) => {
    const path = new URL(String(input)).pathname;
    seen.push(path);
    return answers[path] ?? json(404);
  };

const liveSystemBody = {
  liveSystemId: ID,
  status: 'Mutating',
  environment: {
    id: {type: 'Organizational', ownerId: 'ABC-1', shortName: 'dev'},
    parameters: {},
  },
  currentMutationId: 'm-2',
  lastUpdated: '2026-11-28T09:00:00+00:00',
};

describe('createFetchReadOnlyApi().liveSystem', () => {
  it('reads the components from the current mutation, with the environment and mutation id', async () => {
    const seen: string[] = [];
    const api = createFetchReadOnlyApi(
      cfg,
      fakeFetch(
        {
          [`/livesystems/${ID}`]: json(200, liveSystemBody),
          [`/livesystems/${ID}/mutations/m-2`]: json(200, {
            id: 'm-2',
            status: 'InProgress',
            componentsById: {
              vpc: {
                id: 'vpc',
                type: 'NetworkAndCompute.IaaS.AwsVpc',
                status: 'Failed',
                errorCode: 'Quota',
                lastOperationStatusMessage: 'no quota',
                dependencies: [],
              },
            },
          }),
        },
        seen,
      ),
    );
    const ls = await api.liveSystem(ID);
    expect(seen).toEqual([`/livesystems/${ID}`, `/livesystems/${ID}/mutations/m-2`]);
    expect(ls).toEqual({
      status: 'Mutating',
      environment: 'Organizational/ABC-1/dev',
      mutationId: 'm-2',
      components: [
        {
          id: 'vpc',
          type: 'NetworkAndCompute.IaaS.AwsVpc',
          status: 'Failed',
          errorCode: 'Quota',
          lastOperationStatusMessage: 'no quota',
          dependencies: [],
        },
      ],
    });
  });

  it('accepts a numeric environment type', async () => {
    const api = createFetchReadOnlyApi(
      cfg,
      fakeFetch({
        [`/livesystems/${ID}`]: json(200, {
          ...liveSystemBody,
          environment: {id: {type: 1, ownerId: 'o', shortName: 'dev'}},
          currentMutationId: undefined,
        }),
      }),
    );
    expect((await api.liveSystem(ID))?.environment).toBe('Personal/o/dev');
  });

  it('has no environment when the control plane sends none', async () => {
    const api = createFetchReadOnlyApi(
      cfg,
      fakeFetch({[`/livesystems/${ID}`]: json(200, {status: 'Active'})}),
    );
    const ls = await api.liveSystem(ID);
    expect(ls?.environment).toBeUndefined();
    expect(ls?.mutationId).toBeUndefined();
    expect(ls?.components).toEqual([]);
  });

  it('returns null for a Live System that does not exist', async () => {
    const api = createFetchReadOnlyApi(cfg, fakeFetch({}));
    expect(await api.liveSystem(ID)).toBeNull();
  });

  it('gives up on a read that hangs, after its own timeout', async () => {
    const hanging = (_input: string | URL, init?: RequestInit) =>
      new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener('abort', () =>
          reject(init.signal?.reason as Error),
        );
      });
    const api = createFetchReadOnlyApi(cfg, hanging as typeof fetch, {
      requestTimeoutMs: 20,
    });
    const err = await api.liveSystem(ID).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(ReadOnlyApiError);
    expect((err as ReadOnlyApiError).status).toBeUndefined();
  });
});
