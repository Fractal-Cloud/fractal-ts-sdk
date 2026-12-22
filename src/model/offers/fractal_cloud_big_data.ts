/**
 * offers/fractal_cloud_big_data.ts — the managed BigData services of the
 * FractalCloud provider (aria-agent-fractalcloud v0.1.0): a MinIO datalake,
 * Unity Catalog and its tables, Spark and MLflow.
 *
 * The datalake runs on a `NetworkAndCompute.PaaS.Kubernetes` cluster of its own
 * Live System when it depends on one, and otherwise on its family's designated
 * cluster, placed by the platform (aria-agent-fractalcloud v0.2.x,
 * `FRACTALCLOUD_SERVICE_CLUSTERS`), invisible to the customer (see
 * `refuseUnusableCluster`; the minio family is designated). Unity Catalog,
 * Spark and Mlflow are never placed on a designated cluster: each runs only on
 * a cluster of its own Live System, reached through its dependencies (see
 * `refuseWithoutOwnCluster`).
 *
 * Links are granted only when the agent runs with access control on
 * (`FRACTALCLOUD_ACCESS_ENABLED`, off by default in v0.1.0); until then each
 * service keeps its engine's own access.
 *
 * **aria-agent-fractalcloud v0.1.0 refuses every Spark component**
 * (`FractalSparkPlatform`, `FractalSparkCluster`, `FractalSparkJob`,
 * `FractalMlflow`): its Spark operator is not yet safe on a cluster several
 * customers share, so it installs nothing and reports why. The offers are here
 * so a Live System can declare them now; they deploy once the agent serves
 * them, with no SDK change.
 */
import {defineOffer} from '../core';
import type {ContractConfig} from './contract/contract_config';
import {
  BigData_PaaS_FractalDatalake,
  BigData_PaaS_FractalMlflow,
  BigData_PaaS_FractalSparkCluster,
  BigData_PaaS_FractalSparkJob,
  BigData_PaaS_FractalSparkPlatform,
  BigData_PaaS_FractalUnityCatalog,
  BigData_PaaS_FractalUnityCatalogTable,
} from './generated/big_data';
import {
  Storage_PaaS_FractalObjectStorage,
  Storage_PaaS_FractalObjectStorageBucket,
} from './generated/storage';
import {toContractKey, unsupported} from './neutral_rules';
import {haLayoutToReplicas} from './managed_service_rules';
import {
  managedProfile,
  refuseStandaloneStore,
  refuseUnlessOneParent,
  refuseWithoutOwnCluster,
  refuseUnusableCluster,
} from './fractal_cloud_rules';
import {unityCatalogLink, unityCatalogTableLink} from './fractal_cloud_links';

// ── BigData.Datalake ─────────────────────────────────────────────────────────
/**
 * A managed MinIO tenant as a datalake: `servers` servers (4 by default),
 * erasure-coded over their volumes. `withHaLayout` sets the server count; the
 * agent does not promise to place them over zones, so `spreadZones: true` is
 * refused. Its buckets are `FractalObjectStorageBucket` components depending
 * on it. aria-agent-fractalcloud v0.1.0 does **not back it up** and does not
 * upgrade it in a maintenance window.
 */
export const FractalDatalake = defineOffer<
  'BigData.Datalake',
  ContractConfig<typeof BigData_PaaS_FractalDatalake>
>({
  satisfies: 'BigData.Datalake',
  contract: BigData_PaaS_FractalDatalake,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    ...managedProfile({ha: false, backups: false, maintenance: false}),
    haLayout: haLayoutToReplicas(
      BigData_PaaS_FractalDatalake,
      'servers',
      false,
    ),
    retentionDays: unsupported('the agent sets no retention'),
    versioningEnabled: unsupported('the agent sets no bucket versioning'),
  },
  validate: refuseUnusableCluster,
});

// ── BigData.DataCatalog ──────────────────────────────────────────────────────
const UNITY_CATALOG_STORAGE = [
  'storageBuckets',
  'storageEndpoint',
  'storageCredentialsSecret',
] as const;

/**
 * Managed Unity Catalog: two servers over two database instances. Consumers
 * link with `DataCatalogLink` (`accessMode` on `resource`, a catalog,
 * `catalog.schema` or `catalog.schema.table`), or to one of its tables with
 * `DataCatalogTableLink`; a link without `resource` is refused, since the
 * agent grants nothing for it.
 *
 * `storageBuckets`, `storageEndpoint` and `storageCredentialsSecret` (the
 * MinIO the cataloged tables are stored in) are set together, or none.
 */
export const FractalUnityCatalog = defineOffer<
  'BigData.DataCatalog',
  ContractConfig<typeof BigData_PaaS_FractalUnityCatalog>
>({
  satisfies: 'BigData.DataCatalog',
  contract: BigData_PaaS_FractalUnityCatalog,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: managedProfile({ha: true, backups: true, maintenance: true}),
  incomingLinks: (settings, {from, target}) =>
    unityCatalogLink(settings, from, target),
  validate: (self, all, config) => {
    const set = UNITY_CATALOG_STORAGE.filter(
      key => (config as Record<string, unknown>)[key] !== undefined,
    );
    if (set.length > 0 && set.length < UNITY_CATALOG_STORAGE.length) {
      throw new Error(
        `Live component '${self.id}': ${UNITY_CATALOG_STORAGE.join(', ')} go together, ` +
          `and only ${set.join(', ')} is set: set all three, or none.`,
      );
    }
    refuseWithoutOwnCluster(self, all);
  },
});

/**
 * A table of a `FractalUnityCatalog`, which it depends on (a
 * `DataCatalogTable` made with `catalog`). Consumers link with
 * `DataCatalogTableLink`.
 */
export const FractalUnityCatalogTable = defineOffer<
  'BigData.DataCatalogTable',
  ContractConfig<typeof BigData_PaaS_FractalUnityCatalogTable>
>({
  satisfies: 'BigData.DataCatalogTable',
  contract: BigData_PaaS_FractalUnityCatalogTable,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  incomingLinks: (settings, {from, target}) =>
    unityCatalogTableLink(settings, from, target),
  validate: (self, all) => {
    refuseUnlessOneParent('table', 'Unity Catalog server', [
      BigData_PaaS_FractalUnityCatalog.offerType,
    ])(self, all);
    refuseWithoutOwnCluster(self, all);
  },
});

// ── Spark (refused by aria-agent-fractalcloud v0.1.0) ─────────────────────────
/**
 * The managed Spark platform (the Spark operator). Refused by
 * aria-agent-fractalcloud v0.1.0; see this file's header.
 */
export const FractalSparkPlatform = defineOffer<
  'BigData.DistributedDataProcessing',
  ContractConfig<typeof BigData_PaaS_FractalSparkPlatform>
>({
  satisfies: 'BigData.DistributedDataProcessing',
  contract: BigData_PaaS_FractalSparkPlatform,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    ...managedProfile({ha: false, backups: false, maintenance: false}),
    workspaceName: unsupported('the platform has no workspace to name'),
  },
  validate: refuseWithoutOwnCluster,
});

const SIZED_BY_DRIVER_AND_EXECUTORS =
  'a Spark cluster is sized by its driver and executors';

/**
 * The driver and executors a Spark job runs with, on a `FractalSparkPlatform`
 * it depends on. Refused by aria-agent-fractalcloud v0.1.0; see this file's
 * header.
 */
export const FractalSparkCluster = defineOffer<
  'BigData.ComputeCluster',
  ContractConfig<typeof BigData_PaaS_FractalSparkCluster>
>({
  satisfies: 'BigData.ComputeCluster',
  contract: BigData_PaaS_FractalSparkCluster,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    sparkVersion: unsupported("the Spark version is the image's"),
    autoTerminationMinutes: unsupported(
      'a Spark cluster spec does not idle; its executors live with each job',
    ),
    clusterName: unsupported('the cluster spec is named after the component'),
    dataSecurityMode: unsupported(
      'the Spark operator has no data security mode',
    ),
    maxWorkers: unsupported(SIZED_BY_DRIVER_AND_EXECUTORS),
    minWorkers: unsupported(SIZED_BY_DRIVER_AND_EXECUTORS),
  },
  validate: (self, all) => {
    refuseUnlessOneParent('Spark cluster', 'Spark platform', [
      BigData_PaaS_FractalSparkPlatform.offerType,
    ])(self, all);
    refuseWithoutOwnCluster(self, all);
  },
});

/**
 * A Spark job on a `FractalSparkCluster` it depends on: a jar (`jarUri` and
 * `mainClass`). The contract also takes a Python wheel (`artifactUri`), but
 * the agent's Spark job engine gets no registry credential to build its image,
 * so a wheel-wrapped job is refused: use a jar. Refused by
 * aria-agent-fractalcloud v0.1.0 in any form; see this file's header.
 */
export const FractalSparkJob = defineOffer<
  'BigData.DataProcessingJob',
  ContractConfig<typeof BigData_PaaS_FractalSparkJob>
>({
  satisfies: 'BigData.DataProcessingJob',
  contract: BigData_PaaS_FractalSparkJob,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    cronSchedule: toContractKey(BigData_PaaS_FractalSparkJob, 'schedule'),
    maxRetries: unsupported('the agent sets no retry count'),
    jobName: unsupported('the job is named after the component'),
    taskType: unsupported('the job runs jarUri with mainClass'),
  },
  validate: (self, all) => {
    refuseUnlessOneParent('Spark job', 'Spark cluster', [
      BigData_PaaS_FractalSparkCluster.offerType,
    ])(self, all);
    refuseWithoutOwnCluster(self, all);
  },
});

// ── BigData.MlExperiment ─────────────────────────────────────────────────────
/**
 * A managed MLflow tracking server. Refused by aria-agent-fractalcloud
 * v0.1.0; see this file's header.
 */
export const FractalMlflow = defineOffer<
  'BigData.MlExperiment',
  ContractConfig<typeof BigData_PaaS_FractalMlflow>
>({
  satisfies: 'BigData.MlExperiment',
  contract: BigData_PaaS_FractalMlflow,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    experimentName: unsupported('the agent creates no named experiment'),
  },
  validate: (self, all) => {
    refuseWithoutOwnCluster(self, all);
    // The agent takes the artifact store from a direct dependency.
    refuseStandaloneStore([
      Storage_PaaS_FractalObjectStorage.offerType,
      Storage_PaaS_FractalObjectStorageBucket.offerType,
      BigData_PaaS_FractalDatalake.offerType,
    ])(self, all);
  },
});
