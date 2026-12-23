/**
 * offers/fractal_cloud_storage.ts — the managed Storage services of the
 * FractalCloud provider (aria-agent-fractalcloud v0.2.1): Valkey, FerretDB,
 * OpenSearch and MinIO object storage.
 *
 * Each runs on a `NetworkAndCompute.PaaS.Kubernetes` cluster of its own Live
 * System when it depends on one, and otherwise on its family's designated
 * cluster, placed by the platform (aria-agent-fractalcloud v0.2.x,
 * `FRACTALCLOUD_SERVICE_CLUSTERS`) in a namespace of its own, invisible to the
 * customer (see `refuseUnusableCluster`). All five families are designated:
 * standalone is accepted. The managed profile below is the part of the agent's
 * profile its engine implements (aria-agent-fractalcloud v0.2.1, README
 * "Managed profile"):
 *
 * - Valkey, FerretDB and MinIO object storage: backed up to the Live System's
 *   backup location once it has one, upgraded in a maintenance window;
 * - OpenSearch: highly available over zones (three nodes), but **not backed
 *   up** and not upgraded in a maintenance window.
 *
 * The SDK translates none of the managed-service settings, except object
 * storage's server count: they are refused, naming the config keys that do the
 * same where the agent publishes some (see `managedProfile`).
 *
 * Links are granted only when the agent runs with access control on
 * (`FRACTALCLOUD_ACCESS_ENABLED`, off by default); until then each service
 * keeps its engine's own access.
 *
 * Valkey, FerretDB and OpenSearch can be published outside their cluster with
 * `externalAccess` (see `refuseUnsafeExposure`).
 */
import {defineOffer} from '../core';
import type {LiveSystemComponent} from '../core';
import type {ContractConfig} from './contract/contract_config';
import {
  Storage_PaaS_FractalFerretDb,
  Storage_PaaS_FractalObjectStorage,
  Storage_PaaS_FractalObjectStorageBucket,
  Storage_PaaS_FractalOpenSearch,
  Storage_PaaS_FractalValkey,
} from './generated/storage';
import {unsupported, unsupportedUnless} from './neutral_rules';
import {haLayoutToReplicas} from './managed_service_rules';
import {
  managedProfile,
  refuseUnlessPlacedWithParent,
  refuseUnusableCluster,
} from './fractal_cloud_rules';
import {refuseUnsafeExposure} from './fractal_cloud_exposure';
import {
  bucketLink,
  ferretDbLink,
  indexPatternOf,
  indexPatternsOverlap,
  openSearchLink,
  valkeyLink,
} from './fractal_cloud_links';
import {BigData_PaaS_FractalDatalake} from './generated/big_data';

// ── Storage.KeyValueDbms ─────────────────────────────────────────────────────
/**
 * Managed Valkey: a primary and two replicas failed over by three Sentinels.
 * Consumers link with `KeyValueDbmsLink` (`accessMode` on the keys of
 * `keyPattern`, every key by default); with access control on, the agent
 * makes each consumer's workload identity a Valkey user limited to them.
 *
 * `externalAccess` publishes the endpoint. There is no supported way yet to
 * issue a credential to a client outside the Live System (README,
 * "Credentials").
 */
export const FractalValkey = defineOffer<
  'Storage.KeyValueDbms',
  ContractConfig<typeof Storage_PaaS_FractalValkey>
>({
  satisfies: 'Storage.KeyValueDbms',
  contract: Storage_PaaS_FractalValkey,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: managedProfile(Storage_PaaS_FractalValkey, {
    ha: true,
    backups: true,
    maintenance: true,
  }),
  incomingLinks: (settings, {from, target}) =>
    valkeyLink(settings, from, target),
  validate: (self, all) => {
    refuseUnusableCluster(self, all);
    refuseUnsafeExposure(self, all);
  },
});

// ── Storage.DocumentDbms ─────────────────────────────────────────────────────
/**
 * Managed FerretDB (MongoDB wire protocol) on three PostgreSQL instances with
 * streaming replication and automated failover. Consumers link with
 * `DocumentDbmsLink`: FerretDB authorizes nothing narrower than every
 * database, so only `accessMode: 'readWrite'` is granted, and any other is
 * refused.
 *
 * `externalAccess` publishes the endpoint. There is no supported way yet to
 * issue a credential to a client outside the Live System (README,
 * "Credentials").
 */
export const FractalFerretDb = defineOffer<
  'Storage.DocumentDbms',
  ContractConfig<typeof Storage_PaaS_FractalFerretDb>
>({
  satisfies: 'Storage.DocumentDbms',
  contract: Storage_PaaS_FractalFerretDb,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: managedProfile(Storage_PaaS_FractalFerretDb, {
    ha: true,
    backups: true,
    maintenance: true,
  }),
  incomingLinks: (settings, {from, target}) =>
    ferretDbLink(settings, from, target),
  validate: (self, all) => {
    refuseUnusableCluster(self, all);
    refuseUnsafeExposure(self, all);
  },
});

// ── Storage.Search ───────────────────────────────────────────────────────────
/**
 * Refuse two consumers whose index patterns overlap: the agent grants neither.
 * Every consumer here is of this Live System: a reference to a component of
 * another one may not link (`referenceTo` refuses it).
 */
const refuseOverlappingIndexPatterns = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const grants = all.flatMap(consumer =>
    consumer.links
      .filter(link => link.componentId === self.id)
      .map(link => ({
        id: consumer.id,
        pattern: indexPatternOf(consumer.id, link.settings),
      })),
  );
  for (const [i, a] of grants.entries()) {
    for (const b of grants.slice(i + 1)) {
      if (a.id !== b.id && indexPatternsOverlap(a.pattern, b.pattern)) {
        throw new Error(
          `Live component '${self.id}': the index patterns of '${a.id}' ('${a.pattern}') ` +
            `and '${b.id}' ('${b.pattern}') overlap, and its agent grants neither: set them apart.`,
        );
      }
    }
  }
};

/**
 * Managed OpenSearch: three nodes, each cluster-manager eligible, over zones.
 * Three is the smallest count that keeps a cluster-manager quorum after losing
 * a node; the agent publishes no parameter to change it. Consumers link with
 * `CatalogSearchLink` (`accessMode` on the indices of
 * `indexPattern`, by default `<consumerId>-*`), or the older `SearchLink`,
 * whose `access` and `indexPrefix` are translated. Two consumers whose
 * patterns may match one index are refused: the agent grants neither.
 *
 * `externalAccess` publishes the endpoint. There is no supported way yet to
 * issue a credential to a client outside the Live System (README,
 * "Credentials").
 *
 * The catalog lists `Storage.Search` as a CaaS component only, while this
 * offer is PaaS: it is selected on a `Search` at its default model (see
 * `DELIVERY_MODEL_EXEMPT_OFFERS`).
 */
export const FractalOpenSearch = defineOffer<
  'Storage.Search',
  ContractConfig<typeof Storage_PaaS_FractalOpenSearch>
>({
  satisfies: 'Storage.Search',
  contract: Storage_PaaS_FractalOpenSearch,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: managedProfile(Storage_PaaS_FractalOpenSearch, {
    ha: true,
    backups: false,
    maintenance: false,
  }),
  incomingLinks: (settings, {from, target}) =>
    openSearchLink(settings, from, target),
  validate: (self, all) => {
    refuseUnusableCluster(self, all);
    refuseUnsafeExposure(self, all);
    refuseOverlappingIndexPatterns(self, all);
  },
});

// ── Storage.ObjectStorage ────────────────────────────────────────────────────
/** The ObjectStorage settings MinIO tenants share, whatever their profile. */
const MINIO_TENANT_RULES = {
  encryption: unsupported('the agent publishes no encryption setting'),
  publicAccess: unsupportedUnless(
    v => v === false,
    'the agent exposes no tenant outside its cluster',
  ),
  retentionDays: unsupported('the agent sets no retention'),
  versioningEnabled: unsupported('the agent sets no bucket versioning'),
  tags: unsupported('the agent applies no tags to it'),
};

/**
 * Managed MinIO object storage: a tenant of `servers` servers (4 by default),
 * erasure-coded over its volumes. `withHaLayout` sets the server count; the
 * agent does not promise to place the servers over zones, so
 * `spreadZones: true` is refused. Buckets are `FractalObjectStorageBucket`
 * components depending on the tenant.
 *
 * The neutral `withStorageClass` names an object-storage tier, not the
 * Kubernetes StorageClass of the tenant's volumes, which is this offer's own
 * `storageClass`; it is refused.
 */
export const FractalObjectStorage = defineOffer<
  'Storage.ObjectStorage',
  ContractConfig<typeof Storage_PaaS_FractalObjectStorage>
>({
  satisfies: 'Storage.ObjectStorage',
  contract: Storage_PaaS_FractalObjectStorage,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    ...managedProfile(Storage_PaaS_FractalObjectStorage, {
      ha: false,
      backups: true,
      maintenance: true,
    }),
    haLayout: haLayoutToReplicas(
      Storage_PaaS_FractalObjectStorage,
      'servers',
      false,
    ),
    ...MINIO_TENANT_RULES,
    storageClass: unsupported(
      "an object-storage tier is not the Kubernetes StorageClass of the tenant's volumes: set FractalObjectStorage's own storageClass",
    ),
  },
  validate: refuseUnusableCluster,
});

/**
 * A bucket in a `FractalObjectStorage` tenant or a `FractalDatalake`, which
 * it depends on.
 *
 * aria-agent-fractalcloud v0.2.1 gives bucket credentials only to the managed
 * Spark jobs (`FractalSparkJob`) of the bucket's own Live System. A link from
 * any other component is refused. A Spark job links
 * with `ObjectStorageLink` (`access: 'read' | 'write' | 'read-write'`, or
 * `accessMode` in the catalog's vocabulary, which is translated).
 */
export const FractalObjectStorageBucket = defineOffer<
  'Storage.ObjectStorage',
  ContractConfig<typeof Storage_PaaS_FractalObjectStorageBucket>
>({
  satisfies: 'Storage.ObjectStorage',
  contract: Storage_PaaS_FractalObjectStorageBucket,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    haLayout: unsupported("a bucket has no layout of its own: its tenant's"),
    backupPolicy: unsupported(
      "a bucket has no backup policy of its own: its tenant's",
    ),
    maintenanceWindow: unsupported(
      "a bucket has no maintenance window of its own: its tenant's",
    ),
    versionLine: unsupported(
      "a bucket has no version line of its own: its tenant's",
    ),
    ...MINIO_TENANT_RULES,
    storageClass: unsupported("a bucket is stored on its tenant's volumes"),
  },
  incomingLinks: (settings, {from, target}) =>
    bucketLink(settings, from, target),
  validate: refuseUnlessPlacedWithParent('bucket', 'MinIO tenant or datalake', [
    Storage_PaaS_FractalObjectStorage.offerType,
    BigData_PaaS_FractalDatalake.offerType,
  ]),
});
