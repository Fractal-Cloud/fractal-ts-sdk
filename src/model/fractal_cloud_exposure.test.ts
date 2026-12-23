/**
 * fractal_cloud_exposure.test.ts — publishing a FractalCloud managed service
 * outside its cluster (`externalAccess`, `externalNames`,
 * `externalSourceRanges`, aria-agent-fractalcloud v0.2.1): what reaches the
 * agent, and what is refused while the Live System is built.
 */
import {describe, it, expect} from 'vitest';
import {createFractal, defineOffer} from './core';
import type {AnyNode, LiveSystemComponent, Offer} from './core';
import {ContainerPlatform} from './components/network_and_compute';
import {Search} from './components/storage';
import {Datalake, DistributedDataProcessing} from './components/big_data';
import {Broker} from './components/messaging';
import {KeyValueDbms} from './components/key_value_dbms';
import {DocumentDbms} from './components/document_dbms';
import {DataCatalog} from './components/data_catalog';
import {NetworkAndCompute_PaaS_Kubernetes_WIIT} from './offers/generated/network_and_compute';
import {
  FractalFerretDb,
  FractalOpenSearch,
  FractalValkey,
} from './offers/fractal_cloud_storage';
import {
  FractalDatalake,
  FractalSparkPlatform,
  FractalUnityCatalog,
} from './offers/fractal_cloud_big_data';
import {FractalArtemis, FractalKafka} from './offers/fractal_cloud_messaging';
import {secretRef} from './secret';
import {refuseUnsafeExposure} from './offers/fractal_cloud_exposure';

const environment = {};
const boundedContextId = {id: 'managed-team'};
const version = {major: 1, minor: 0, patch: 0};

const Kaas = defineOffer<'NetworkAndCompute.ContainerPlatform', object>({
  satisfies: 'NetworkAndCompute.ContainerPlatform',
  contract: NetworkAndCompute_PaaS_Kubernetes_WIIT,
  provider: 'WIIT',
  deliveryModel: 'PaaS',
});
const KAAS_CONFIG = {
  controlPlaneFlavor: 'cp.small',
  workerFlavor: 'w.medium',
  image: 'talos-1.14',
} as never;

/** `node` on a cluster of its Live System (or `standalone`), `offer` selected. */
const build = (
  node: AnyNode,
  offer: Offer,
  standalone = false,
): LiveSystemComponent => {
  const cluster = ContainerPlatform({id: 'platform'});
  const live = createFractal({
    id: 'managed',
    version,
    boundedContextId,
    blueprint: bp => {
      if (standalone) {
        return {service: bp.add(node as never)};
      }
      return {
        platform: bp.add(cluster),
        service: bp.add(
          (node as AnyNode & {dependsOn: (n: AnyNode) => AnyNode}).dependsOn(
            cluster,
          ) as never,
        ),
      };
    },
  }).toLiveSystem({
    name: 'acme-managed',
    environment,
    select: (standalone
      ? {service: offer}
      : {platform: Kaas(KAAS_CONFIG), service: offer}) as never,
  });
  return live.components.find(c => c.id === 'service')!;
};

const EXPOSED = {
  externalAccess: true,
  externalNames: ['data.example.com'],
  externalSourceRanges: ['203.0.113.0/24'],
};

type Service = [
  name: string,
  node: () => AnyNode,
  offer: (config: Record<string, unknown>) => Offer,
  designated: boolean,
];

const SERVICES: Service[] = [
  [
    'FractalValkey',
    () => KeyValueDbms({id: 'service'}),
    c => FractalValkey(c as never),
    true,
  ],
  [
    'FractalFerretDb',
    () => DocumentDbms({id: 'service'}),
    c => FractalFerretDb(c as never),
    true,
  ],
  [
    'FractalOpenSearch',
    () => Search({id: 'service'}),
    c => FractalOpenSearch(c as never),
    true,
  ],
  [
    'FractalKafka',
    () => Broker({id: 'service'}),
    c => FractalKafka(c as never),
    true,
  ],
  [
    'FractalArtemis',
    () => Broker({id: 'service'}),
    c => FractalArtemis(c as never),
    true,
  ],
  [
    'FractalUnityCatalog',
    () => DataCatalog({id: 'service'}),
    c => FractalUnityCatalog(c as never),
    false,
  ],
];

describe.each(SERVICES)(
  '%s outside its cluster',
  (_name, node, offer, designated) => {
    it('sends nothing new when the settings are not used', () => {
      expect(build(node(), offer({})).parameters).toEqual({});
    });

    it('sends the three keys as written', () => {
      expect(build(node(), offer(EXPOSED)).parameters).toEqual(EXPOSED);
    });

    it('refuses access without names or without source ranges', () => {
      for (const missing of [undefined, []]) {
        expect(() =>
          build(node(), offer({...EXPOSED, externalNames: missing})),
        ).toThrow(/externalNames/);
        expect(() =>
          build(node(), offer({...EXPOSED, externalSourceRanges: missing})),
        ).toThrow(/externalSourceRanges/);
      }
    });

    it('refuses ranges that admit every address', () => {
      for (const ranges of [['0.0.0.0/0'], ['::/0']]) {
        expect(() =>
          build(node(), offer({...EXPOSED, externalSourceRanges: ranges})),
        ).toThrow(/every address/);
      }
    });

    it.each([
      ['10.0.0.0/7', '/8', 'IPv4'],
      ['0.0.0.0/1', '/8', 'IPv4'],
      ['fc00::/15', '/16', 'IPv6'],
      ['::/1', '/16', 'IPv6'],
    ])('refuses %s, wider than %s', (range, limit, family) => {
      const ranges = ['203.0.113.0/24', range];
      expect(() =>
        build(node(), offer({...EXPOSED, externalSourceRanges: ranges})),
      ).toThrow(
        `'${range}' is wider than ${limit}, the widest ${family} range the SDK accepts`,
      );
    });

    it('sends the widest ranges it accepts as written', () => {
      const externalSourceRanges = ['10.0.0.0/8', 'fc00::/16'];
      expect(
        build(node(), offer({...EXPOSED, externalSourceRanges})).parameters,
      ).toEqual({...EXPOSED, externalSourceRanges});
    });

    it('refuses names and ranges that externalAccess does not switch on', () => {
      expect(() =>
        build(node(), offer({externalNames: ['data.example.com']})),
      ).toThrow(/externalAccess is not set/);
      expect(() =>
        build(node(), offer({externalSourceRanges: ['203.0.113.0/24']})),
      ).toThrow(/externalAccess is not set/);
    });

    it('accepts them beside an explicit externalAccess: false', () => {
      const off = {...EXPOSED, externalAccess: false};
      expect(build(node(), offer(off)).parameters).toEqual(off);
    });

    it('refuses an environment-secret reference for any of the three', () => {
      for (const key of Object.keys(EXPOSED)) {
        expect(() =>
          build(node(), offer({...EXPOSED, [key]: secretRef('exposure')})),
        ).toThrow(new RegExp(`${key} .*secret reference`));
      }
    });

    it.runIf(designated)('refuses access on a standalone service', () => {
      expect(() => build(node(), offer(EXPOSED), true)).toThrow(
        /externalAccess is not available on a standalone service/,
      );
    });

    it.runIf(designated)(
      'leaves a standalone service that does not ask for access as it was',
      () => {
        expect(build(node(), offer({}), true).parameters).toEqual({});
        expect(
          build(node(), offer({externalAccess: false}), true).parameters,
        ).toEqual({externalAccess: false});
      },
    );
  },
);

describe('external names', () => {
  const valkey = (externalNames: unknown) =>
    build(
      KeyValueDbms({id: 'service'}),
      FractalValkey({...EXPOSED, externalNames} as never),
    );

  it.each([
    'db.example.com',
    'db',
    'a-1.example.com',
    '1.example.com',
    '01.2.3.4',
    '256.1.1.1',
    `${'a'.repeat(63)}.example.com`,
  ])('accepts %s', name => {
    expect(() => valkey([name])).not.toThrow();
  });

  it.each([
    '',
    'DB.example.com',
    'db.example.com.',
    '*.example.com',
    '10.0.0.1',
    '2001:db8::1',
    'db_1.example.com',
    '-db.example.com',
    'db-.example.com',
    'db..example.com',
    'db.example.com/x',
    `${'a'.repeat(64)}.example.com`,
    Array(4).fill('a'.repeat(63)).join('.'),
  ])('refuses %j', name => {
    expect(() => valkey([name])).toThrow(/externalNames/);
  });

  it('refuses a name listed twice', () => {
    expect(() => valkey(['db.example.com', 'db.example.com'])).toThrow(/twice/);
  });

  it('refuses a name or a range that is not text', () => {
    expect(() => valkey([1])).toThrow(/externalNames/);
    expect(() =>
      build(
        KeyValueDbms({id: 'service'}),
        FractalValkey({...EXPOSED, externalSourceRanges: [1]} as never),
      ),
    ).toThrow(/externalSourceRanges/);
  });

  it('refuses more names or ranges than the agent takes', () => {
    expect(() =>
      valkey(Array.from({length: 11}, (_, i) => `db${i}.example.com`)),
    ).toThrow(/externalNames/);
    expect(() =>
      build(
        KeyValueDbms({id: 'service'}),
        FractalValkey({
          ...EXPOSED,
          externalSourceRanges: Array.from(
            {length: 21},
            (_, i) => `198.51.100.${i}/32`,
          ),
        } as never),
      ),
    ).toThrow(/externalSourceRanges/);
  });
});

describe('the names of an exposed Kafka', () => {
  const kafka = (externalNames: string[]) =>
    build(
      Broker({id: 'service'}),
      FractalKafka({...EXPOSED, externalNames} as never),
    );

  it('needs a domain under its first name, the bootstrap name', () => {
    expect(() => kafka(['kafka'])).toThrow(/single label/);
  });

  it('leaves room for a broker number in the first label', () => {
    expect(() => kafka([`${'k'.repeat(52)}.example.com`])).not.toThrow();
    expect(() => kafka([`${'k'.repeat(53)}.example.com`])).toThrow(/52/);
  });

  it("refuses a name that is also a broker's", () => {
    expect(() => kafka(['kafka.example.com', 'kafka-3.example.com'])).toThrow(
      /broker/,
    );
    expect(() =>
      kafka([
        'kafka.example.com',
        'kafka-a.example.com',
        'kafka-3.example.net',
        'events',
      ]),
    ).not.toThrow();
  });
});

describe('what the agent does not publish', () => {
  it('has no external access on the Spark platform or the datalake', () => {
    // @ts-expect-error the contract declares no externalAccess
    FractalSparkPlatform({externalAccess: true});
    // @ts-expect-error the contract declares no externalAccess
    FractalDatalake({externalAccess: true});
    expect(Datalake({id: 'lake'}).state.component).toBe('BigData.Datalake');
    expect(DistributedDataProcessing({id: 'spark'}).state.component).toBe(
      'BigData.DistributedDataProcessing',
    );
  });
});

describe('brokers on FractalKafka', () => {
  it('reaches the agent as written', () => {
    expect(
      build(Broker({id: 'service'}), FractalKafka({brokers: 3})).parameters,
    ).toEqual({brokers: 3});
  });
});

describe('the neutral managed-service settings', () => {
  const kafka = (node: AnyNode) => () => build(node, FractalKafka({}));

  it('stay refused, naming the config keys that do the same', () => {
    expect(
      kafka(
        Broker({id: 'service'}).withMaintenanceWindow({
          start: '0 2 * * 0',
          durationHours: 2,
        }),
      ),
    ).toThrow(/maintenanceWindow and maintenanceWindowHours/);
    expect(
      kafka(
        Broker({id: 'service'}).withBackupPolicy({
          schedule: '0 1 * * *',
          retentionDays: 14,
        }),
      ),
    ).toThrow(/backupSchedule and backupRetentionDays/);
    expect(kafka(Broker({id: 'service'}).withHaLayout({replicas: 3}))).toThrow(
      /set the offer's replicas config key instead/,
    );
    expect(kafka(Broker({id: 'service'}).withVersionLine('4.3'))).toThrow(
      /versionChannel/,
    );
  });

  it('claim nothing for a service with no such key', () => {
    const search = (node: AnyNode) => () => build(node, FractalOpenSearch({}));
    expect(
      search(
        Search({id: 'service'}).withBackupPolicy({
          schedule: '0 1 * * *',
          retentionDays: 14,
        }),
      ),
    ).toThrow(/does not back the service up/);
    expect(search(Search({id: 'service'}).withHaLayout({replicas: 3}))).toThrow(
      /set the offer's replicas config key/,
    );
  });
});

describe('the check on its own, ranges together', () => {
  // 256 ranges of /8 cover IPv4: more than the contract takes, so only the
  // check itself can show that the union is still refused.
  it('refuses accepted ranges that add up to every address', () => {
    const parameters = {
      externalAccess: true,
      externalNames: ['data.example.com'],
      externalSourceRanges: Array.from({length: 256}, (_, i) => `${i}.0.0.0/8`),
    };
    const self = {
      id: 'service',
      dependencies: ['platform'],
      parameters,
    } as unknown as LiveSystemComponent;
    const platform = {
      id: 'platform',
      type: 'NetworkAndCompute.PaaS.Kubernetes',
    } as unknown as LiveSystemComponent;
    expect(() => refuseUnsafeExposure(self, [self, platform])).toThrow(
      'together admit every IPv4 address',
    );
  });
});

// The check on its own, without the contract check that runs before it.
describe('refuseUnsafeExposure by itself', () => {
  const component = (
    parameters: Record<string, unknown>,
  ): LiveSystemComponent =>
    ({id: 'service', dependencies: [], parameters}) as never;

  it.each([
    'true',
    'false',
    '',
    1,
    0,
    null,
    {},
    [true],
    Object(true) as unknown,
  ])('refuses externalAccess %o, neither true nor false', externalAccess => {
    const open = {externalAccess, externalSourceRanges: ['0.0.0.0/0']};
    expect(() => refuseUnsafeExposure(component(open), [])).toThrow(
      'externalAccess must be true or false',
    );
  });

  it('leaves externalAccess false and a service that sets nothing', () => {
    expect(() =>
      refuseUnsafeExposure(component({externalAccess: false}), []),
    ).not.toThrow();
    expect(() => refuseUnsafeExposure(component({}), [])).not.toThrow();
  });
});
