/**
 * aks_node_pools.ts — the `nodePools` an `Aks` cluster emits, and the checks
 * that fail early where the Azure agent would refuse them.
 */
import type {AksNodePool} from './aks_node_pool';
import type {AksNodePoolSettings} from './aks_node_pool_settings';

const SYSTEM_POOL_EXAMPLE =
  "{name: 'system', agentPoolMode: 'System', machineType: 'Standard_D2s_v5', " +
  'minNodeCount: 1, maxNodeCount: 3}';

/** First in every refusal: declaring pools on a deployed cluster deletes the rest. */
const DEPLOYED_CLUSTER_GUIDANCE =
  'If this cluster is already deployed, declare EVERY pool it has, by its ' +
  'current name, agentPoolMode and VM size (machineType); list them with ' +
  "'az aks nodepool list -g <resource-group> --cluster-name <cluster> -o table'. " +
  "Once 'nodePools' is declared, the agent deletes any pool it does not list.";

/** Compared as the agent compares it: trimmed and case-insensitive. */
const is = (value: unknown, expected: string): boolean =>
  value !== undefined &&
  value !== null &&
  String(value).trim().toLowerCase() === expected;

/** The refusal for a cluster that declares no node pools. */
const absentNodePoolsError = (clusterId: string): Error =>
  new Error(
    `AKS cluster '${clusterId}' declares no 'nodePools'. ` +
      `${DEPLOYED_CLUSTER_GUIDANCE} ` +
      "For a NEW cluster only, declare at least one pool with agentPoolMode 'System', " +
      "in the Aks offer's nodePools, or in '.withNodePools()' with the Aks offer's " +
      `nodePoolSettings, e.g. [${SYSTEM_POOL_EXAMPLE}].`,
  );

/**
 * The pools the cluster emits: the offer's `nodePools`, or the neutral
 * `withNodePools` pools with the offer's `nodePoolSettings` added by pool name.
 * A neutral field always wins over a setting of the same name: the neutral
 * fields of a locked pool are never changed; the AKS-only settings are added.
 */
export const aksNodePools = (
  clusterId: string,
  neutral: unknown,
  offerNodePools: readonly AksNodePool[] | undefined,
  settings: Readonly<Record<string, AksNodePoolSettings>> | undefined,
): unknown => {
  if (settings === undefined) {
    return offerNodePools ?? neutral;
  }
  if (offerNodePools !== undefined) {
    throw new Error(
      `AKS cluster '${clusterId}': the Aks offer sets both nodePools and ` +
        'nodePoolSettings. Put the settings in its nodePools, or drop its nodePools ' +
        "to add the settings to the pools of '.withNodePools()'.",
    );
  }
  if (!Array.isArray(neutral)) {
    throw new Error(
      `AKS cluster '${clusterId}': the Aks offer's nodePoolSettings name pools, ` +
        "but the blueprint declares none with '.withNodePools()'. Declare the " +
        "pools in the Aks offer's nodePools instead.",
    );
  }
  // Only string names: a pool without one is refused by requireAksNodePools.
  const names = new Set(
    neutral
      .map(pool => (pool as {name?: unknown} | null)?.name)
      .filter((name): name is string => typeof name === 'string'),
  );
  const unknown = Object.keys(settings).filter(name => !names.has(name));
  if (unknown.length > 0) {
    throw new Error(
      `AKS cluster '${clusterId}': the Aks offer's nodePoolSettings name ` +
        `${unknown.map(name => `'${name}'`).join(', ')}, which '.withNodePools()' ` +
        `does not declare (declared: ${[...names].join(', ') || 'none'}).`,
    );
  }
  return neutral.map(pool => {
    const name = (pool as {name?: unknown} | null)?.name;
    return typeof name === 'string' && Object.hasOwn(settings, name)
      ? {...settings[name], ...(pool as object)}
      : pool;
  });
};

/**
 * Fails early where the Azure agent refuses the pools: none (when `absent` is
 * `'refuse'`), a pool without a name, two pools of one name, a Windows System
 * pool, or no System pool among pools that declare `agentPoolMode`. A list
 * where no pool declares a mode is returned unchanged, as 3.1.0 sent it.
 * Returns the pools to emit; `undefined` (no `nodePools` key) when none are
 * declared and `absent` is `'omit'` (see `ABSENT_AKS_NODE_POOLS`).
 */
export const requireAksNodePools = (
  clusterId: string,
  nodePools: unknown,
  absent: 'refuse' | 'omit',
): readonly unknown[] | undefined => {
  if (!Array.isArray(nodePools) || nodePools.length === 0) {
    if (absent === 'refuse') {
      throw absentNodePoolsError(clusterId);
    }
    return undefined;
  }
  const pools = nodePools as readonly (
    | {name?: unknown; agentPoolMode?: unknown; osType?: unknown}
    | null
    | undefined
  )[];
  const names: string[] = [];
  pools.forEach((pool, index) => {
    const name = pool?.name;
    if (typeof name !== 'string' || name.trim() === '') {
      throw new Error(
        `AKS cluster '${clusterId}': node pool ${index + 1} of 'nodePools' has ` +
          'no name. Give every pool a name; on a deployed cluster, its current one.',
      );
    }
    if (
      names.some(
        seen => seen.trim().toLowerCase() === name.trim().toLowerCase(),
      )
    ) {
      throw new Error(
        `AKS cluster '${clusterId}' declares the node pool '${name}' twice in ` +
          "'nodePools'. Pool names must be unique.",
      );
    }
    names.push(name);
    if (is(pool?.agentPoolMode, 'system') && is(pool?.osType, 'windows')) {
      throw new Error(
        `AKS cluster '${clusterId}': node pool '${name}' is a Windows System pool. ` +
          'AKS runs its system pods on Linux: a Windows pool is always a User pool. ' +
          "Set its agentPoolMode to 'User' and declare a Linux System pool.",
      );
    }
  });
  // A list where no pool declares a mode is sent as 3.1.0 sent it: on a
  // deployed cluster the agent defaults each such pool to System
  // (AzureKubernetesServiceAgentPools.resolveAgentPoolMode); on a new one it
  // refuses the cluster itself.
  const anyModeDeclared = pools.some(pool => {
    const mode = pool?.agentPoolMode;
    return mode !== undefined && mode !== null && String(mode).trim() !== '';
  });
  if (
    anyModeDeclared &&
    !pools.some(pool => is(pool?.agentPoolMode, 'system'))
  ) {
    throw new Error(
      `AKS cluster '${clusterId}' declares no System node pool in 'nodePools' ` +
        `(declared: ${names.join(', ')}); AKS needs at least one pool with ` +
        "agentPoolMode 'System' to run its system pods. " +
        `${DEPLOYED_CLUSTER_GUIDANCE} ` +
        "Otherwise set agentPoolMode: 'System' on one of the pools.",
    );
  }
  return pools;
};
