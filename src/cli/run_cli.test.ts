/**
 * run_cli.test.ts — the runner's commands against a mocked control plane.
 *
 * The real client is used, with superagent mocked underneath it, and the real
 * read-only API with `fetch` mocked: so "makes no write request" is checked on
 * every request either of them actually sends.
 */
import {afterEach, beforeEach, describe, expect, it, vi} from 'vitest';

const h = vi.hoisted(() => {
  const requests: {method: string; url: string}[] = [];
  /** Every request body sent, by either transport. */
  const sent: {method: string; url: string; body: unknown}[] = [];
  const state = {
    /** Answers for superagent, in order. */
    queue: [] as {status?: number; body?: unknown}[],
  };
  return {requests, sent, state};
});

vi.mock('superagent', () => {
  const make = (method: string, url: string) => {
    const req: Record<string, unknown> = {};
    let body: unknown;
    req.ok = () => req;
    req.set = () => req;
    req.send = (b: unknown) => {
      body = b;
      return req;
    };
    req.then = (
      resolve: (v: unknown) => unknown,
      reject: (e: unknown) => unknown,
    ) => {
      h.requests.push({method, url});
      if (body !== undefined) {
        h.sent.push({method, url, body});
      }
      const next = h.state.queue.shift() ?? {status: 200, body: {}};
      return Promise.resolve(next).then(resolve, reject);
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

import {
  AwsSubnet,
  AwsVpc,
  Subnet,
  VirtualNetwork,
  createFractal,
  createFractalCloudClient,
} from '@fractal_cloud/sdk';
import {defineDeployment} from '@fractal_cloud/sdk/deployment';
import {runCli} from './run_cli';
import {createFetchReadOnlyApi} from './fetch_read_only_api';
import {createFetchSubmitApi} from './fetch_submit_api';
import {liveSystemBody} from './live_system_body';
import type {CliDeps} from './cli_deps';
import {GRACE_READS} from './watch_deployment';

const SECRET = 'super-secret-value-123';
const CLIENT_ID = 'client-id-abc';
const LS_PATH = '/livesystems/Personal/owner-1/team/net-dev';
const BP_PATH = '/blueprints/Personal/owner-1/team/net/1.0.0';

const owner = {ownerType: 'Personal', ownerId: 'owner-1'};
const fractal = createFractal({
  id: 'net',
  version: {major: 1, minor: 0, patch: 0},
  boundedContextId: {...owner, name: 'team'},
  blueprint: bp => {
    const network = bp.add(
      VirtualNetwork({id: 'main-network'}).withCidrBlock('10.0.0.0/16'),
    );
    const subnet = bp.add(
      Subnet({id: 'app-subnet'})
        .withCidrBlock('10.0.1.0/24')
        .dependsOn(network),
    );
    return {network, subnet};
  },
});
const deployment = defineDeployment({
  fractal,
  liveSystem: fractal.toLiveSystem({
    name: 'net-dev',
    environment: {...owner, name: 'dev'},
    select: {'main-network': AwsVpc({}), 'app-subnet': AwsSubnet({})},
  }),
});

/** Answers for fetch (the read-only API), keyed by path, consumed in order. */
let fetchAnswers: Record<string, {status: number; body?: unknown}[]>;
let lines: string[];
let clock: number;

const remoteComponent = (id: string, status: string, extra = {}) => {
  const c = deployment.liveSystem.components.find(x => x.id === id)!;
  return {
    id,
    type: c.type,
    status,
    parameters: c.parameters,
    dependencies: [...c.dependencies],
    links: [...c.links],
    ...extra,
  };
};

type Remote = ReturnType<typeof remoteComponent>;

const mutationPath = (mutationId: string) =>
  `${LS_PATH}/mutations/${mutationId}`;

const answer = (
  path: string,
  ...entries: {status: number; body?: unknown}[]
) => {
  fetchAnswers[path] = [...(fetchAnswers[path] ?? []), ...entries];
};

/**
 * One read of a deployed Live System, in the control plane's real shape
 * (fractal-livesystems `LiveSystemDto` and `LiveSystemMutationDto`): the Live
 * System carries its environment and current mutation id but no components;
 * those come from `GET /livesystems/{id}/mutations/{mutationId}`.
 */
const remote = (
  status: string,
  mutationId: string,
  components: Remote[],
  shortName = 'dev',
) => {
  answer(LS_PATH, {
    status: 200,
    body: {
      liveSystemId: 'Personal/owner-1/team/net-dev',
      status,
      statusMessage: '',
      environment: {
        id: {type: 'Personal', ownerId: 'owner-1', shortName},
        parameters: {},
      },
      currentMutationId: mutationId,
      lastUpdated: '2026-11-28T09:00:00+00:00',
    },
  });
  answer(mutationPath(mutationId), {
    status: 200,
    body: {
      liveSystemId: 'Personal/owner-1/team/net-dev',
      id: mutationId,
      status: 'InProgress',
      componentsById: Object.fromEntries(components.map(c => [c.id, c])),
      componentsReadyIds: [],
      componentsFailedIds: [],
      componentsBlocked: {},
    },
  });
};

const allActive = () => [
  remoteComponent('main-network', 'Active'),
  remoteComponent('app-subnet', 'Active'),
];

const fakeFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? 'GET';
  h.requests.push({method, url});
  if (typeof init?.body === 'string') {
    h.sent.push({method, url, body: JSON.parse(init.body)});
  }
  const path = new URL(url).pathname;
  // Reads are keyed by path, writes by method and path.
  const key = method === 'GET' ? path : `${method} ${path}`;
  const next = fetchAnswers[key]?.shift() ?? {status: 404};
  return new Response(
    next.body === undefined ? null : JSON.stringify(next.body),
    {status: next.status, headers: {'content-type': 'application/json'}},
  );
});

const deps = (env: Record<string, string> = {}): CliDeps => ({
  env: {
    FRACTAL_CLIENT_ID: CLIENT_ID,
    FRACTAL_CLIENT_SECRET: SECRET,
    FRACTAL_API_URL: 'https://api.test',
    ...env,
  },
  cwd: '/work',
  write: line => lines.push(line),
  writeError: line => lines.push(line),
  loadModule: async () => ({default: deployment}),
  createClient: cfg => createFractalCloudClient({...cfg, retry: false}),
  createReadApi: cfg => createFetchReadOnlyApi(cfg, fakeFetch),
  createSubmitApi: cfg => createFetchSubmitApi(cfg, fakeFetch),
  // A clock that moves only when the runner sleeps, so every wait ends.
  sleep: async ms => {
    clock += ms;
  },
  now: () => Date.parse('2026-11-28T10:00:00.000Z') + clock,
  fileExists: () => false,
  writeFile: () => undefined,
  sdkPackageRoot: '/runner/node_modules/@fractal_cloud/sdk',
});

const WRITE_METHODS = ['PUT', 'DELETE', 'PATCH'];
/** A POST that changes nothing: the control plane's parameter validation. */
const isValidationPost = (r: {method: string; url: string}) =>
  r.method === 'POST' && r.url.endsWith('/validate');
const writes = () =>
  h.requests.filter(
    r =>
      WRITE_METHODS.includes(r.method) ||
      (r.method === 'POST' && !isValidationPost(r)),
  );

const validResult = {
  valid: true,
  enforced: true,
  summary: {errors: 0, warnings: 1},
  liveSystemIssues: [],
  components: [
    {
      componentId: 'app-subnet',
      validated: true,
      fields: [
        {
          field: '/cidrBlock',
          issues: [
            {
              severity: 'warn',
              blocking: false,
              code: 'values',
              message: 'cidr is small',
            },
          ],
        },
      ],
    },
  ],
};

beforeEach(() => {
  h.requests.length = 0;
  h.sent.length = 0;
  h.state.queue = [];
  fetchAnswers = {};
  lines = [];
  clock = 0;
});

afterEach(() => {
  // No line the runner printed carries the client secret.
  for (const line of lines) {
    expect(line).not.toContain(SECRET);
  }
});

describe('validate', () => {
  it('checks locally and asks the control plane, with no write request', async () => {
    h.state.queue = [
      {status: 404}, // the Live System does not exist yet
      {status: 200, body: validResult},
    ];
    const code = await runCli(['validate', 'infra.ts'], deps());
    expect(code).toBe(0);
    expect(writes()).toEqual([]);
    expect(h.requests.some(isValidationPost)).toBe(true);
    expect(lines.join('\n')).toContain('cidr is small');
  });

  it('fails with exit code 1 on a blocking issue', async () => {
    h.state.queue = [
      {status: 404},
      {
        status: 200,
        body: {
          ...validResult,
          valid: false,
          summary: {errors: 1, warnings: 0},
          components: [
            {
              componentId: 'app-subnet',
              validated: true,
              fields: [
                {
                  field: '/cidrBlock',
                  issues: [
                    {
                      severity: 'error',
                      blocking: true,
                      code: 'required',
                      message: 'cidr missing',
                    },
                  ],
                },
              ],
            },
          ],
        },
      },
    ];
    expect(await runCli(['validate', 'infra.ts'], deps())).toBe(1);
    expect(writes()).toEqual([]);
    expect(lines.join('\n')).toMatch(/ERROR.*cidr missing/);
  });

  it('runs with no network and no credentials under --offline', async () => {
    const code = await runCli(
      ['validate', 'infra.ts', '--offline'],
      deps({FRACTAL_CLIENT_ID: '', FRACTAL_CLIENT_SECRET: ''}),
    );
    expect(code).toBe(0);
    expect(h.requests).toEqual([]);
  });

  it('names the missing credential variable', async () => {
    const code = await runCli(
      ['validate', 'infra.ts'],
      deps({FRACTAL_CLIENT_SECRET: ''}),
    );
    expect(code).toBe(2);
    expect(lines.join('\n')).toContain('FRACTAL_CLIENT_SECRET');
    expect(h.requests).toEqual([]);
  });
});

describe('plan', () => {
  it('reports what a deploy would create on a first run, with no write request', async () => {
    const code = await runCli(['plan', 'infra.ts'], deps());
    expect(code).toBe(0);
    expect(writes()).toEqual([]);
    const out = lines.join('\n');
    expect(out).toContain('+ blueprint net 1.0.0');
    expect(out).toMatch(/\+ main-network\s+NetworkAndCompute\.IaaS\.AwsVpc/);
    expect(out).toContain(
      'Plan: 2 to create, 0 to update, 0 unchanged, 0 to delete.',
    );
  });

  it('reports updates, unchanged and removed components against the deployed Live System', async () => {
    fetchAnswers[BP_PATH] = [{status: 200, body: {}}];
    remote('Active', 'm-1', [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Active', {
        parameters: {cidrBlock: '10.0.9.0/24'},
      }),
      {id: 'old-thing', type: 'Storage.PaaS.AwsS3', status: 'Active'} as Remote,
    ]);
    const code = await runCli(['plan', 'infra.ts', '--env', 'dev'], deps());
    expect(code).toBe(0);
    expect(writes()).toEqual([]);
    const out = lines.join('\n');
    expect(out).toContain('~ blueprint net 1.0.0');
    expect(out).toMatch(/= main-network/);
    expect(out).toMatch(/~ app-subnet.*parameters/);
    expect(out).toMatch(/- old-thing/);
    expect(out).toContain(
      'Plan: 0 to create, 1 to update, 1 unchanged, 1 to delete.',
    );
  });

  it('refuses (exit 2) when the Live System is deployed in another environment', async () => {
    remote('Active', 'm-1', allActive(), 'dev');
    const code = await runCli(['plan', 'infra.ts', '--env', 'staging'], deps());
    expect(code).toBe(2);
    expect(writes()).toEqual([]);
    const out = lines.join('\n');
    expect(out).toContain('Personal/owner-1/dev');
    expect(out).toContain('Personal/owner-1/staging');
    expect(out).not.toContain('Plan:');
  });
});

describe('deploy', () => {
  /** superagent (the SDK client): blueprint and validation, first run. */
  const registerOk = () => [
    {status: 404}, // blueprint GET: not registered
    {status: 201}, // blueprint POST
    {status: 404}, // validate: live system exists?
    {status: 200, body: validResult}, // validate
  ];
  /** The same, for a Live System that is already deployed (an update). */
  const registerUpdate = () => [
    {status: 200, body: {}}, // blueprint GET: registered
    {status: 200}, // blueprint PUT
    {status: 200, body: {}}, // validate: live system exists?
    {status: 200, body: validResult}, // validate
  ];
  /** The runner's own submit: the control plane answers with the new mutation. */
  const created = (mutationId: string) =>
    answer('POST /livesystems', {status: 200, body: {id: mutationId}});
  const updated = (mutationId: string) =>
    answer(`PUT ${LS_PATH}`, {status: 202, body: {id: mutationId}});

  it('registers the blueprint, submits, streams each component status and exits 0 when all are Active', async () => {
    h.state.queue = registerOk();
    answer(LS_PATH, {status: 404}); // before the deploy: a new Live System
    created('m-1');
    remote('Mutating', 'm-1', [
      remoteComponent('main-network', 'Instantiating'),
      remoteComponent('app-subnet', 'Unknown'),
    ]);
    remote('Mutating', 'm-1', [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Instantiating'),
    ]);
    remote('Active', 'm-1', allActive());
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(0);
    expect(
      h.requests.map(r => `${r.method} ${new URL(r.url).pathname}`),
    ).toEqual([
      `GET ${LS_PATH}`,
      `GET ${BP_PATH}`,
      `POST ${BP_PATH}`,
      `GET ${LS_PATH}`,
      'POST /livesystems/validate',
      'POST /livesystems',
      `GET ${LS_PATH}`,
      `GET ${mutationPath('m-1')}`,
      `GET ${LS_PATH}`,
      `GET ${mutationPath('m-1')}`,
      `GET ${LS_PATH}`,
      `GET ${mutationPath('m-1')}`,
    ]);
    const statusLines = lines.filter(l => l.includes('Component status'));
    expect(statusLines.map(l => l.replace(/^\[[^\]]+\] /, ''))).toEqual([
      'CHECK Component status  component=main-network status=Instantiating',
      'CHECK Component status  component=app-subnet status=Unknown',
      'CHECK Component status  component=main-network status=Active',
      'CHECK Component status  component=app-subnet status=Instantiating',
      'CHECK Component status  component=app-subnet status=Active',
    ]);
    expect(lines.at(-1)).toMatch(
      /INFO  Live System Active  system=Personal\/owner-1\/team\/net-dev/,
    );
  });

  it('sends the same request body the SDK client sends', async () => {
    // A link and a component reference too, so every part of the body is compared.
    const [first, ...rest] = deployment.liveSystem.components;
    const ls = {
      ...deployment.liveSystem,
      components: [
        {
          ...first,
          links: [{componentId: 'app-subnet', settings: {port: 443}}],
          reference: {liveSystemId: 'Personal/o/bc/other', componentId: 'x'},
        },
        ...rest,
      ],
    } as typeof deployment.liveSystem;
    h.state.queue = [{status: 200, body: {}}, {status: 202}]; // exists; PUT
    await createFractalCloudClient({
      clientId: CLIENT_ID,
      clientSecret: SECRET,
      baseUrl: 'https://api.test',
      retry: false,
    }).liveSystems.deploy(ls, {mode: 'fire-and-forget', skipValidation: true});
    const sdkPut = h.sent.find(s => s.method === 'PUT');
    expect(sdkPut?.url).toBe(`https://api.test${LS_PATH}`);
    expect(liveSystemBody(ls)).toEqual(sdkPut?.body);
    // And the runner's submit sends exactly that body, to the same URL.
    updated('m-2');
    const id = await createFetchSubmitApi(
      {clientId: CLIENT_ID, clientSecret: SECRET, baseUrl: 'https://api.test'},
      fakeFetch,
    ).submit(ls, true);
    expect(id).toBe('m-2');
    const runnerPut = h.sent.filter(s => s.method === 'PUT').at(-1);
    expect(runnerPut).toEqual(sdkPut);
  });

  it('exits 1 and shows the reason when a component fails', async () => {
    h.state.queue = registerOk();
    answer(LS_PATH, {status: 404});
    created('m-1');
    remote('FailedMutation', 'm-1', [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Failed', {
        lastOperationStatusMessage: 'CIDR overlaps 10.0.0.0/24',
        errorCode: 'InvalidSubnet',
      }),
    ]);
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(1);
    const out = lines.join('\n');
    expect(out).toMatch(
      /ERROR Live System deployment failed.*status=FailedMutation/,
    );
    expect(out).toMatch(
      /ERROR Component failed  component=app-subnet status=Failed code=InvalidSubnet reason="CIDR overlaps 10\.0\.0\.0\/24"/,
    );
  });

  it.each([
    'Drifted',
    'ReconcileRequested',
    'ManualOverride',
    'ExternallyManaged',
  ])('exits 0 when a component settles as %s, and says so', async status => {
    h.state.queue = registerOk();
    answer(LS_PATH, {status: 404});
    created('m-1');
    remote('Active', 'm-1', [
      remoteComponent('main-network', status),
      remoteComponent('app-subnet', 'Active'),
    ]);
    const code = await runCli(['deploy', 'infra.ts', '--timeout', '1'], deps());
    expect(code).toBe(0);
    expect(lines.join('\n')).toMatch(
      new RegExp(
        `WARN  Component settled as ${status}  component=main-network status=${status}`,
      ),
    );
    expect(lines.join('\n')).not.toContain('timed out');
  });

  it('exits 1 on a timeout, naming the components that are not settled', async () => {
    h.state.queue = registerOk();
    answer(LS_PATH, {status: 404});
    created('m-1');
    for (let i = 0; i < 20; i++) {
      remote('Mutating', 'm-1', [
        remoteComponent('main-network', 'Active'),
        remoteComponent('app-subnet', 'Instantiating', {
          lastOperationStatusMessage: 'waiting for quota',
        }),
      ]);
    }
    const code = await runCli(['deploy', 'infra.ts', '--timeout', '1'], deps());
    expect(code).toBe(1);
    expect(lines.join('\n')).toMatch(
      /timed out[\s\S]*component=app-subnet status=Instantiating reason="waiting for quota"/,
    );
  });

  it('does not accept a stale Active from before the update: waits for its own mutation', async () => {
    h.state.queue = registerUpdate();
    remote('Active', 'm-old', allActive()); // before the deploy
    updated('m-new');
    // The first reads after the PUT still show the previous mutation, Active.
    remote('Active', 'm-old', allActive());
    remote('Active', 'm-old', allActive());
    // Then this deploy's mutation, which fails.
    remote('FailedMutation', 'm-new', [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Failed', {
        lastOperationStatusMessage: 'quota exceeded',
      }),
    ]);
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(1);
    expect(lines.join('\n')).toMatch(/component=app-subnet status=Failed/);
    expect(lines.join('\n')).not.toContain('Live System Active');
  });

  it('does not accept a stale Failed from before the update: waits for its own mutation', async () => {
    h.state.queue = registerUpdate();
    const failed = () => [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Failed', {
        lastOperationStatusMessage: 'old failure',
      }),
    ];
    remote('FailedMutation', 'm-old', failed()); // before the deploy
    updated('m-new');
    remote('FailedMutation', 'm-old', failed()); // stale, after the PUT
    remote('Mutating', 'm-new', [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Instantiating'),
    ]);
    remote('Active', 'm-new', allActive());
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(0);
    expect(lines.join('\n')).not.toContain('old failure');
  });

  it('never takes another deploy’s mutation as its own: waits for the id its submit returned', async () => {
    h.state.queue = registerUpdate();
    remote('Active', 'm-old', allActive()); // before the deploy
    updated('m-mine');
    // Someone else's mutation, which fails, then this deploy's, which settles.
    remote('FailedMutation', 'm-theirs', [
      remoteComponent('main-network', 'Active'),
      remoteComponent('app-subnet', 'Failed', {
        lastOperationStatusMessage: 'their failure',
      }),
    ]);
    remote('Active', 'm-mine', allActive());
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(0);
    expect(lines.join('\n')).not.toContain('their failure');
  });

  it('exits 1 when its mutation never becomes current', async () => {
    h.state.queue = registerUpdate();
    remote('Active', 'm-old', allActive());
    updated('m-new');
    for (let i = 0; i < 20; i++) {
      remote('Active', 'm-old', allActive());
    }
    const code = await runCli(['deploy', 'infra.ts', '--timeout', '1'], deps());
    expect(code).toBe(1);
    expect(lines.join('\n')).toMatch(/not picked up[\s\S]*m-new/);
  });

  it('exits 1 with the reason when the control plane refuses the submit, without the secret', async () => {
    h.state.queue = registerUpdate();
    remote('Active', 'm-old', allActive());
    answer(`PUT ${LS_PATH}`, {
      status: 400,
      body: {reasonCode: 'BlueprintDoesNotExist', message: `bad ${SECRET}`},
    });
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(1);
    const out = lines.join('\n');
    expect(out).toMatch(
      /PUT \/livesystems\/.* answered 400 BlueprintDoesNotExist/,
    );
    expect(out).toContain('blueprints.create');
  });

  describe('without mutation ids from the control plane', () => {
    /** A read with the components inline and no mutation id. */
    const inline = (status: string, components: Remote[]) =>
      answer(LS_PATH, {
        status: 200,
        body: {
          status,
          environment: {
            id: {type: 'Personal', ownerId: 'owner-1', shortName: 'dev'},
          },
          components,
        },
      });

    it('takes a lasting Active as the outcome only after the grace reads, and warns', async () => {
      h.state.queue = registerUpdate();
      inline('Active', allActive()); // before the deploy
      answer(`PUT ${LS_PATH}`, {status: 202, body: {}});
      for (let i = 0; i < 10; i++) {
        inline('Active', allActive());
      }
      expect(await runCli(['deploy', 'infra.ts'], deps())).toBe(0);
      const reads = h.requests.filter(
        r => r.method === 'GET' && r.url.endsWith(LS_PATH),
      );
      // superagent: validate's existence check; fetch: before + polls.
      expect(reads.length).toBe(1 + 1 + GRACE_READS + 1);
      expect(lines.join('\n')).toMatch(/WARN .*without proof/);
    });

    it('waits through a stale Failed until a not-yet-finished state is seen', async () => {
      h.state.queue = registerUpdate();
      const failed = () => [
        remoteComponent('main-network', 'Active'),
        remoteComponent('app-subnet', 'Failed', {
          lastOperationStatusMessage: 'old failure',
        }),
      ];
      inline('FailedMutation', failed()); // before the deploy
      answer(`PUT ${LS_PATH}`, {status: 202, body: {}});
      inline('FailedMutation', failed()); // stale
      inline('Mutating', [
        remoteComponent('main-network', 'Active'),
        remoteComponent('app-subnet', 'Instantiating'),
      ]);
      inline('Active', allActive());
      expect(await runCli(['deploy', 'infra.ts'], deps())).toBe(0);
      expect(lines.join('\n')).not.toContain('old failure');
    });
  });

  it('refuses (exit 2) before any write when the Live System is deployed in another environment', async () => {
    h.state.queue = registerUpdate();
    remote('Active', 'm-old', allActive(), 'dev');
    const code = await runCli(
      ['deploy', 'infra.ts', '--env', 'staging'],
      deps(),
    );
    expect(code).toBe(2);
    expect(writes()).toEqual([]);
    const out = lines.join('\n');
    expect(out).toContain('Personal/owner-1/dev');
    expect(out).toContain('Personal/owner-1/staging');
    expect(out).toMatch(/another name/);
  });

  it('refuses (exit 2) before any write when the deployed environment cannot be read', async () => {
    h.state.queue = registerUpdate();
    answer(LS_PATH, {status: 200, body: {status: 'Active'}});
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(2);
    expect(writes()).toEqual([]);
  });

  it('refuses before any request when a blocking validation issue is found', async () => {
    h.state.queue = [
      {status: 404},
      {status: 201},
      {status: 404},
      {
        status: 200,
        body: {
          ...validResult,
          valid: false,
          summary: {errors: 1, warnings: 0},
          liveSystemIssues: [
            {severity: 'error', blocking: true, code: 'x', message: 'bad'},
          ],
        },
      },
    ];
    expect(await runCli(['deploy', 'infra.ts'], deps())).toBe(1);
    expect(h.requests.filter(r => r.url.endsWith('/livesystems'))).toEqual([]);
  });

  it('returns after submitting with --no-wait', async () => {
    h.state.queue = registerOk();
    answer(LS_PATH, {status: 404});
    created('m-1');
    expect(await runCli(['deploy', 'infra.ts', '--no-wait'], deps())).toBe(0);
    expect(
      h.requests.filter(
        r => r.method === 'GET' && r.url.includes('/mutations/'),
      ),
    ).toEqual([]);
    expect(lines.join('\n')).toContain('not waiting');
  });

  it('prints a control-plane error without the secret, and exits 1', async () => {
    // An error whose message quotes the secret, as a careless server might.
    const code = await runCli(['deploy', 'infra.ts'], {
      ...deps(),
      createClient: () => {
        const err = Object.assign(new Error(`403 Forbidden: ${SECRET}`), {
          status: 403,
        });
        return {
          blueprints: {
            create: async () => {
              throw err;
            },
          },
        } as never;
      },
    });
    expect(code).toBe(1);
    expect(lines.join('\n')).toContain('403 Forbidden');
  });

  it('never prints the secret, even when the file name contains it', async () => {
    h.state.queue = registerOk();
    answer(LS_PATH, {status: 404});
    created('m-1');
    remote('Active', 'm-1', allActive());
    await runCli(['deploy', `${SECRET}.ts`, '--name', 'nope'], deps());
    expect(lines.join('\n')).toContain('***SECRET REDACTED***');
  });
});

describe('destroy', () => {
  it('refuses without --yes, sending nothing', async () => {
    expect(await runCli(['destroy', 'infra.ts'], deps())).toBe(2);
    expect(h.requests).toEqual([]);
    expect(lines.join('\n')).toContain('--yes');
  });

  it('deletes the Live System and waits until it is gone', async () => {
    h.state.queue = [{status: 202}];
    remote('Active', 'm-1', allActive());
    answer(LS_PATH, {status: 200, body: {status: 'Deleting'}}, {status: 404});
    expect(await runCli(['destroy', 'infra.ts', '--yes'], deps())).toBe(0);
    expect(writes()).toEqual([
      {method: 'DELETE', url: `https://api.test${LS_PATH}`},
    ]);
    expect(lines.join('\n')).toContain('Live System deleted');
  });

  it('takes a Live System still served with status Deleted as gone', async () => {
    h.state.queue = [{status: 202}];
    remote('Active', 'm-1', allActive());
    for (let i = 0; i < 20; i++) {
      answer(LS_PATH, {status: 200, body: {status: 'Deleted'}});
    }
    expect(
      await runCli(['destroy', 'infra.ts', '--yes', '--timeout', '1'], deps()),
    ).toBe(0);
    expect(lines.join('\n')).toContain('Live System deleted');
  });

  it('refuses (exit 2), deleting nothing, when the Live System is deployed in another environment', async () => {
    h.state.queue = [{status: 202}];
    remote('Active', 'm-1', allActive(), 'dev');
    const code = await runCli(
      ['destroy', 'infra.ts', '--env', 'prod', '--yes'],
      deps(),
    );
    expect(code).toBe(2);
    expect(writes()).toEqual([]);
    const out = lines.join('\n');
    expect(out).toContain('Personal/owner-1/dev');
    expect(out).toContain('Personal/owner-1/prod');
  });

  it('refuses (exit 2), deleting nothing, when the deployed environment cannot be read', async () => {
    h.state.queue = [{status: 202}];
    answer(LS_PATH, {status: 200, body: {status: 'Active'}});
    expect(await runCli(['destroy', 'infra.ts', '--yes'], deps())).toBe(2);
    expect(writes()).toEqual([]);
  });

  it('deletes nothing and exits 0 when there is no such Live System', async () => {
    h.state.queue = [{status: 202}];
    answer(LS_PATH, {status: 404});
    expect(await runCli(['destroy', 'infra.ts', '--yes'], deps())).toBe(0);
    expect(writes()).toEqual([]);
    expect(lines.join('\n')).toContain('nothing to delete');
  });
});

describe('control-plane URL', () => {
  it('warns when FRACTAL_API_URL is not https and not localhost', async () => {
    answer('/livesystems/Personal/owner-1/team/net-dev', {status: 404});
    await runCli(
      ['plan', 'infra.ts'],
      deps({FRACTAL_API_URL: 'http://api.example.com'}),
    );
    expect(lines.join('\n')).toMatch(/WARN .*not https/);
  });

  it('does not warn for https or for localhost', async () => {
    await runCli(['plan', 'infra.ts'], deps());
    await runCli(
      ['plan', 'infra.ts'],
      deps({FRACTAL_API_URL: 'http://localhost:8080'}),
    );
    await runCli(
      ['plan', 'infra.ts'],
      deps({FRACTAL_API_URL: 'http://127.0.0.1:8080'}),
    );
    expect(lines.join('\n')).not.toMatch(/not https/);
  });
});

describe('init', () => {
  it('writes a tsconfig.json that points the editor at the runner’s own types', async () => {
    const written: {path: string; text: string}[] = [];
    const code = await runCli(['init'], {
      ...deps(),
      writeFile: (path, text) => written.push({path, text}),
    });
    expect(code).toBe(0);
    expect(written).toHaveLength(1);
    expect(written[0].path).toBe('/work/tsconfig.json');
    const config = JSON.parse(written[0].text);
    expect(config.compilerOptions.noEmit).toBe(true);
    expect(config.compilerOptions.erasableSyntaxOnly).toBe(true);
    expect(config.compilerOptions.paths['@fractal_cloud/sdk']).toEqual([
      '/runner/node_modules/@fractal_cloud/sdk/dist/index.d.mts',
    ]);
  });

  it('keeps an existing tsconfig.json unless --force is given', async () => {
    const written: string[] = [];
    const base = {
      ...deps(),
      fileExists: () => true,
      writeFile: (path: string) => written.push(path),
    };
    expect(await runCli(['init'], base)).toBe(1);
    expect(written).toEqual([]);
    expect(await runCli(['init', '--force'], base)).toBe(0);
    expect(written).toEqual(['/work/tsconfig.json']);
  });
});

describe('usage', () => {
  it('prints usage and exits 0 for help, 2 for a bad command line', async () => {
    expect(await runCli(['--help'], deps())).toBe(0);
    expect(lines.join('\n')).toContain('fractal-sdk deploy <file>');
    expect(await runCli(['deploy'], deps())).toBe(2);
  });

  it('exits 1 with the contract explained when the export is not a deployment', async () => {
    const code = await runCli(['validate', 'infra.ts', '--offline'], {
      ...deps(),
      loadModule: async () => ({default: 42}),
    });
    expect(code).toBe(1);
    expect(lines.join('\n')).toContain('defineDeployment');
  });
});
