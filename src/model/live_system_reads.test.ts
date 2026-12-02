/**
 * live_system_reads.test.ts — reading a deployed Live System the way the
 * control plane serves it, and deploying it back conditionally.
 *
 * The bodies below are recorded in the shape fractal-livesystems serializes
 * (ASP.NET Core, camelCase, enums as strings):
 *   - `GET /livesystems/{id}` answers `LiveSystemDto`: status, fractal id,
 *     current mutation id, provider per component. It carries NO components.
 *   - `GET /livesystems/{id}/mutations/{mutationId}` answers
 *     `LiveSystemMutationDto`: the components under `componentsById`, each with
 *     its status, output fields and provider.
 *   - `GET /livesystems/{id}/components/{componentId}/parameters` answers
 *     `LiveSystemComponentParametersDto`.
 */
import {describe, it, expect, beforeEach, vi} from 'vitest';

const h = vi.hoisted(() => {
  const requests: {
    method: string;
    url: string;
    body?: unknown;
    headers: Record<string, string>;
  }[] = [];
  const state = {
    queue: [] as {
      status?: number;
      body?: unknown;
      header?: Record<string, string>;
      throws?: unknown;
    }[],
  };
  return {requests, state};
});

vi.mock('superagent', () => {
  const make = (method: string, url: string) => {
    const req: Record<string, unknown> = {body: undefined};
    const headers: Record<string, string> = {};
    req.ok = () => req;
    req.set = (key: string | Record<string, string>, value?: string) => {
      if (typeof key === 'string') {
        headers[key] = value ?? '';
      } else {
        Object.assign(headers, key);
      }
      return req;
    };
    req.send = (b: unknown) => {
      req.body = b;
      return req;
    };
    req.then = (
      resolve: (v: unknown) => unknown,
      reject: (e: unknown) => unknown,
    ) => {
      h.requests.push({method, url, body: req.body, headers});
      const next = h.state.queue.shift() ?? {status: 200, body: {}};
      return next.throws === undefined
        ? Promise.resolve({header: {}, ...next}).then(resolve, reject)
        : Promise.reject(next.throws).then(resolve, reject);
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
import {createFractalCloudClient} from './client';
import {LiveSystemConflictError} from './live_system_conflict_error';

const cloud = createFractalCloudClient({
  clientId: 'cid',
  clientSecret: 'secret',
  retry: false,
});
const OWNER = '00000000-0000-0000-0000-000000000001';
const LS_ID = `Personal/${OWNER}/reusable-templates/acme-storage`;
const LS_URL = `https://api.fractal.cloud/livesystems/${LS_ID}`;
const FRACTAL_ID = `Personal/${OWNER}/reusable-templates/basic-storage:1.0.0`;
const MUTATION_ID = '6b0c3a52-9a3e-4f7e-8d65-1f2a0c9e4b11';

function liveSystem() {
  return createFractal({
    id: 'basic-storage',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId: {
      ownerType: 'Personal',
      ownerId: OWNER,
      name: 'reusable-templates',
    },
    blueprint: bp => ({
      uploads: bp.add(ObjectStorage({id: 'uploads'}).withRetentionDays(30)),
    }),
  }).toLiveSystem({
    name: 'acme-storage',
    environment: {ownerType: 'Personal', ownerId: OWNER, name: 'dev'},
    select: {uploads: AwsS3({region: 'us-east-1'})},
  });
}

/** `GET /livesystems/{id}`: fractal-livesystems `LiveSystemDto` (LiveSystemDto.cs:7-34). */
const LIVE_SYSTEM_BODY = {
  liveSystemId: LS_ID,
  fractalId: FRACTAL_ID,
  requesterId: OWNER,
  blueprint: {
    fractalId: FRACTAL_ID,
    description: 'basic-storage',
    isPrivate: false,
    status: 'Active',
    reasonCode: '',
    components: [
      {
        id: 'uploads',
        displayName: 'uploads',
        description: '',
        type: 'Storage.PaaS.FilesAndBlobs',
        version: '1.0.0',
        locked: false,
        recreateOnFailure: false,
        dependencies: [],
        links: [],
        outputFields: [],
        parameters: {lifecycleExpirationDays: 30},
      },
    ],
    created: '2026-11-30T09:58:00+00:00',
    createdBy: OWNER,
    updatedAt: '2026-11-30T09:58:00+00:00',
    updatedBy: OWNER,
  },
  created: '2026-11-30T10:00:00+00:00',
  status: 'Active',
  statusMessage: '',
  environment: {
    id: {type: 'Personal', ownerId: OWNER, shortName: 'dev'},
    parameters: {},
  },
  currentMutationId: MUTATION_ID,
  lastUpdated: '2026-11-30T10:05:00+00:00',
  genericProvider: 'AWS',
  amountOfComponents: 1,
  providerByComponentId: {uploads: 'AWS'},
  componentGraphById: {
    uploads: {
      type: 'Storage.PaaS.AwsS3',
      dependencies: [],
      links: [],
      reference: null,
      displayName: 'uploads',
      description: '',
      version: '1.0.0',
      locked: false,
      recreateOnFailure: false,
      provider: 'AWS',
    },
  },
};

/** `GET /livesystems/{id}/mutations/{mutationId}`: `LiveSystemMutationDto` (LiveSystemMutationDto.cs:5-14). */
const MUTATION_BODY = {
  liveSystemId: LS_ID,
  id: MUTATION_ID,
  status: 'Completed',
  created: '2026-11-30T10:00:00+00:00',
  lastUpdated: '2026-11-30T10:05:00+00:00',
  componentsReadyIds: ['uploads'],
  componentsFailedIds: [],
  componentsById: {
    uploads: {
      displayName: 'uploads',
      description: '',
      type: 'Storage.PaaS.AwsS3',
      id: 'uploads',
      version: '1.0.0',
      locked: false,
      recreateOnFailure: false,
      parameters: {lifecycleExpirationDays: 30, region: 'us-east-1'},
      dependencies: [],
      links: [],
      status: 'Active',
      outputFields: {bucketName: 'acme-uploads', retentionDays: 30},
      lastUpdated: '2026-11-30T10:05:00+00:00',
      lastOperationRetried: 0,
      provider: 'AWS',
      lastOperationStatusMessage: '',
      checksum: null,
      systemMutationId: MUTATION_ID,
      errorCode: '',
      reference: null,
      diagnostics: [],
      dnsZoneGrants: null,
      agentDiagnostics: [],
    },
  },
  componentsBlocked: {},
};

const ETAG = '"0f3c9a7d2b1e4f5a6c7d8e9f0a1b2c3d4e5f6a7b"';

beforeEach(() => {
  h.requests.length = 0;
  h.state.queue = [];
});

describe('liveSystems.outputs()', () => {
  it('reads the components from the current mutation, since the Live System read carries none', async () => {
    h.state.queue = [
      {status: 200, body: LIVE_SYSTEM_BODY},
      {status: 200, body: MUTATION_BODY},
    ];
    const state = await cloud.liveSystems.outputs(liveSystem());
    expect(h.requests.map(r => `${r.method} ${r.url}`)).toEqual([
      `GET ${LS_URL}`,
      `GET ${LS_URL}/mutations/${MUTATION_ID}`,
    ]);
    expect(state.status).toBe('Active');
    expect(state.components.uploads.status).toBe('Active');
    expect(state.components.uploads.outputFields).toEqual({
      bucketName: 'acme-uploads',
      retentionDays: '30',
    });
  });

  it("carries the Live System's fractal id, entity tag and each component's provider", async () => {
    h.state.queue = [
      {status: 200, body: LIVE_SYSTEM_BODY, header: {etag: ETAG}},
      {status: 200, body: MUTATION_BODY},
    ];
    const state = await cloud.liveSystems.outputs(LS_ID);
    expect(state.fractalId).toBe(FRACTAL_ID);
    expect(state.etag).toBe(ETAG);
    expect(state.components.uploads.provider).toBe('AWS');
  });

  it('has no entity tag when the control plane sends none', async () => {
    h.state.queue = [
      {status: 200, body: LIVE_SYSTEM_BODY},
      {status: 200, body: MUTATION_BODY},
    ];
    const state = await cloud.liveSystems.outputs(LS_ID);
    expect(state.etag).toBeUndefined();
  });

  it('reads no mutation when the Live System names no current one', async () => {
    const {currentMutationId: _omitted, ...withoutMutation} = LIVE_SYSTEM_BODY;
    h.state.queue = [{status: 200, body: withoutMutation}];
    const state = await cloud.liveSystems.outputs(LS_ID);
    expect(state.components).toEqual({});
    expect(h.requests).toHaveLength(1);
  });

  it('refuses a Live System id that is not <ownerType>/<ownerId>/<boundedContext>/<name>', async () => {
    for (const id of [
      'acme-storage',
      `Personal/${OWNER}/reusable-templates/../x`,
      `Personal/${OWNER}/reusable-templates/acme/extra`,
      `Personal/${OWNER}//acme-storage`,
    ]) {
      await expect(cloud.liveSystems.outputs(id)).rejects.toThrow(
        /is not a Live System id/,
      );
    }
    expect(h.requests).toEqual([]);
  });
});

describe('liveSystems.componentParameters()', () => {
  it("reads one component's stored parameters", async () => {
    h.state.queue = [
      {
        status: 200,
        body: {
          componentId: 'uploads',
          parameters: {containerImage: 'ghcr.io/acme/app:1.2.3', replicas: 2},
        },
      },
    ];
    const parameters = await cloud.liveSystems.componentParameters(
      LS_ID,
      'uploads',
    );
    expect(parameters).toEqual({
      containerImage: 'ghcr.io/acme/app:1.2.3',
      replicas: 2,
    });
    expect(h.requests.map(r => `${r.method} ${r.url}`)).toEqual([
      `GET ${LS_URL}/components/uploads/parameters`,
    ]);
  });

  it('accepts the model Live System and percent-encodes the component id', async () => {
    h.state.queue = [{status: 200, body: {componentId: 'a/b', parameters: {}}}];
    await cloud.liveSystems.componentParameters(liveSystem(), 'a/b');
    expect(h.requests[0].url).toBe(`${LS_URL}/components/a%2Fb/parameters`);
  });

  it('is null when the Live System or the component does not exist', async () => {
    h.state.queue = [{status: 404}];
    expect(
      await cloud.liveSystems.componentParameters(LS_ID, 'missing'),
    ).toBeNull();
  });
});

describe('liveSystems.deploy() with ifMatch', () => {
  it('sends If-Match on the update', async () => {
    h.state.queue = [{status: 200}, {status: 200}];
    await cloud.liveSystems.deploy(liveSystem(), {
      mode: 'fire-and-forget',
      skipValidation: true,
      ifMatch: ETAG,
    });
    const put = h.requests.find(r => r.method === 'PUT')!;
    expect(put.url).toBe(LS_URL);
    expect(put.headers['If-Match']).toBe(ETAG);
  });

  it('sends no If-Match without the option', async () => {
    h.state.queue = [{status: 200}, {status: 200}];
    await cloud.liveSystems.deploy(liveSystem(), {
      mode: 'fire-and-forget',
      skipValidation: true,
    });
    const put = h.requests.find(r => r.method === 'PUT')!;
    expect('If-Match' in put.headers).toBe(false);
  });

  it('throws LiveSystemConflictError when the Live System changed since it was read (412)', async () => {
    h.state.queue = [
      {status: 200},
      {
        throws: {
          status: 412,
          response: {
            status: 412,
            body: {
              reasonCode: 'LiveSystemChanged',
              message: `Live System ${LS_ID} was changed since it was read.`,
            },
          },
        },
      },
    ];
    const error = await cloud.liveSystems
      .deploy(liveSystem(), {
        mode: 'fire-and-forget',
        skipValidation: true,
        ifMatch: ETAG,
      })
      .catch((e: unknown) => e);
    expect(error).toBeInstanceOf(LiveSystemConflictError);
    const conflict = error as LiveSystemConflictError;
    expect(conflict.liveSystemId).toBe(LS_ID);
    expect(conflict.message).toContain('Nothing was written');
    expect(conflict.message).toContain('cloud.liveSystems.outputs');
  });

  it('creates nothing when the Live System it must match does not exist', async () => {
    h.state.queue = [{status: 404}];
    await expect(
      cloud.liveSystems.deploy(liveSystem(), {
        mode: 'fire-and-forget',
        skipValidation: true,
        ifMatch: ETAG,
      }),
    ).rejects.toBeInstanceOf(LiveSystemConflictError);
    expect(h.requests.map(r => r.method)).toEqual(['GET']);
  });
});
