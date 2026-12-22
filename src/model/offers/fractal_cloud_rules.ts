/**
 * offers/fractal_cloud_rules.ts — what every FractalCloud offer shares: the
 * managed-service settings its agent does not publish, and the structure its
 * agent requires of a Live System.
 *
 * aria-agent-fractalcloud runs each managed service on a Kubernetes cluster of
 * the same Live System, found by walking the component's dependencies to a
 * component of type `NetworkAndCompute.PaaS.Kubernetes`, matched exactly, and
 * reads the admin kubeconfig that cluster publishes as `kubeconfigSecretRef`.
 * Only the Aruba and WIIT KaaS agents declare that type and publish that output
 * (the `ArubaKaas` and `FractalKaaS` offers). `Eks`, `Aks` and `Gke` emit their
 * own types (`PaaS.AwsEks`, `PaaS.AzureAks`, `PaaS.GcpGke`), which the agent
 * does not find, so a service on one of them is refused.
 */
import type {LiveSystemComponent} from '../core';
import type {NeutralRule} from '../neutral_rule';
import {unsupported} from './neutral_rules';

/**
 * The offer type of the cluster a FractalCloud service runs on, matched
 * exactly, as its agent does. The `ArubaKaas` and `FractalKaaS` offers emit it.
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

/**
 * Refuse a component that reaches no cluster of its own Live System: the agent
 * installs it on the `NetworkAndCompute.PaaS.Kubernetes` cluster it depends on
 * (matched by that exact type), directly or through its parent (a topic
 * through its Kafka), and never on another Live System's.
 */
export const refuseWithoutOwnCluster = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const byId = new Map(all.map(c => [c.id, c]));
  const visited = new Set<string>();
  const find = (c: LiveSystemComponent): LiveSystemComponent | undefined => {
    if (visited.has(c.id)) {
      return undefined;
    }
    visited.add(c.id);
    for (const id of c.dependencies) {
      const peer = byId.get(id);
      if (peer === undefined) {
        continue;
      }
      if (peer.type === FRACTAL_CLOUD_CLUSTER_TYPE) {
        return peer;
      }
      if (peer.reference !== undefined) {
        continue;
      }
      const found = find(peer);
      if (found !== undefined) {
        return found;
      }
    }
    return undefined;
  };
  const cluster = find(self);
  if (cluster === undefined) {
    return refuse(
      self,
      `it reaches no ${FRACTAL_CLOUD_CLUSTER_TYPE} cluster through its dependencies, ` +
        'and its agent installs it on that cluster, matching that exact type: make it (or its parent) dependsOn a ContainerPlatform ' +
        'selected with ArubaKaas or FractalKaaS, the only offers that emit it ' +
        '(Eks, Aks and Gke emit their own types, which the agent does not find)',
    );
  }
  if (cluster.reference !== undefined) {
    return refuse(
      self,
      `it runs on '${cluster.id}', a cluster of another Live System; its agent runs managed services only on a cluster of their own Live System`,
    );
  }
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
