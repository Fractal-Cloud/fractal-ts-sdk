/**
 * fractal_cloud_offers.test.ts — executable spec for the FractalCloud offers
 * (aria-agent-fractalcloud v0.1.0): their wire shape, the cluster and parent
 * each needs, the link settings their agent reads, and the managed-service
 * settings they translate or refuse.
 */
import {describe, it, expect} from 'vitest';
import {createFractal, defineOffer} from './core';
import type {AnyNode, LiveSystemComponent, Offer} from './core';
import {ContainerPlatform} from './components/network_and_compute';
import {Workload} from './components/custom_workloads';
import {ObjectStorage, Search} from './components/storage';
import {
  ComputeCluster,
  DataProcessingJob,
  Datalake,
  DistributedDataProcessing,
  MlExperiment,
} from './components/big_data';
import {Broker, MessagingEntity} from './components/messaging';
import {KeyValueDbms} from './components/key_value_dbms';
import {DocumentDbms} from './components/document_dbms';
import {DataCatalog} from './components/data_catalog';
import {DataCatalogTable} from './components/data_catalog_table';
import {NetworkAndCompute_PaaS_Kubernetes_WIIT} from './offers/generated/network_and_compute';
import {K8sWorkload} from './offers/custom_workloads';
import {Eks} from './offers/network_and_compute';
import {
  FractalFerretDb,
  FractalObjectStorage,
  FractalObjectStorageBucket,
  FractalOpenSearch,
  FractalValkey,
} from './offers/fractal_cloud_storage';
import {
  FractalDatalake,
  FractalMlflow,
  FractalSparkCluster,
  FractalSparkJob,
  FractalSparkPlatform,
  FractalUnityCatalog,
  FractalUnityCatalogTable,
} from './offers/fractal_cloud_big_data';
import {
  FractalArtemis,
  FractalArtemisQueue,
  FractalArtemisTopic,
  FractalKafka,
  FractalKafkaTopic,
} from './offers/fractal_cloud_messaging';
import {referenceTo} from './reference';

const environment = {};
const boundedContextId = {id: 'managed-team'};
const version = {major: 1, minor: 0, patch: 0};

/** A KaaS offer of the generic Kubernetes type, as a provider's agent declares it. */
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

type Built = {
  nodes: Record<string, AnyNode>;
  select: Record<string, Offer>;
  links?: ReadonlyArray<[string, string, Record<string, unknown>]>;
};

/** A Live System of `nodes`, `select`ed, with `links` (from, to, settings). */
const build = ({nodes, select, links = []}: Built) =>
  createFractal({
    id: 'managed',
    version,
    boundedContextId,
    blueprint: bp => {
      const added: Record<string, AnyNode> = {};
      for (const [id, node] of Object.entries(nodes)) {
        added[id] = bp.add(node as never);
      }
      for (const [from, to, settings] of links) {
        bp.link(added[from] as never, added[to] as never, settings);
      }
      return added;
    },
  }).toLiveSystem({name: 'acme-managed', environment, select: select as never});

const component = (
  components: readonly LiveSystemComponent[],
  id: string,
): LiveSystemComponent => components.find(c => c.id === id)!;

const platform = () => ContainerPlatform({id: 'platform'});

/** `service` on a cluster, with a workload `app` on the same cluster linking to it. */
const linked = (
  service: AnyNode,
  offer: Offer,
  settings: Record<string, unknown>,
  extra: Partial<Built> = {},
) => {
  const cluster = platform();
  return build({
    nodes: {
      platform: cluster,
      service: (service as {dependsOn: (n: AnyNode) => AnyNode}).dependsOn(
        cluster,
      ),
      app: Workload({id: 'app'})
        .withImage('registry/app:1.0.0')
        .dependsOn(cluster),
      ...extra.nodes,
    },
    select: {
      platform: Kaas(KAAS_CONFIG),
      service: offer,
      app: K8sWorkload({}),
      ...extra.select,
    },
    links: [['app', 'service', settings], ...(extra.links ?? [])],
  });
};

describe('the FractalCloud offers on the wire', () => {
  it.each([
    [
      'FractalValkey',
      KeyValueDbms({id: 'service'}),
      FractalValkey({}),
      'Storage.PaaS.FractalValkey',
    ],
    [
      'FractalFerretDb',
      DocumentDbms({id: 'service'}),
      FractalFerretDb({}),
      'Storage.PaaS.FractalFerretDb',
    ],
    [
      'FractalOpenSearch',
      Search({id: 'service'}),
      FractalOpenSearch({}),
      'Storage.PaaS.FractalOpenSearch',
    ],
    [
      'FractalObjectStorage',
      ObjectStorage({id: 'service'}),
      FractalObjectStorage({}),
      'Storage.PaaS.FractalObjectStorage',
    ],
    [
      'FractalDatalake',
      Datalake({id: 'service'}),
      FractalDatalake({}),
      'BigData.PaaS.FractalDatalake',
    ],
    [
      'FractalUnityCatalog',
      DataCatalog({id: 'service'}),
      FractalUnityCatalog({}),
      'BigData.PaaS.FractalUnityCatalog',
    ],
    [
      'FractalSparkPlatform',
      DistributedDataProcessing({id: 'service'}),
      FractalSparkPlatform({}),
      'BigData.PaaS.FractalSparkPlatform',
    ],
    [
      'FractalMlflow',
      MlExperiment({id: 'service'}),
      FractalMlflow({}),
      'BigData.PaaS.FractalMlflow',
    ],
    [
      'FractalKafka',
      Broker({id: 'service'}),
      FractalKafka({}),
      'Messaging.PaaS.FractalKafka',
    ],
  ] as const)(
    '%s is a FractalCloud PaaS component on its cluster',
    (_name, node, offer, type) => {
      const ls = build({
        nodes: {
          platform: platform(),
          service: (node as {dependsOn: (n: AnyNode) => AnyNode}).dependsOn(
            platform(),
          ),
        },
        select: {platform: Kaas(KAAS_CONFIG), service: offer},
      });
      expect(component(ls.components, 'service')).toMatchObject({
        type,
        provider: 'FractalCloud',
        deliveryModel: 'PaaS',
        dependencies: ['platform'],
      });
    },
  );

  it('selects FractalOpenSearch on a Search at its default model', () => {
    const ls = linked(Search({id: 'service'}), FractalOpenSearch({}), {
      accessMode: 'read',
    });
    expect(component(ls.components, 'service').type).toBe(
      'Storage.PaaS.FractalOpenSearch',
    );
  });

  it('sends the config as the contract names it', () => {
    const ls = linked(
      KeyValueDbms({id: 'service'}),
      FractalValkey({clusterName: 'cache', volumeRetention: 'Retain'}),
      {accessMode: 'read'},
    );
    expect(component(ls.components, 'service').parameters).toEqual({
      clusterName: 'cache',
      volumeRetention: 'Retain',
    });
  });
});

describe('the cluster a FractalCloud service runs on', () => {
  it('refuses a service that reaches no Kubernetes cluster', () => {
    expect(() =>
      build({
        nodes: {service: KeyValueDbms({id: 'service'})},
        select: {service: FractalValkey({})},
      }),
    ).toThrow(
      "Live component 'service': it reaches no NetworkAndCompute.PaaS.Kubernetes cluster through its dependencies",
    );
  });

  it('refuses a cluster of another type: its agent finds none', () => {
    const cluster = platform();
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          service: KeyValueDbms({id: 'service'}).dependsOn(cluster),
        },
        select: {
          platform: Eks({region: 'eu-central-1'}),
          service: FractalValkey({}),
        },
      }),
    ).toThrow('it reaches no NetworkAndCompute.PaaS.Kubernetes cluster');
  });

  it('refuses a cluster of another Live System', () => {
    const cluster = platform();
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          service: KeyValueDbms({id: 'service'}).dependsOn(cluster),
        },
        select: {
          platform: referenceTo(Kaas, {
            liveSystemId: 'Personal/owner-1/platform-team/platform',
            componentId: 'platform',
          } as never),
          service: FractalValkey({}),
        },
      }),
    ).toThrow("it runs on 'platform', a cluster of another Live System");
  });

  it('finds the cluster through the parent of a sub-entity', () => {
    const cluster = platform();
    const kafka = Broker({id: 'kafka'}).dependsOn(cluster);
    const ls = build({
      nodes: {
        platform: cluster,
        kafka,
        orders: MessagingEntity({id: 'orders'}).dependsOn(kafka),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        kafka: FractalKafka({}),
        orders: FractalKafkaTopic({}),
      },
    });
    expect(component(ls.components, 'orders').dependencies).toEqual(['kafka']);
  });
});

describe('the parent of a FractalCloud sub-entity', () => {
  const twoBrokers = (child: AnyNode, offer: Offer) => {
    const cluster = platform();
    const a = Broker({id: 'a'}).dependsOn(cluster);
    const b = Broker({id: 'b'}).dependsOn(cluster);
    return build({
      nodes: {
        platform: cluster,
        a,
        b,
        child: (child as {dependsOn: (n: AnyNode) => AnyNode})
          .dependsOn(a)
          .dependsOn(b),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        a: FractalArtemis({}),
        b: FractalArtemis({}),
        child: offer,
      },
    });
  };

  it('refuses a queue on two brokers', () => {
    expect(() =>
      twoBrokers(MessagingEntity({id: 'child'}), FractalArtemisQueue({})),
    ).toThrow(
      "Live component 'child': a queue depends on exactly one Artemis broker (Messaging.PaaS.FractalArtemis), and it depends on 2",
    );
  });

  it('refuses a topic on no Kafka', () => {
    const cluster = platform();
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          child: MessagingEntity({id: 'child'}).dependsOn(cluster),
        },
        select: {platform: Kaas(KAAS_CONFIG), child: FractalKafkaTopic({})},
      }),
    ).toThrow('a topic depends on exactly one Kafka cluster');
  });

  it('accepts a bucket on a datalake', () => {
    const cluster = platform();
    const lake = Datalake({id: 'lake'}).dependsOn(cluster);
    const ls = build({
      nodes: {
        platform: cluster,
        lake,
        raw: ObjectStorage({id: 'raw'}).dependsOn(lake),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        lake: FractalDatalake({}),
        raw: FractalObjectStorageBucket({bucketName: 'raw-zone'}),
      },
    });
    expect(component(ls.components, 'raw')).toMatchObject({
      type: 'Storage.PaaS.FractalObjectStorageBucket',
      parameters: {bucketName: 'raw-zone'},
    });
  });

  it('chains a Spark job to its cluster spec and platform', () => {
    const cluster = platform();
    const spark = DistributedDataProcessing({id: 'spark'}).dependsOn(cluster);
    const executors = ComputeCluster({id: 'executors'}).dependsOn(spark);
    const ls = build({
      nodes: {
        platform: cluster,
        spark,
        executors,
        nightly: DataProcessingJob({id: 'nightly'})
          .withCronSchedule('0 3 * * *')
          .dependsOn(executors),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        spark: FractalSparkPlatform({}),
        executors: FractalSparkCluster({}),
        nightly: FractalSparkJob({artifactUri: 'oci://registry/etl:1'}),
      },
    });
    expect(component(ls.components, 'nightly').parameters).toEqual({
      schedule: '0 3 * * *',
      artifactUri: 'oci://registry/etl:1',
    });
  });

  it('refuses a table of a catalog in another Live System', () => {
    const cluster = platform();
    const catalog = DataCatalog({id: 'catalog'}).dependsOn(cluster);
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          catalog,
          orders: DataCatalogTable({id: 'orders', catalog}),
        },
        select: {
          platform: Kaas(KAAS_CONFIG),
          catalog: referenceTo(FractalUnityCatalog, {
            liveSystemId: 'Personal/owner-1/data-team/catalog',
            componentId: 'catalog',
          } as never),
          orders: FractalUnityCatalogTable({
            catalog: 'pilot',
            schema: 'sales',
            table: 'orders',
            columns: [{name: 'id', type: 'BIGINT'}],
            location: 's3://lake/orders',
          }),
        },
      }),
    ).toThrow(
      "it depends on 'catalog', a Unity Catalog server of another Live System",
    );
  });
});

const settingsOf = (
  ls: {components: readonly LiveSystemComponent[]},
  from = 'app',
) => component(ls.components, from).links[0].settings;

describe('the links the FractalCloud agent reads', () => {
  it('passes a Valkey link through', () => {
    const ls = linked(KeyValueDbms({id: 'service'}), FractalValkey({}), {
      accessMode: 'readWrite',
      keyPattern: 'session:*',
    });
    expect(settingsOf(ls)).toEqual({
      accessMode: 'readWrite',
      keyPattern: 'session:*',
    });
  });

  it.each([
    [{}, "accessMode 'undefined' is not one of read, write, readWrite"],
    [{accessMode: 'read-write'}, "accessMode 'read-write' is not one of"],
    [{accessMode: 'read', keyPattern: ' '}, 'keyPattern is blank'],
  ])('refuses the Valkey link %j', (settings, why) => {
    expect(() =>
      linked(KeyValueDbms({id: 'service'}), FractalValkey({}), settings),
    ).toThrow(
      new RegExp(
        `Live component 'service': the link from 'app' is refused: ${why.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`,
      ),
    );
  });

  it('grants FerretDB readWrite only', () => {
    expect(
      settingsOf(
        linked(DocumentDbms({id: 'service'}), FractalFerretDb({}), {
          accessMode: 'readWrite',
        }),
      ),
    ).toEqual({accessMode: 'readWrite'});
    expect(() =>
      linked(DocumentDbms({id: 'service'}), FractalFerretDb({}), {
        accessMode: 'read',
      }),
    ).toThrow("accessMode 'read' is not one of readWrite");
  });

  it('translates an older search link to the agent spelling', () => {
    const ls = linked(Search({id: 'service'}), FractalOpenSearch({}), {
      access: 'read-write',
      indexPrefix: 'orders-',
    });
    expect(settingsOf(ls)).toEqual({
      accessMode: 'readWrite',
      indexPattern: 'orders-*',
    });
  });

  it('passes a catalog search link through', () => {
    const ls = linked(Search({id: 'service'}), FractalOpenSearch({}), {
      accessMode: 'read',
      indexPattern: 'orders-*',
    });
    expect(settingsOf(ls)).toEqual({
      accessMode: 'read',
      indexPattern: 'orders-*',
    });
  });

  it('refuses a search link with no access', () => {
    expect(() =>
      linked(Search({id: 'service'}), FractalOpenSearch({}), {}),
    ).toThrow("the link from 'app' is refused: it sets no access");
  });

  it('refuses two consumers whose index patterns overlap', () => {
    const cluster = platform();
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          service: Search({id: 'service'}).dependsOn(cluster),
          app: Workload({id: 'app'})
            .withImage('registry/app:1.0.0')
            .dependsOn(cluster),
          audit: Workload({id: 'audit'})
            .withImage('registry/audit:1.0.0')
            .dependsOn(cluster),
        },
        select: {
          platform: Kaas(KAAS_CONFIG),
          service: FractalOpenSearch({}),
          app: K8sWorkload({}),
          audit: K8sWorkload({}),
        },
        links: [
          ['app', 'service', {accessMode: 'read', indexPattern: 'app-*'}],
          [
            'audit',
            'service',
            {accessMode: 'read', indexPattern: 'app-audit-*'},
          ],
        ],
      }),
    ).toThrow(
      "the index patterns of 'app' ('app-*') and 'audit' ('app-audit-*') overlap",
    );
  });

  it('keeps the default index patterns of two consumers apart', () => {
    const cluster = platform();
    const ls = build({
      nodes: {
        platform: cluster,
        service: Search({id: 'service'}).dependsOn(cluster),
        app: Workload({id: 'app'})
          .withImage('registry/app:1.0.0')
          .dependsOn(cluster),
        audit: Workload({id: 'audit'})
          .withImage('registry/audit:1.0.0')
          .dependsOn(cluster),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        service: FractalOpenSearch({}),
        app: K8sWorkload({}),
        audit: K8sWorkload({}),
      },
      links: [
        ['app', 'service', {accessMode: 'read'}],
        ['audit', 'service', {accessMode: 'read'}],
      ],
    });
    expect(settingsOf(ls, 'audit')).toEqual({accessMode: 'read'});
  });

  it('refuses a Unity Catalog link without a resource', () => {
    expect(() =>
      linked(DataCatalog({id: 'service'}), FractalUnityCatalog({}), {
        accessMode: 'read',
      }),
    ).toThrow('it names no resource');
    expect(
      settingsOf(
        linked(DataCatalog({id: 'service'}), FractalUnityCatalog({}), {
          accessMode: 'read',
          resource: 'pilot.sales',
        }),
      ),
    ).toEqual({accessMode: 'read', resource: 'pilot.sales'});
  });

  it('refuses a link to an Artemis broker', () => {
    expect(() =>
      linked(Broker({id: 'service'}), FractalArtemis({}), {
        access: 'publish',
      }),
    ).toThrow(
      "the link from 'app' is refused: a link to the broker grants nothing; link to one of its queues or topics",
    );
  });

  it('reads an Artemis destination link', () => {
    const cluster = platform();
    const broker = Broker({id: 'broker'}).dependsOn(cluster);
    const make = (settings: Record<string, unknown>) =>
      build({
        nodes: {
          platform: cluster,
          broker,
          events: MessagingEntity({id: 'events'}).dependsOn(broker),
          app: Workload({id: 'app'})
            .withImage('registry/app:1.0.0')
            .dependsOn(cluster),
        },
        select: {
          platform: Kaas(KAAS_CONFIG),
          broker: FractalArtemis({}),
          events: FractalArtemisTopic({address: 'events.orders'}),
          app: K8sWorkload({}),
        },
        links: [['app', 'events', settings]],
      });
    expect(settingsOf(make({access: 'subscribe'}))).toEqual({
      access: 'subscribe',
    });
    expect(() => make({access: 'read'})).toThrow(
      "access 'read' is not one of publish, subscribe, publish-subscribe",
    );
  });

  /** A tenant with bucket `orders`, and a Spark job `nightly` on the cluster. */
  const bucketNodes = () => {
    const cluster = platform();
    const tenant = ObjectStorage({id: 'tenant'}).dependsOn(cluster);
    const spark = DistributedDataProcessing({id: 'spark'}).dependsOn(cluster);
    const executors = ComputeCluster({id: 'executors'}).dependsOn(spark);
    return {
      nodes: {
        platform: cluster,
        tenant,
        orders: ObjectStorage({id: 'orders'}).dependsOn(tenant),
        spark,
        executors,
        nightly: DataProcessingJob({id: 'nightly'}).dependsOn(executors),
        app: Workload({id: 'app'})
          .withImage('registry/app:1.0.0')
          .dependsOn(cluster),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        tenant: FractalObjectStorage({}),
        orders: FractalObjectStorageBucket({}),
        spark: FractalSparkPlatform({}),
        executors: FractalSparkCluster({}),
        nightly: FractalSparkJob({artifactUri: 'oci://registry/etl:1'}),
        app: K8sWorkload({}),
      },
    };
  };

  it('refuses a bucket link from anything but a managed Spark job', () => {
    expect(() =>
      build({...bucketNodes(), links: [['app', 'orders', {access: 'read'}]]}),
    ).toThrow(
      "Live component 'orders': the link from 'app' is refused: its agent gives bucket credentials only to its managed Spark jobs (BigData.PaaS.FractalSparkJob), and 'app' is a CustomWorkloads.CaaS.KubernetesWorkload",
    );
  });

  it("translates a Spark job's bucket link to the access its engine reads", () => {
    const make = (settings: Record<string, unknown>) =>
      build({...bucketNodes(), links: [['nightly', 'orders', settings]]});
    expect(settingsOf(make({accessMode: 'readWrite'}), 'nightly')).toEqual({
      access: 'read-write',
    });
    expect(settingsOf(make({access: 'read'}), 'nightly')).toEqual({
      access: 'read',
    });
    expect(() => make({access: 'readWrite'})).toThrow(
      "access 'readWrite' is not one of read, write, read-write",
    );
    expect(() => make({access: 'read', accessMode: 'read'})).toThrow(
      'it sets both access and accessMode',
    );
  });

  it('keeps a Kafka link as written', () => {
    const ls = linked(Broker({id: 'service'}), FractalKafka({}), {
      access: 'publish',
    });
    expect(settingsOf(ls)).toEqual({access: 'publish'});
  });
});

describe('the managed-service settings on FractalCloud offers', () => {
  it.each([
    [
      'FractalObjectStorage',
      ObjectStorage({id: 'service'}),
      FractalObjectStorage({}),
    ],
    ['FractalDatalake', Datalake({id: 'service'}), FractalDatalake({})],
  ] as const)(
    '%s sends the layout as its server count',
    (_name, node, offer) => {
      const cluster = platform();
      const ls = build({
        nodes: {
          platform: cluster,
          service: (
            node as {
              withHaLayout: (v: unknown) => {
                dependsOn: (n: AnyNode) => AnyNode;
              };
            }
          )
            .withHaLayout({replicas: 8})
            .dependsOn(cluster),
        },
        select: {platform: Kaas(KAAS_CONFIG), service: offer},
      });
      expect(component(ls.components, 'service').parameters).toEqual({
        servers: 8,
      });
    },
  );

  it('refuses spreading object storage servers over zones', () => {
    const cluster = platform();
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          service: ObjectStorage({id: 'service'})
            .withHaLayout({replicas: 4, spreadZones: true})
            .dependsOn(cluster),
        },
        select: {
          platform: Kaas(KAAS_CONFIG),
          service: FractalObjectStorage({}),
        },
      }),
    ).toThrow('the agent does not promise to spread the replicas over zones');
  });

  it.each([
    ['withHaLayout', {replicas: 3}, 'a fixed high-availability layout'],
    [
      'withBackupPolicy',
      {schedule: '0 1 * * *', retentionDays: 14},
      'a fixed backup schedule',
    ],
    [
      'withMaintenanceWindow',
      {start: '0 2 * * 0', durationHours: 2},
      'a fixed maintenance window',
    ],
    ['withVersionLine', '9.1', "the engine's default version line"],
  ] as const)('FractalValkey refuses %s: %s', (setter, value, why) => {
    const cluster = platform();
    const node = KeyValueDbms({id: 'service'}) as unknown as Record<
      string,
      (v: unknown) => {dependsOn: (n: AnyNode) => AnyNode}
    >;
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          service: node[setter](value).dependsOn(cluster),
        },
        select: {platform: Kaas(KAAS_CONFIG), service: FractalValkey({})},
      }),
    ).toThrow(why);
  });

  it('refuses the neutral storage class on a tenant', () => {
    const cluster = platform();
    expect(() =>
      build({
        nodes: {
          platform: cluster,
          service: ObjectStorage({id: 'service'})
            .withStorageClass('standard')
            .dependsOn(cluster),
        },
        select: {
          platform: Kaas(KAAS_CONFIG),
          service: FractalObjectStorage({storageClass: 'fast-ssd'}),
        },
      }),
    ).toThrow(
      "an object-storage tier is not the Kubernetes StorageClass of the tenant's volumes",
    );
  });

  it('translates a topic partition count', () => {
    const cluster = platform();
    const kafka = Broker({id: 'kafka'}).dependsOn(cluster);
    const ls = build({
      nodes: {
        platform: cluster,
        kafka,
        orders: MessagingEntity({id: 'orders'})
          .withPartitionCount(6)
          .dependsOn(kafka),
      },
      select: {
        platform: Kaas(KAAS_CONFIG),
        kafka: FractalKafka({}),
        orders: FractalKafkaTopic({replicas: 3}),
      },
    });
    expect(component(ls.components, 'orders').parameters).toEqual({
      partitions: 6,
      replicas: 3,
    });
  });
});

describe('the Unity Catalog storage settings', () => {
  it('refuses part of them', () => {
    expect(() =>
      linked(
        DataCatalog({id: 'service'}),
        FractalUnityCatalog({storageEndpoint: 'https://minio.local'}),
        {accessMode: 'read', resource: 'pilot'},
      ),
    ).toThrow(
      'storageBuckets, storageEndpoint, storageCredentialsSecret go together, and only storageEndpoint is set',
    );
  });

  it('accepts all of them', () => {
    const ls = linked(
      DataCatalog({id: 'service'}),
      FractalUnityCatalog({
        storageEndpoint: 'https://minio.local',
        storageBuckets: ['lake'],
        storageCredentialsSecret: 'uc-minio',
      }),
      {accessMode: 'read', resource: 'pilot'},
    );
    expect(component(ls.components, 'service').parameters).toMatchObject({
      storageEndpoint: 'https://minio.local',
    });
  });
});
