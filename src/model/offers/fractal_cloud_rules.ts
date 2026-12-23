/**
 * offers/fractal_cloud_rules.ts — what every FractalCloud offer shares: the
 * managed-service settings its agent does not publish, and the structure its
 * agent requires of a Live System.
 *
 * aria-agent-fractalcloud runs each managed service on a Kubernetes cluster,
 * reached in one of two ways (aria-agent-fractalcloud v0.2.x, README
 * "Designated service clusters"):
 *
 * - Own cluster: the component depends on a cluster of its own Live System,
 *   found by walking its dependencies to a component of type
 *   `NetworkAndCompute.PaaS.Kubernetes`, matched exactly, whose admin
 *   kubeconfig it publishes as `kubeconfigSecretRef`. Only the Aruba and WIIT
 *   KaaS agents declare that type and publish that output (the `ArubaKaas` and
 *   `FractalKaaS` offers).
 * - Designated cluster: a component of a designated family (`kafka`, `valkey`,
 *   `ferretdb`, `opensearch`, `artemis`, `minio`) that depends on no
 *   Kubernetes cluster runs on its family's designated cluster, configured
 *   operator-side (`FRACTALCLOUD_SERVICE_CLUSTERS`), in a namespace of its
 *   own — a placement the customer never sees. Spark, Unity Catalog and
 *   Mlflow are never designated: they run only on a cluster of their own Live
 *   System.
 *
 * A cluster of another Live System is always refused. A designated family that
 * reaches no such cluster of its own also refuses any other `ContainerPlatform`
 * it is wired to (`Eks`, `Aks`, `Gke`, `EcsCluster`,
 * `AzureContainerAppsEnvironment`, or a caller's own), of this Live System or
 * referenced: the agent finds none of them, so the SDK refuses that wiring
 * rather than let the platform silently place the service on its designated
 * cluster instead of the platform the customer wired. Beside a cluster the
 * agent does find, such a dependency is ignored, as the agent ignores it.
 *
 * Cross-cluster credentials are not available yet, so no consumer can use a
 * service on a designated cluster: a link to one is refused. A topic, queue or
 * bucket runs on its parent's cluster, so one the agent would place on another
 * cluster is refused.
 */
import type {LiveSystemComponent} from '../core';
import type {NeutralRule} from '../neutral_rule';
import {isSecretRef} from '../secret';
import {offerTypeEntry} from '../offer_type_registry';
import {unsupported} from './neutral_rules';
import type {OfferContract} from './contract/offer_contract';

/**
 * The offer type of the cluster a FractalCloud service runs on when it has one
 * of its own, matched exactly, as its agent does. The `ArubaKaas` and
 * `FractalKaaS` offers emit it. A service of a designated family that depends
 * on no cluster runs on its family's designated cluster instead (see the file
 * header).
 */
export const FRACTAL_CLOUD_CLUSTER_TYPE = 'NetworkAndCompute.PaaS.Kubernetes';

/**
 * The managed-service settings of a service, which the SDK does not translate
 * for any of them. Each is refused: naming the config keys of the offer that do
 * the same, when its contract publishes some; otherwise with what the agent does
 * (aria-agent-fractalcloud v0.2.1, README "Managed profile"). A refusal never
 * claims a backup, a maintenance window or a highly available layout the service
 * does not get.
 *
 * - `ha`: the agent runs the service highly available;
 * - `backups`: it backs the service up to its Live System's backup location;
 * - `maintenance`: it upgrades the service in a maintenance window.
 */
export const managedProfile = (
  contract: OfferContract,
  {
    ha,
    backups,
    maintenance,
  }: {
    readonly ha: boolean;
    readonly backups: boolean;
    readonly maintenance: boolean;
  },
): Readonly<Record<string, NeutralRule>> => {
  const refused = (keys: readonly string[], otherwise: string): NeutralRule => {
    const published = keys.filter(key => Object.hasOwn(contract.params, key));
    return unsupported(
      published.length === 0
        ? otherwise
        : `the SDK does not translate it: set the offer's ${published.join(' and ')} ` +
            `config key${published.length === 1 ? '' : 's'} instead`,
    );
  };
  return {
    haLayout: refused(
      ['replicas'],
      ha
        ? 'the agent runs the service with a fixed high-availability layout and publishes no parameter for it'
        : 'the agent does not run the service highly available and publishes no parameter for it',
    ),
    backupPolicy: refused(
      ['backupSchedule', 'backupRetentionDays'],
      backups
        ? "the agent backs the service up on a fixed schedule to its Live System's backup location and publishes no parameter for it"
        : 'the agent does not back the service up: nothing of it is backed up, and no parameter turns backups on',
    ),
    maintenanceWindow: refused(
      ['maintenanceWindow', 'maintenanceWindowHours'],
      maintenance
        ? 'the agent upgrades the service in a fixed maintenance window and publishes no parameter for it'
        : 'the agent does not upgrade the service in a maintenance window and publishes no parameter for one',
    ),
    versionLine: refused(
      ['versionChannel'],
      "the agent runs the engine's default version line and publishes no parameter for it",
    ),
  };
};

const refuse = (self: LiveSystemComponent, why: string): never => {
  throw new Error(`Live component '${self.id}': ${why}.`);
};

/**
 * Refuse a value of `key` that is set and is not a whole number: a count
 * compared as `NaN` would pass every comparison made with it.
 */
export const refuseUnlessWholeNumber = (
  self: LiveSystemComponent,
  key: string,
): void => {
  const value = self.parameters[key];
  if (value !== undefined && !Number.isInteger(value)) {
    refuse(self, `${key} must be a whole number: write one, or remove it`);
  }
};

/**
 * Refuse a `replicas` of the other parity, which the agent refuses after the
 * deploy (aria-agent-fractalcloud v0.2.1): `requirement` says why. A service
 * that sets none keeps the agent's default.
 */
export const refuseReplicaParity =
  (parity: 'odd' | 'even', requirement: string) =>
  (self: LiveSystemComponent): void => {
    const replicas = self.parameters.replicas;
    if (self.reference !== undefined || replicas === undefined) {
      return;
    }
    if (isSecretRef(replicas)) {
      refuse(
        self,
        'replicas cannot be an environment-secret reference: it is checked when the Live System is built, so write the value',
      );
    }
    refuseUnlessWholeNumber(self, 'replicas');
    if (Math.abs((replicas as number) % 2) !== (parity === 'odd' ? 1 : 0)) {
      refuse(
        self,
        `replicas is ${String(replicas)}, and ${requirement}: set an ${parity} replicas, or remove it`,
      );
    }
  };

/**
 * Whether `type` is a `ContainerPlatform` other than the cluster a FractalCloud
 * service runs on, judged by the Component its offer satisfies.
 */
const isOtherContainerPlatform = (type: string): boolean =>
  type !== FRACTAL_CLOUD_CLUSTER_TYPE &&
  offerTypeEntry(type)?.satisfies.has('NetworkAndCompute.ContainerPlatform') ===
    true;

/**
 * The platforms a component reaches through its dependencies, walked as its
 * agent walks them (a topic through its Kafka; never past a reference to
 * another Live System's component): `own` is the first
 * `NetworkAndCompute.PaaS.Kubernetes` component found — a reference to another
 * Live System's cluster included, the way the agent finds it — and
 * `otherPlatform` the first `ContainerPlatform` of any other type, referenced
 * or not.
 */
const reachCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): {own?: LiveSystemComponent; otherPlatform?: LiveSystemComponent} => {
  const byId = new Map(all.map(c => [c.id, c]));
  const visited = new Set<string>();
  let own: LiveSystemComponent | undefined;
  let otherPlatform: LiveSystemComponent | undefined;
  const walk = (c: LiveSystemComponent): void => {
    if (visited.has(c.id)) {
      return;
    }
    visited.add(c.id);
    for (const id of c.dependencies) {
      const peer = byId.get(id);
      if (peer === undefined) {
        continue;
      }
      if (peer.type === FRACTAL_CLOUD_CLUSTER_TYPE) {
        own ??= peer;
        continue;
      }
      if (isOtherContainerPlatform(peer.type)) {
        otherPlatform ??= peer;
      }
      if (peer.reference !== undefined) {
        continue;
      }
      walk(peer);
    }
  };
  walk(self);
  return {own, otherPlatform};
};

const refuseReferenceCluster = (
  self: LiveSystemComponent,
  cluster: LiveSystemComponent,
): void => {
  if (cluster.reference !== undefined) {
    refuse(
      self,
      `it runs on '${cluster.id}', a cluster of another Live System; its agent runs managed services only on a cluster of their own Live System`,
    );
  }
};

/**
 * Refuse a component that reaches no cluster of its own Live System and cannot
 * be placed on a designated one: the offers this guards (Spark, Unity Catalog,
 * Mlflow) are never placed on a designated cluster, so their agent installs
 * them only on the `NetworkAndCompute.PaaS.Kubernetes` cluster they depend on
 * (matched by that exact type), directly or through their parent (a Spark job
 * through its cluster spec), and never on another Live System's.
 */
export const refuseWithoutOwnCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const {own} = reachCluster(self, all);
  if (own === undefined) {
    return refuse(
      self,
      `it reaches no ${FRACTAL_CLOUD_CLUSTER_TYPE} cluster through its dependencies, ` +
        'and its agent installs it on that cluster, matching that exact type: make it (or its parent) dependsOn a ContainerPlatform ' +
        'selected with ArubaKaas or FractalKaaS, the only offers that emit it ' +
        '(Eks, Aks and Gke emit their own types, which the agent does not find)',
    );
  }
  refuseReferenceCluster(self, own);
};

/** Whether the component reaches a cluster of its own, not a designated one. */
export const runsOnOwnCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): boolean => reachCluster(self, all).own !== undefined;

/**
 * Refuse a link to a component on a designated cluster: its consumer runs
 * elsewhere, and there are no cross-cluster credentials to grant it yet.
 */
const refuseLinkToDesignated = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const consumer = all.find(c =>
    c.links.some(link => link.componentId === self.id),
  );
  if (consumer !== undefined) {
    refuse(
      self,
      `the link from '${consumer.id}' is refused: it depends on no cluster, so it runs on a designated cluster, ` +
        'and cross-cluster credentials are not available yet. Make it (or its parent service) and the consumer ' +
        'depend on a ContainerPlatform of your own Live System selected with ArubaKaas or FractalKaaS, or remove the link',
    );
  }
};

/**
 * The placement rule of the offers whose family has a designated cluster
 * (Kafka, Valkey, FerretDB, OpenSearch, Artemis, MinIO object storage and
 * datalake, with their topics, queues and buckets). A component that depends
 * on a cluster of its own Live System runs there, as before; one that depends
 * on no `ContainerPlatform` runs on its family's designated cluster, placed by
 * the platform (aria-agent-fractalcloud v0.2.x, `FRACTALCLOUD_SERVICE_CLUSTERS`)
 * in a namespace of its own, invisible to the customer — so standalone is
 * accepted, as long as nothing links to it. Refused: a cluster of another Live
 * System (the agent refuses it too), another `ContainerPlatform` with no
 * cluster the agent finds, and a link to a component on a designated cluster.
 */
export const refuseUnusableCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const {own, otherPlatform} = reachCluster(self, all);
  if (own !== undefined) {
    refuseReferenceCluster(self, own);
    return;
  }
  if (otherPlatform !== undefined) {
    return refuse(
      self,
      `it reaches '${otherPlatform.id}', a ${otherPlatform.type} cluster, through its dependencies, which its agent does not find: it matches ${FRACTAL_CLOUD_CLUSTER_TYPE} exactly. ` +
        'Depend on a ContainerPlatform of your own Live System selected with ArubaKaas or FractalKaaS, or remove the dependency and let the platform place the service on its designated cluster',
    );
  }
  refuseLinkToDesignated(self, all);
};

/**
 * Refuse a sub-entity (a topic, a queue, a bucket, a table) that does not
 * depend on exactly one parent of `parentTypes` of its own Live System. The
 * agent refuses more than one parent and a parent of another Live System; with
 * none it fails later, having nothing to place the sub-entity on, so the SDK
 * refuses that too. The agent has no such check for a bucket (only its
 * engine's tenant types), so that rule is the SDK's own. The SDK applies the
 * same rule to the Spark components.
 */
export const refuseUnlessOneParent =
  (child: string, parent: string, parentTypes: readonly string[]) =>
  (self: LiveSystemComponent, all: readonly LiveSystemComponent[]): void => {
    const parents = self.dependencies
      .map(id => all.find(c => c.id === id))
      .filter(
        (c): c is LiveSystemComponent =>
          c !== undefined && parentTypes.includes(c.type),
      );
    if (parents.length !== 1) {
      return refuse(
        self,
        `a ${child} depends on exactly one ${parent} (${parentTypes.join(' or ')}), ` +
          `and it depends on ${parents.length}`,
      );
    }
    if (parents[0].reference !== undefined) {
      return refuse(
        self,
        `it depends on '${parents[0].id}', a ${parent} of another Live System; ` +
          `its agent creates a ${child} only in its own Live System's ${parent}`,
      );
    }
  };

/**
 * The rule of a topic, queue or bucket: exactly one parent (see
 * `refuseUnlessOneParent`), a usable cluster (see `refuseUnusableCluster`), and
 * the same one as its parent's. The agent places the two separately, each on the
 * first cluster its own walk finds, so a sub-entity for which that is another
 * cluster would be created on one that has no such parent.
 */
export const refuseUnlessPlacedWithParent =
  (child: string, parent: string, parentTypes: readonly string[]) =>
  (self: LiveSystemComponent, all: readonly LiveSystemComponent[]): void => {
    refuseUnlessOneParent(child, parent, parentTypes)(self, all);
    refuseUnusableCluster(self, all);
    const service = all.find(
      c => self.dependencies.includes(c.id) && parentTypes.includes(c.type),
    )!;
    if (
      reachCluster(self, all).own?.id !== reachCluster(service, all).own?.id
    ) {
      refuse(
        self,
        `a ${child} runs on the cluster of its ${parent}, and it is wired to another one than '${service.id}' is: ` +
          `remove the dependency that leads to it, or make '${service.id}' depend on that cluster`,
      );
    }
  };

/**
 * Refuse a component that depends on a store of `storeTypes` which reaches no
 * cluster: that store runs on a designated cluster, whose endpoint and
 * credentials a component on its own cluster cannot use. A store of another
 * Live System is left alone, since where it runs is not known here.
 */
export const refuseStandaloneStore =
  (storeTypes: readonly string[]) =>
  (self: LiveSystemComponent, all: readonly LiveSystemComponent[]): void => {
    const store = all.find(
      c =>
        self.dependencies.includes(c.id) &&
        storeTypes.includes(c.type) &&
        c.reference === undefined &&
        reachCluster(c, all).own === undefined,
    );
    if (store !== undefined) {
      refuse(
        self,
        `it depends on '${store.id}', a store that depends on no cluster, so it runs on a designated cluster, ` +
          'and cross-cluster credentials are not available yet: make it (or its parent) dependsOn a ContainerPlatform ' +
          'of your own Live System selected with ArubaKaas or FractalKaaS',
      );
    }
  };
