/**
 * kaas_offers.test.ts — the KaaS offers (`NetworkAndCompute.PaaS.Kubernetes`):
 * the cluster type aria-agent-fractalcloud finds by exact match, and the offers
 * that emit it.
 */
import {describe, expect, it} from 'vitest';
import {createFractal} from './core';
import type {AnyNode, LiveSystemComponent, Offer} from './core';
import {ContainerPlatform} from './components/network_and_compute';
import {Broker} from './components/messaging';
import {KeyValueDbms} from './components/key_value_dbms';
import {
  Aks,
  ArubaKaas,
  Eks,
  FractalKaaS,
  Gke,
} from './offers/network_and_compute';
import {FractalValkey} from './offers/fractal_cloud_storage';
import {FractalKafka} from './offers/fractal_cloud_messaging';

const version = {major: 1, minor: 0, patch: 0};

const build = (nodes: Record<string, AnyNode>, select: Record<string, Offer>) =>
  createFractal({
    id: 'managed',
    version,
    boundedContextId: {id: 'managed-team'},
    blueprint: bp => {
      const added: Record<string, AnyNode> = {};
      for (const [id, node] of Object.entries(nodes)) {
        added[id] = bp.add(node as never);
      }
      return added;
    },
  }).toLiveSystem({
    name: 'acme-managed',
    environment: {},
    select: select as never,
  });

const get = (
  components: readonly LiveSystemComponent[],
  id: string,
): LiveSystemComponent => components.find(c => c.id === id)!;

const KAAS = 'NetworkAndCompute.PaaS.Kubernetes';

const WIIT_CONFIG = {
  controlPlaneFlavor: 'cp.small',
  workerFlavor: 'w.medium',
  image: 'talos-1.14',
};

const kaasOffers: ReadonlyArray<[string, Offer, string]> = [
  ['ArubaKaas', ArubaKaas({}), 'Aruba'],
  ['FractalKaaS', FractalKaaS(WIIT_CONFIG), 'WIIT'],
];

describe('the KaaS offers', () => {
  it.each(kaasOffers)(
    '%s emits a PaaS.Kubernetes component',
    (_name, offer, provider) => {
      const ls = build(
        {platform: ContainerPlatform({id: 'platform'})},
        {
          platform: offer,
        },
      );
      const cluster = get(ls.components, 'platform');
      expect(cluster.type).toBe(KAAS);
      expect(cluster.provider).toBe(provider);
      expect(cluster.deliveryModel).toBe('PaaS');
    },
  );

  it('ArubaKaas sends its contract parameters', () => {
    const ls = build(
      {platform: ContainerPlatform({id: 'platform'})},
      {
        platform: ArubaKaas({nodePoolCount: 5, ha: false}),
      },
    );
    expect(get(ls.components, 'platform').parameters).toMatchObject({
      nodePoolCount: 5,
      ha: false,
    });
  });

  it('FractalKaaS sends its contract parameters', () => {
    const ls = build(
      {platform: ContainerPlatform({id: 'platform'})},
      {
        platform: FractalKaaS({
          ...WIIT_CONFIG,
          workerCount: 5,
          publicApi: true,
        }),
      },
    );
    expect(get(ls.components, 'platform').parameters).toMatchObject({
      controlPlaneFlavor: 'cp.small',
      workerFlavor: 'w.medium',
      image: 'talos-1.14',
      workerCount: 5,
      publicApi: true,
    });
  });

  it('takes the neutral Kubernetes version', () => {
    const ls = build(
      {
        platform: ContainerPlatform({id: 'platform'}).withKubernetesVersion(
          'v1.37.1',
        ),
      },
      {platform: FractalKaaS(WIIT_CONFIG)},
    );
    expect(get(ls.components, 'platform').parameters).toMatchObject({
      kubernetesVersion: 'v1.37.1',
    });
  });

  it.each(kaasOffers)('a FractalValkey on %s is accepted', (_name, offer) => {
    const cluster = ContainerPlatform({id: 'platform'});
    const ls = build(
      {
        platform: cluster,
        service: KeyValueDbms({id: 'service'}).dependsOn(cluster),
      },
      {platform: offer, service: FractalValkey({})},
    );
    expect(get(ls.components, 'service').dependencies).toEqual(['platform']);
  });

  it.each(kaasOffers)('a FractalKafka on %s is accepted', (_name, offer) => {
    const cluster = ContainerPlatform({id: 'platform'});
    const ls = build(
      {
        platform: cluster,
        kafka: Broker({id: 'kafka'}).dependsOn(cluster),
      },
      {platform: offer, kafka: FractalKafka({})},
    );
    expect(get(ls.components, 'kafka').dependencies).toEqual(['platform']);
  });
});

describe('a FractalCloud offer on a cluster of another type', () => {
  it.each([
    ['Aks', Aks({})],
    ['Eks', Eks({region: 'eu-central-1'})],
    ['Gke', Gke({})],
  ])(
    'is refused on %s: the SDK will not silently re-place it on the designated cluster',
    (_n, offer) => {
      const cluster = ContainerPlatform({id: 'platform'});
      const refused = () =>
        build(
          {
            platform: cluster,
            service: KeyValueDbms({id: 'service'}).dependsOn(cluster),
          },
          {platform: offer, service: FractalValkey({})},
        );
      expect(refused).toThrow('which its agent does not find');
      expect(refused).toThrow(`it matches ${KAAS} exactly`);
      expect(refused).toThrow('ArubaKaas or FractalKaaS');
    },
  );
});

describe('a FractalCloud offer with no cluster dependency', () => {
  it('is accepted: the platform places it on the designated cluster of its family', () => {
    const ls = build(
      {service: KeyValueDbms({id: 'service'})},
      {service: FractalValkey({})},
    );
    expect(get(ls.components, 'service')).toMatchObject({
      type: 'Storage.PaaS.FractalValkey',
      dependencies: [],
    });
  });
});
