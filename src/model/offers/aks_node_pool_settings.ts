import type {AgentPoolMode} from './agent_pool_mode';

/**
 * The AKS-only settings of a node pool, as the Azure agent reads them from each
 * pool of the cluster's `nodePools`. The agent's default is in brackets.
 */
export type AksNodePoolSettings = {
  /** `System` runs the cluster's system pods; `User` runs workloads only. */
  agentPoolMode: AgentPoolMode;
  /**
   * Azure VM size, e.g. `Standard_D2s_v5`. Unset, the agent picks the cheapest
   * small size this subscription may use in the cluster's region.
   */
  machineType?: string;
  /** `Linux` or `Windows` [Linux]. A Windows pool is always a User pool. */
  osType?: 'Linux' | 'Windows';
  /** The OS SKU, e.g. `Ubuntu` or `AzureLinux`. */
  osSku?: string;
  /** OS disk size in GB [100]. */
  diskSizeGb?: number;
  /** Nodes the pool starts with [1]. */
  initialNodeCount?: number;
  /** Pods per node [30, at most 250]. */
  maxPodsPerNode?: number;
  /**
   * Extra nodes added during an upgrade, as a node count [1]. The Azure agent
   * reads it as an integer, so a percentage such as `'33%'` is not supported:
   * it would not parse, and the agent would fall back to 1.
   */
  maxSurge?: number;
  /** Minutes to drain a node during an upgrade. */
  drainTimeoutInMinutes?: number;
  /** Kubernetes taints, e.g. `dedicated=gpu:NoSchedule`. */
  nodeTaints?: readonly string[];
  /** Kubernetes labels of the pool's nodes. */
  labels?: Readonly<Record<string, string>>;
};
