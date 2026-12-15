/**
 * The role of a Kubernetes node pool on providers that distinguish them (AKS):
 * a `System` pool runs the cluster's system pods, a `User` pool runs workloads
 * only. An AKS cluster needs at least one `System` pool.
 */
export type AgentPoolMode = 'System' | 'User';
