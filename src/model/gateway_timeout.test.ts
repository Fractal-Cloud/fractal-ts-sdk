/**
 * gateway_timeout.test.ts — status polling through a gateway timeout that
 * arrives as HTTP 403, with a mocked HTTP client and fake timers.
 *
 * The gateway has answered a status read with 403 and a body naming an upstream
 * "context deadline exceeded" while the initialization it was asked about was
 * still running. Status reads wait it out; a real 403 and every write do not.
 */
import {inspect} from 'node:util';
import {describe, it, expect, beforeEach, afterEach, vi} from 'vitest';

type Answer = {
  status: number;
  body?: unknown;
  text?: string;
  delayMs?: number;
};

const h = vi.hoisted(() => ({
  requests: [] as {method: string; url: string}[],
  queue: [] as {
    status: number;
    body?: unknown;
    text?: string;
    delayMs?: number;
  }[],
}));

vi.mock('superagent', () => {
  const make = (method: string, url: string) => {
    let accept = (r: {status: number}): boolean =>
      r.status >= 200 && r.status < 300;
    const req: Record<string, unknown> = {method, url};
    req.ok = (fn: (r: {status: number}) => boolean) => {
      accept = fn;
      return req;
    };
    req.set = () => req;
    req.send = () => req;
    req.then = (
      resolve: (v: unknown) => unknown,
      reject: (e: unknown) => unknown,
    ) => {
      h.requests.push({method, url});
      const next = h.queue.shift() ?? {status: 200, body: {}};
      if (accept(next)) {
        const answered =
          next.delayMs === undefined
            ? Promise.resolve(next)
            : new Promise(done => setTimeout(() => done(next), next.delayMs));
        return answered.then(resolve, reject);
      }
      const err = Object.assign(new Error('Forbidden'), {
        status: next.status,
        response: {
          status: next.status,
          body: next.body,
          text: next.text,
          req: {method, path: url},
        },
      });
      return Promise.reject(err).then(resolve, reject);
    };
    return req;
  };
  return {
    default: {
      get: (u: string) => make('GET', u),
      post: (u: string) => make('POST', u),
      put: (u: string) => make('PUT', u),
      delete: (u: string) => make('DELETE', u),
    },
  };
});

import {createFractal} from './core';
import {ObjectStorage} from './components/storage';
import {AwsS3} from './offers/storage';
import {ManagementEnvironment} from './environment/index';
import {createFractalCloudClient} from './client';
import {FractalApiError} from './api-error';

const CLIENT_SECRET = 'client-secret-value-7f3a';
const SP_SECRET = 'sp-secret-value-91bc';

const cloud = createFractalCloudClient({
  clientId: 'cid',
  clientSecret: CLIENT_SECRET,
});
const OWNER = '2e114308-14ec-4d77-b610-490324fa1844';

const UPSTREAM =
  'Get "http://ocelot.security.svc:8080/check": context deadline exceeded';
const timeout: Answer = {status: 403, body: {message: UPSTREAM}};
/** The same answer as `text/plain`: superagent leaves `body` empty. */
const textTimeout: Answer = {status: 403, body: {}, text: UPSTREAM};
const forbidden: Answer = {status: 403, body: {message: 'not a member'}};
const repeated = (answer: Answer): Answer[] => Array(50).fill(answer);

const run = (status: string, steps: unknown[] = []): Answer => ({
  status: 200,
  body: {initializationRun: {status, steps}},
});

const mgmt = () =>
  ManagementEnvironment({
    id: {type: 'Personal', ownerId: OWNER, shortName: 'mgmt'},
    resourceGroups: [`Personal/${OWNER}/mgmt-rg`],
  }).withAzureCloudAgent({
    region: 'westeurope',
    tenantId: 'tenant-1',
    subscriptionId: 'sub-mgmt',
  });

const WAIT = {quiet: true, pollIntervalMs: 5_000, timeoutMs: 30_000};

const deployEnvironment = (wait: Partial<typeof WAIT> = {}) =>
  cloud.environments.deploy(mgmt(), {
    ...WAIT,
    ...wait,
    agentInit: 'wait',
    providerCredentials: {
      azure: {spClientId: 'sp-id', spClientSecret: SP_SECRET},
    },
  });

const updateAgents = () =>
  cloud.environments.updateAgents(mgmt(), {...WAIT, agentUpdate: 'wait'});

const liveSystem = () =>
  createFractal({
    id: 'basic-storage',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId: {ownerType: 'Personal', ownerId: OWNER, name: 'apps'},
    blueprint: bp => ({
      uploads: bp.add(ObjectStorage({id: 'uploads'})),
    }),
  }).toLiveSystem({
    name: 'acme-storage',
    environment: {ownerType: 'Personal', ownerId: OWNER, name: 'dev'},
    select: {uploads: AwsS3({region: 'us-east-1'})},
  });

const deployLiveSystem = () =>
  cloud.liveSystems.deploy(liveSystem(), {
    ...WAIT,
    mode: 'wait',
    skipValidation: true,
  });

/** GET environment (absent), create it. */
const created: Answer[] = [{status: 404}, {status: 201}];
/** Live System absent, then accepted. */
const submitted: Answer[] = [{status: 404}, {status: 201}];
const active: Answer = {status: 200, body: {status: 'Active'}};

const statusReads = () =>
  h.requests.filter(r => r.method === 'GET' && r.url.endsWith('/status'));
const posts = () => h.requests.filter(r => r.method === 'POST');

/** Attach the assertion before running the timers, so no rejection is unhandled. */
const settle = async (assertion: Promise<unknown>): Promise<void> => {
  await Promise.all([assertion, vi.runAllTimersAsync()]);
};

describe('a gateway timeout returned as 403', () => {
  beforeEach(() => {
    h.requests.length = 0;
    h.queue.length = 0;
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it('environment initialization: waits it out before and during the wait', async () => {
    h.queue.push(
      ...created,
      timeout,
      {status: 404},
      {status: 202},
      textTimeout,
      run('Completed'),
    );

    await settle(expect(deployEnvironment()).resolves.toBeDefined());

    expect(statusReads()).toHaveLength(4);
    expect(posts()).toHaveLength(2);
  });

  it('a real 403 after a timeout still fails at once, with its own message', async () => {
    h.queue.push(
      ...created,
      {status: 404},
      {status: 202},
      timeout,
      forbidden,
      run('Completed'),
    );

    await settle(
      expect(deployEnvironment()).rejects.toMatchObject({
        message: expect.stringMatching(/^Forbidden \(HTTP 403/),
        responseBody: expect.stringContaining('not a member'),
      }),
    );

    expect(statusReads()).toHaveLength(3);
  });

  it('repeated timeouts end at the time limit and say the gateway kept timing out', async () => {
    h.queue.push(...created, {status: 404}, {status: 202});
    h.queue.push(...repeated(timeout));
    const startMs = Date.now();

    await settle(
      expect(deployEnvironment()).rejects.toMatchObject({
        status: 403,
        message: expect.stringMatching(
          /AZURE cloud-agent initialization timed out: the gateway kept timing out/,
        ),
      }),
    );

    expect(Date.now() - startMs).toBe(30_000);
    // One read before initializing, then six in the 30 s wait.
    expect(statusReads()).toHaveLength(7);
  });

  it('a write is not repeated, even after the status read was waited out', async () => {
    h.queue.push(...created, timeout, {status: 404}, timeout);

    await settle(
      expect(deployEnvironment()).rejects.toMatchObject({
        status: 403,
        message: expect.not.stringContaining('kept timing out'),
      }),
    );

    expect(posts().filter(r => r.url.endsWith('/initialize'))).toHaveLength(1);
    expect(h.requests).toHaveLength(5);
  });

  it('agent update: waits it out on the snapshot and on the poll', async () => {
    h.queue.push(timeout, run('Completed'), {status: 202}, textTimeout);
    h.queue.push(
      run('Completed', [{order: 1, resourceName: 'role', status: 'Completed'}]),
    );

    await settle(expect(updateAgents()).resolves.toBeDefined());

    expect(statusReads()).toHaveLength(4);
    expect(posts()).toHaveLength(1);
  });

  it('agent update: repeated timeouts say the gateway kept timing out', async () => {
    h.queue.push(run('Completed'), {status: 202}, ...repeated(timeout));

    await settle(
      expect(updateAgents()).rejects.toThrow(
        /AZURE cloud-agent update timed out: the gateway kept timing out/,
      ),
    );

    expect(statusReads()).toHaveLength(7);
  });

  it('Live System: waits it out on the poll and on the outputs read', async () => {
    h.queue.push(...submitted, timeout, active, textTimeout, active);

    await settle(
      expect(deployLiveSystem()).resolves.toMatchObject({status: 'Active'}),
    );

    expect(posts()).toHaveLength(1);
    expect(h.requests).toHaveLength(6);
  });

  it('Live System: a real 403 after a timeout still fails at once', async () => {
    h.queue.push(...submitted, timeout, forbidden, active);

    await settle(
      expect(deployLiveSystem()).rejects.toMatchObject({
        responseBody: expect.stringContaining('not a member'),
      }),
    );

    expect(h.requests).toHaveLength(4);
  });

  it('Live System: repeated timeouts say the gateway kept timing out', async () => {
    h.queue.push(...submitted, ...repeated(timeout));
    const startMs = Date.now();

    await settle(
      expect(deployLiveSystem()).rejects.toThrow(
        /Live system deployment timed out: the gateway kept timing out/,
      ),
    );

    expect(Date.now() - startMs).toBe(30_000);
    expect(h.requests).toHaveLength(8);
  });

  const step = {order: 1, resourceName: 'role', status: 'Completed'};

  it('environment deploy: a slow first read, no timeout, takes nothing off the wait', async () => {
    h.queue.push(...created, {status: 404, delayMs: 40_000}, {status: 202});
    h.queue.push(...repeated(run('InProgress')));
    const startMs = Date.now();

    await settle(
      expect(deployEnvironment()).rejects.toThrow(
        'AZURE cloud-agent initialization timed out.',
      ),
    );

    expect(Date.now() - startMs).toBe(70_000);
  });

  it('agent update: a slow snapshot, no timeout, takes nothing off the wait', async () => {
    h.queue.push({...run('Completed'), delayMs: 40_000}, {status: 202});
    h.queue.push(...repeated(run('Completed')));
    const startMs = Date.now();

    await settle(
      expect(updateAgents()).rejects.toThrow(
        'AZURE cloud-agent update timed out.',
      ),
    );

    expect(Date.now() - startMs).toBe(70_000);
  });

  it('environment deploy: polls once after initialize, even with the limit used up', async () => {
    h.queue.push(...created, timeout, {status: 404, delayMs: 40_000});
    h.queue.push({status: 202}, run('Completed'));

    await settle(expect(deployEnvironment()).resolves.toBeDefined());

    expect(statusReads()).toHaveLength(3);
  });

  it('agent update: polls once after update, even with the limit used up', async () => {
    h.queue.push(timeout, {...run('Completed'), delayMs: 40_000});
    h.queue.push({status: 202}, run('Completed', [step]));

    await settle(expect(updateAgents()).resolves.toBeDefined());

    expect(statusReads()).toHaveLength(3);
  });

  it('Live System: after a recovered timeout, a single one is not "kept timing out"', async () => {
    const pending: Answer = {status: 200, body: {status: 'Instantiating'}};
    h.queue.push(...submitted, timeout, ...Array(4).fill(pending), timeout);

    await settle(
      expect(deployLiveSystem()).rejects.toThrow(
        /^Live system deployment timed out: the gateway timed out on/,
      ),
    );
  });

  it('environment initialization: one time limit for the first read and the wait', async () => {
    h.queue.push(...created, ...Array(5).fill(timeout), {status: 404});
    h.queue.push({status: 202}, ...repeated(run('InProgress')));
    const startMs = Date.now();

    await settle(
      expect(deployEnvironment()).rejects.toThrow(
        'AZURE cloud-agent initialization timed out.',
      ),
    );

    expect(Date.now() - startMs).toBe(30_000);
  });

  it('agent update: one time limit for the snapshot and the wait', async () => {
    h.queue.push(...Array(5).fill(timeout), run('Completed'), {status: 202});
    h.queue.push(...repeated(run('Completed')));
    const startMs = Date.now();

    await settle(
      expect(updateAgents()).rejects.toThrow(
        'AZURE cloud-agent update timed out.',
      ),
    );

    expect(Date.now() - startMs).toBe(30_000);
  });

  it('never sleeps past the time limit, and one answer is not "kept timing out"', async () => {
    h.queue.push(...created, timeout);
    const startMs = Date.now();

    await settle(
      expect(deployEnvironment({timeoutMs: 3_000})).rejects.toThrow(
        /initialization timed out: the gateway timed out on the status request/,
      ),
    );

    expect(Date.now() - startMs).toBe(3_000);
  });

  it('Live System: a late Active still gets its outputs read a second time', async () => {
    h.queue.push({status: 404}, {status: 201, delayMs: 40_000}, active);
    h.queue.push(textTimeout, active);

    await settle(
      expect(deployLiveSystem()).resolves.toMatchObject({status: 'Active'}),
    );
  });

  it('Live System: Active on the last round still gets its outputs read a second time', async () => {
    const pending: Answer = {status: 200, body: {status: 'Instantiating'}};
    h.queue.push(...submitted, ...Array(5).fill(pending), active);
    h.queue.push(timeout, active);

    await settle(
      expect(deployLiveSystem()).resolves.toMatchObject({status: 'Active'}),
    );
  });

  it('Live System: the outputs read ends at the time limit of the poll', async () => {
    h.queue.push(...submitted, active, ...repeated(timeout));
    const startMs = Date.now();

    await settle(
      expect(deployLiveSystem()).rejects.toThrow(
        /Reading the Live System outputs timed out: the gateway kept timing out/,
      ),
    );

    // The poll's limit: not a new one counted from the read at 5 s.
    expect(Date.now() - startMs).toBe(30_000);
  });

  it.each([401, 500])(
    'a %i that quotes the words is not waited out',
    async status => {
      h.queue.push(...created, {status: 404}, {status: 202});
      h.queue.push({status, body: {message: UPSTREAM}}, run('Completed'));

      await settle(expect(deployEnvironment()).rejects.toMatchObject({status}));

      expect(statusReads()).toHaveLength(2);
    },
  );

  it('Live System: a timeout that was recovered from is not blamed at the end', async () => {
    const pending: Answer = {status: 200, body: {status: 'Instantiating'}};
    h.queue.push(...submitted, timeout, ...repeated(pending));

    await settle(
      expect(deployLiveSystem()).rejects.toThrow(
        /^Live system deployment timed out$/,
      ),
    );
  });

  /** A timeout whose body quotes `secrets`, as a gateway might. */
  const echoing = (secrets: string[]): Answer => ({
    status: 403,
    body: {
      message: `${UPSTREAM} for ${secrets.join(' and ')}`,
      reasonCode: `Upstream-${CLIENT_SECRET}`,
    },
  });

  // Only secrets the SDK holds on that path can be recognized and redacted.
  it.each([
    [
      'environment initialization',
      [CLIENT_SECRET, SP_SECRET],
      () => {
        h.queue.push(...created, {status: 404}, {status: 202});
        return deployEnvironment({quiet: false});
      },
    ],
    [
      'Live System',
      [CLIENT_SECRET],
      () => {
        h.queue.push(...submitted);
        return deployLiveSystem();
      },
    ],
  ] as Array<[string, string[], () => Promise<unknown>]>)(
    '%s: the final error keeps its type and fields, without secrets',
    async (_name, secrets, start) => {
      const lines: string[] = [];
      const spy = vi
        .spyOn(console, 'log')
        .mockImplementation((line: string) => void lines.push(line));
      const running = start();
      h.queue.push(...repeated(echoing(secrets)));
      let error: unknown;

      await settle(
        running.catch(err => {
          error = err;
        }),
      );
      spy.mockRestore();

      expect(error).toBeInstanceOf(FractalApiError);
      expect(error).toMatchObject({
        status: 403,
        method: 'GET',
        url: expect.stringContaining('/'),
        reasonCode: expect.stringContaining('Upstream-'),
        responseBody: expect.stringContaining('context deadline exceeded'),
      });
      const printed = [inspect(error), JSON.stringify(error), ...lines].join();
      for (const secret of secrets) {
        expect(printed).not.toContain(secret);
      }
    },
  );
});
