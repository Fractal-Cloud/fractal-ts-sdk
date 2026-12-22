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
 * A cluster of another Live System is always refused, and so is a Kubernetes
 * cluster of another agent's type (`Eks`, `Aks` and `Gke` emit `PaaS.AwsEks`,
 * `PaaS.AzureAks` and `PaaS.GcpGke`, which the agent does not find): the SDK
 * refuses that wiring rather than let the platform silently place the service
 * on its designated cluster instead of the cluster the customer wired.
 */
import type {LiveSystemComponent} from '../core';
import type {NeutralRule} from '../neutral_rule';
import {unsupported} from './neutral_rules';

/**
 * The offer type of the cluster a FractalCloud service runs on when it has one
 * of its own, matched exactly, as its agent does. The `ArubaKaas` and
 * `FractalKaaS` offers emit it. A service of a designated family that depends
 * on no cluster runs on its family's designated cluster instead (see the file
 * header).
 */
export const FRACTAL_CLOUD_CLUSTER_TYPE = 'NetworkAndCompute.PaaS.Kubernetes';

/**
 * The managed-service settings of a service, refused with what its agent
 * actually does (aria-agent-fractalcloud v0.1.0, README "Managed profile"):
 * the agent publishes no parameter for any of them, and does not give every
 * service each part of the profile. A refusal never claims a backup, a
 * maintenance window or a highly available layout the service does not get.
 *
 * - `ha`: the agent runs the service highly available across zones;
 * - `backups`: it backs the service up to its Live System's backup location;
 * - `maintenance`: it upgrades the service in a maintenance window.
 *
 * Every service runs its engine's default version line.
 */
export const managedProfile = ({
  ha,
  backups,
  maintenance,
}: {
  readonly ha: boolean;
  readonly backups: boolean;
  readonly maintenance: boolean;
}): Readonly<Record<string, NeutralRule>> => ({
  haLayout: unsupported(
    ha
      ? 'the agent runs the service with a fixed high-availability layout and publishes no parameter for it'
      : 'the agent does not run the service highly available and publishes no parameter for it',
  ),
  backupPolicy: unsupported(
    backups
      ? "the agent backs the service up on a fixed schedule to its Live System's backup location and publishes no parameter for it"
      : 'the agent does not back the service up: nothing of it is backed up, and no parameter turns backups on',
  ),
  maintenanceWindow: unsupported(
    maintenance
      ? 'the agent upgrades the service in a fixed maintenance window and publishes no parameter for it'
      : 'the agent does not upgrade the service in a maintenance window and publishes no parameter for one',
  ),
  versionLine: unsupported(
    "the agent runs the engine's default version line and publishes no parameter for it",
  ),
});

const refuse = (self: LiveSystemComponent, why: string): never => {
  throw new Error(`Live component '${self.id}': ${why}.`);
};

/** The Kubernetes cluster types of other agents, which this agent does not find. */
const OTHER_AGENT_CLUSTER_TYPES: ReadonlySet<string> = new Set([
  'NetworkAndCompute.PaaS.AwsEks',
  'NetworkAndCompute.PaaS.AzureAks',
  'NetworkAndCompute.PaaS.GcpGke',
]);

/**
 * The clusters a component reaches through its dependencies, walked as its
 * agent walks them (a topic through its Kafka; never past a reference to
 * another Live System's component): `own` is the first
 * `NetworkAndCompute.PaaS.Kubernetes` component found — a reference to another
 * Live System's cluster included, the way the agent finds it — and `wrongType`
 * the first Kubernetes cluster of another agent's type.
 */
const reachCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): {own?: LiveSystemComponent; wrongType?: LiveSystemComponent} => {
  const byId = new Map(all.map(c => [c.id, c]));
  const visited = new Set<string>();
  const found: {own?: LiveSystemComponent; wrongType?: LiveSystemComponent} =
    {};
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
        found.own ??= peer;
        continue;
      }
      if (peer.reference !== undefined) {
        continue;
      }
      if (OTHER_AGENT_CLUSTER_TYPES.has(peer.type)) {
        found.wrongType ??= peer;
      }
      walk(peer);
    }
  };
  walk(self);
  return found;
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

/**
 * The placement rule of the offers whose family has a designated cluster
 * (Kafka, Valkey, FerretDB, OpenSearch, Artemis, MinIO object storage and
 * datalake, with their topics, queues and buckets). A component that depends
 * on a cluster of its own Live System runs there, as before; one that depends
 * on no Kubernetes cluster runs on its family's designated cluster, placed by
 * the platform (aria-agent-fractalcloud v0.2.x, `FRACTALCLOUD_SERVICE_CLUSTERS`)
 * in a namespace of its own, invisible to the customer — so standalone is
 * accepted. Refused: a cluster of another Live System (the agent refuses it
 * too), and a Kubernetes cluster of another agent's type (`Eks`, `Aks`, `Gke`),
 * which the agent does not find — the SDK refuses that wiring rather than let
 * the platform silently place the service on the designated cluster instead of
 * the cluster the customer wired.
 */
export const refuseUnusableCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const {own, wrongType} = reachCluster(self, all);
  if (own !== undefined) {
    refuseReferenceCluster(self, own);
    return;
  }
  if (wrongType !== undefined) {
    return refuse(
      self,
      `it reaches '${wrongType.id}', a ${wrongType.type} cluster, through its dependencies, which its agent does not find: it matches ${FRACTAL_CLOUD_CLUSTER_TYPE} exactly. ` +
        'Depend on a ContainerPlatform of your own Live System selected with ArubaKaas or FractalKaaS, or remove the dependency and let the platform place the service on its designated cluster',
    );
  }
  // No cluster dependency: the platform places the service on its family's
  // designated cluster. Nothing to refuse.
};

/**
 * Refuse a sub-entity (a topic, a queue, a bucket, a table) that does not
 * depend on exactly one parent of `parentTypes` of its own Live System. The
 * agent refuses more than one parent and a parent of another Live System; with
 * none it fails later, having nothing to place the sub-entity on, so the SDK
 * refuses that too. The agent has no such check for a bucket (only its
 * engine's tenant types) or for the Spark components, which it refuses
 * outright; those rules are the SDK's own.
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
