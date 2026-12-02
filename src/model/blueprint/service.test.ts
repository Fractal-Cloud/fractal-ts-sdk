/**
 * blueprint/service.test.ts — reading and deleting a registered blueprint,
 * with a mocked HTTP layer. The body is recorded in the shape fractal-blueprints
 * serializes `BlueprintDetailDto` (camelCase, enums as strings).
 */
import {describe, it, expect, beforeEach, vi} from 'vitest';

const h = vi.hoisted(() => {
  const requests: {method: string; url: string}[] = [];
  const state = {
    queue: [] as {status?: number; body?: unknown}[],
  };
  return {requests, state};
});

vi.mock('superagent', () => {
  const make = (method: string, url: string) => {
    const req: Record<string, unknown> = {};
    req.ok = () => req;
    req.set = () => req;
    req.then = (resolve: (v: unknown) => unknown) => {
      h.requests.push({method, url});
      return Promise.resolve(
        h.state.queue.shift() ?? {status: 200, body: {}},
      ).then(resolve);
    };
    return req;
  };
  return {
    default: {
      get: (u: string) => make('GET', u),
      delete: (u: string) => make('DELETE', u),
    },
  };
});

import {createFractal} from '../core';
import {ObjectStorage} from '../components/storage';
import {createFractalCloudClient} from '../client';

const cloud = createFractalCloudClient({clientId: 'cid', clientSecret: 's'});
const OWNER = '00000000-0000-0000-0000-000000000001';
const FRACTAL_ID = `Organizational/${OWNER}/fractal-cloud-platform/api-edge:1.1.0`;
const BP_URL = `https://api.fractal.cloud/blueprints/Organizational/${OWNER}/fractal-cloud-platform/api-edge/1.1.0`;

/** `GET /blueprints/...`: fractal-blueprints `BlueprintDetailDto`. */
const BLUEPRINT_BODY = {
  fractalId: FRACTAL_ID,
  description: 'Edge for the API',
  isPrivate: true,
  status: 'Active',
  reasonCode: '',
  components: [
    {
      id: 'edge',
      displayName: 'edge',
      description: '',
      type: 'NetworkAndCompute.PaaS.ContentDeliveryNetwork',
      version: '1.0.0',
      locked: false,
      recreateOnFailure: false,
      dependencies: ['gateway'],
      links: [{componentId: 'gateway', settings: {port: 443}}],
      outputFields: ['domainName'],
      parameters: {priceClass: 'PriceClass_100'},
    },
  ],
  created: '2026-10-19T08:00:00+00:00',
  createdBy: OWNER,
  updatedAt: '2026-10-19T08:00:00+00:00',
  updatedBy: OWNER,
  importedFrom: null,
  importedFromRef: null,
  documentationHash: null,
  documentation: null,
  snapshotHash: null,
  snapshotBytes: null,
  shareCode: null,
  tags: [],
  liveSystemsCount: 0,
  operations: [],
};

beforeEach(() => {
  h.requests.length = 0;
  h.state.queue = [];
});

describe('blueprints.get()', () => {
  it('reads a registered blueprint by its Fractal id', async () => {
    h.state.queue = [{status: 200, body: BLUEPRINT_BODY}];
    const blueprint = await cloud.blueprints.get(FRACTAL_ID);
    expect(h.requests).toEqual([{method: 'GET', url: BP_URL}]);
    expect(blueprint).toEqual({
      fractalId: FRACTAL_ID,
      description: 'Edge for the API',
      isPrivate: true,
      status: 'Active',
      components: [
        {
          id: 'edge',
          type: 'NetworkAndCompute.PaaS.ContentDeliveryNetwork',
          displayName: 'edge',
          parameters: {priceClass: 'PriceClass_100'},
          dependencies: ['gateway'],
          links: [{componentId: 'gateway', settings: {port: 443}}],
        },
      ],
    });
  });

  it('reads it by the Fractal, at the path blueprints.create writes', async () => {
    h.state.queue = [{status: 200, body: BLUEPRINT_BODY}];
    const fractal = createFractal({
      id: 'api-edge',
      version: {major: 1, minor: 1, patch: 0},
      boundedContextId: {
        ownerType: 'Organizational',
        ownerId: OWNER,
        name: 'fractal-cloud-platform',
      },
      blueprint: bp => ({edge: bp.add(ObjectStorage({id: 'edge'}))}),
    });
    await cloud.blueprints.get(fractal);
    expect(h.requests).toEqual([{method: 'GET', url: BP_URL}]);
  });

  it('is null when that version is not registered', async () => {
    h.state.queue = [{status: 404}];
    expect(await cloud.blueprints.get(FRACTAL_ID)).toBeNull();
  });

  it('refuses an id that is not <ownerType>/<ownerId>/<boundedContext>/<fractal>:<version>', async () => {
    for (const id of [
      'api-edge:1.1.0',
      `Organizational/${OWNER}/fractal-cloud-platform/api-edge`,
      `Organizational/${OWNER}/fractal-cloud-platform/api-edge:`,
      `Organizational/${OWNER}/fractal-cloud-platform/..:1.1.0`,
      `Organizational/${OWNER}/fractal-cloud-platform/api-edge:1.1.0/x`,
    ]) {
      await expect(cloud.blueprints.get(id)).rejects.toThrow(
        /is not a Fractal id/,
      );
    }
    expect(h.requests).toEqual([]);
  });
});

describe('blueprints.delete()', () => {
  it('deletes the blueprint version', async () => {
    h.state.queue = [{status: 202}];
    await cloud.blueprints.delete(FRACTAL_ID);
    expect(h.requests).toEqual([{method: 'DELETE', url: BP_URL}]);
  });

  it('refuses a malformed id before any request', async () => {
    await expect(cloud.blueprints.delete('nope')).rejects.toThrow(
      /is not a Fractal id/,
    );
    expect(h.requests).toEqual([]);
  });
});
