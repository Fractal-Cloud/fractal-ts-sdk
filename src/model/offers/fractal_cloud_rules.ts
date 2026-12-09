/**
 * offers/fractal_cloud_rules.ts — what every FractalCloud offer shares: the
 * managed-service settings its agent does not publish, and the structure its
 * agent requires of a Live System.
 *
 * aria-agent-fractalcloud runs each managed service on a Kubernetes cluster of
 * the same Live System, found by walking the component's dependencies to a
 * component of type `NetworkAndCompute.PaaS.Kubernetes`, the KaaS offer type
 * several providers declare. The cluster's provider does not matter, and none
 * is named here.
 */
import type {LiveSystemComponent} from '../core';
import type {NeutralRule} from '../neutral_rule';
import {unsupported} from './neutral_rules';

/** The offer type of the cluster a FractalCloud service runs on. */
export const FRACTAL_CLOUD_CLUSTER_TYPE = 'NetworkAndCompute.PaaS.Kubernetes';

/**
 * The managed-service settings of a service whose agent runs a fixed managed
 * profile (high availability, nightly backups, a weekly maintenance window, its
 * engine's default version line) and publishes no parameter for any of it.
 */
export const fixedManagedProfile: Readonly<Record<string, NeutralRule>> = {
  haLayout: unsupported(
    'the agent runs the service with a fixed high-availability layout and publishes no parameter for it',
  ),
  backupPolicy: unsupported(
    'the agent runs the service with a fixed backup schedule and publishes no parameter for it',
  ),
  maintenanceWindow: unsupported(
    'the agent runs the service with a fixed maintenance window and publishes no parameter for it',
  ),
  versionLine: unsupported(
    "the agent runs the engine's default version line and publishes no parameter for it",
  ),
};

const refuse = (self: LiveSystemComponent, why: string): never => {
  throw new Error(`Live component '${self.id}': ${why}.`);
};

/**
 * Refuse a component that reaches no cluster of its own Live System: the agent
 * installs it on the `NetworkAndCompute.PaaS.Kubernetes` cluster it depends on,
 * directly or through its parent (a topic through its Kafka), and never on
 * another Live System's.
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
        'and its agent installs it on that cluster: make it (or its parent) dependsOn the ContainerPlatform, selected with an offer of that type',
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
