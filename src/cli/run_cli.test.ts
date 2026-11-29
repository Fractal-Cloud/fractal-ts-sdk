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
  const state = {
    /** Answers for superagent, in order. */
    queue: [] as {status?: number; body?: unknown}[],
  };
  return {requests, state};
});

vi.mock('superagent', () => {
  const make = (method: string, url: string) => {
    const req: Record<string, unknown> = {};
    req.ok = () => req;
    req.set = () => req;
    req.send = () => req;
    req.then = (
      resolve: (v: unknown) => unknown,
      reject: (e: unknown) => unknown,
    ) => {
      h.requests.push({method, url});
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
import type {CliDeps} from './cli_deps';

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
      Subnet({id: 'app-subnet'}).withCidrBlock('10.0.1.0/24').dependsOn(network),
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

const fakeFetch = vi.fn(async (input: string | URL, init?: RequestInit) => {
  const url = String(input);
  const method = init?.method ?? 'GET';
  h.requests.push({method, url});
  const path = new URL(url).pathname;
  const next = fetchAnswers[path]?.shift() ?? {status: 404};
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
  sleep: async () => undefined,
  now: () => Date.parse('2026-11-28T10:00:00.000Z'),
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
  h.state.queue = [];
  fetchAnswers = {};
  lines = [];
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
    expect(out).toContain('Plan: 2 to create, 0 to update, 0 unchanged, 0 to delete.');
  });

  it('reports updates, unchanged and removed components against the deployed Live System', async () => {
    fetchAnswers[BP_PATH] = [{status: 200, body: {}}];
    fetchAnswers[LS_PATH] = [
      {
        status: 200,
        body: {
          status: 'Active',
          components: [
            remoteComponent('main-network', 'Active'),
            remoteComponent('app-subnet', 'Active', {
              parameters: {cidrBlock: '10.0.9.0/24'},
            }),
            {id: 'old-thing', type: 'Storage.PaaS.AwsS3', status: 'Active'},
          ],
        },
      },
    ];
    const code = await runCli(['plan', 'infra.ts', '--env', 'dev'], deps());
    expect(code).toBe(0);
    expect(writes()).toEqual([]);
    const out = lines.join('\n');
    expect(out).toContain('~ blueprint net 1.0.0');
    expect(out).toMatch(/= main-network/);
    expect(out).toMatch(/~ app-subnet.*parameters/);
    expect(out).toMatch(/- old-thing/);
    expect(out).toContain('Plan: 0 to create, 1 to update, 1 unchanged, 1 to delete.');
  });
});

describe('deploy', () => {
  const submitOk = () => [
    {status: 404}, // blueprint GET: not registered
    {status: 201}, // blueprint POST
    {status: 404}, // validate: live system exists?
    {status: 200, body: validResult}, // validate
    {status: 404}, // deploy: live system exists?
    {status: 201}, // live system POST
  ];

  it('registers the blueprint, submits, streams each component status and exits 0 when all are Active', async () => {
    h.state.queue = submitOk();
    fetchAnswers[LS_PATH] = [
      {
        status: 200,
        body: {
          status: 'Mutating',
          components: [
            remoteComponent('main-network', 'Instantiating'),
            remoteComponent('app-subnet', 'Unknown'),
          ],
        },
      },
      {
        status: 200,
        body: {
          status: 'Mutating',
          components: [
            remoteComponent('main-network', 'Active'),
            remoteComponent('app-subnet', 'Instantiating'),
          ],
        },
      },
      {
        status: 200,
        body: {
          status: 'Active',
          components: [
            remoteComponent('main-network', 'Active'),
            remoteComponent('app-subnet', 'Active'),
          ],
        },
      },
    ];
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(0);
    expect(h.requests.map(r => `${r.method} ${new URL(r.url).pathname}`)).toEqual([
      `GET ${BP_PATH}`,
      `POST ${BP_PATH}`,
      `GET ${LS_PATH}`,
      'POST /livesystems/validate',
      `GET ${LS_PATH}`,
      'POST /livesystems',
      `GET ${LS_PATH}`,
      `GET ${LS_PATH}`,
      `GET ${LS_PATH}`,
    ]);
    const statusLines = lines.filter(l => l.includes('Component status'));
    expect(statusLines.map(l => l.replace(/^\[[^\]]+\] /, ''))).toEqual([
      'CHECK Component status  component=main-network status=Instantiating',
      'CHECK Component status  component=app-subnet status=Unknown',
      'CHECK Component status  component=main-network status=Active',
      'CHECK Component status  component=app-subnet status=Instantiating',
      'CHECK Component status  component=app-subnet status=Active',
    ]);
    expect(lines.at(-1)).toMatch(/INFO  Live System Active  system=Personal\/owner-1\/team\/net-dev/);
  });

  it('exits 1 and shows the reason when a component fails', async () => {
    h.state.queue = submitOk();
    fetchAnswers[LS_PATH] = [
      {
        status: 200,
        body: {
          status: 'FailedMutation',
          components: [
            remoteComponent('main-network', 'Active'),
            remoteComponent('app-subnet', 'Failed', {
              lastOperationStatusMessage: 'CIDR overlaps 10.0.0.0/24',
              errorCode: 'InvalidSubnet',
            }),
          ],
        },
      },
    ];
    const code = await runCli(['deploy', 'infra.ts'], deps());
    expect(code).toBe(1);
    const out = lines.join('\n');
    expect(out).toMatch(/ERROR Live System deployment failed.*status=FailedMutation/);
    expect(out).toMatch(
      /ERROR Component failed  component=app-subnet status=Failed code=InvalidSubnet reason="CIDR overlaps 10\.0\.0\.0\/24"/,
    );
  });

  it('exits 1 on a timeout, naming the components that are not Active', async () => {
    h.state.queue = submitOk();
    let t = 0;
    fetchAnswers[LS_PATH] = Array.from({length: 50}, () => ({
      status: 200,
      body: {
        status: 'Mutating',
        components: [
          remoteComponent('main-network', 'Active'),
          remoteComponent('app-subnet', 'Instantiating', {
            lastOperationStatusMessage: 'waiting for quota',
          }),
        ],
      },
    }));
    const code = await runCli(['deploy', 'infra.ts', '--timeout', '1'], {
      ...deps(),
      now: () => Date.parse('2026-11-28T10:00:00.000Z') + t,
      sleep: async ms => {
        t += ms;
      },
    });
    expect(code).toBe(1);
    expect(lines.join('\n')).toMatch(
      /timed out[\s\S]*component=app-subnet status=Instantiating reason="waiting for quota"/,
    );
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
    h.state.queue = submitOk();
    expect(await runCli(['deploy', 'infra.ts', '--no-wait'], deps())).toBe(0);
    expect(fakeFetch).not.toHaveBeenCalledWith(
      expect.stringContaining(LS_PATH),
      expect.anything(),
    );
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
    h.state.queue = submitOk();
    fetchAnswers[LS_PATH] = [
      {
        status: 200,
        body: {
          status: 'Active',
          components: [
            remoteComponent('main-network', 'Active'),
            remoteComponent('app-subnet', 'Active'),
          ],
        },
      },
    ];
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
    fetchAnswers[LS_PATH] = [
      {status: 200, body: {status: 'Deleting', components: []}},
      {status: 404},
    ];
    expect(await runCli(['destroy', 'infra.ts', '--yes'], deps())).toBe(0);
    expect(h.requests[0]).toEqual({
      method: 'DELETE',
      url: `https://api.test${LS_PATH}`,
    });
    expect(lines.join('\n')).toContain('Live System deleted');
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
