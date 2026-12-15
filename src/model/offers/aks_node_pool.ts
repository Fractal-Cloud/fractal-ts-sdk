import type {NodePool} from '../components/network_and_compute';
import type {AksNodePoolSettings} from './aks_node_pool_settings';

/**
 * An AKS node pool: the neutral pool fields plus the AKS-only settings. When
 * any pool of a cluster declares `agentPoolMode`, at least one must be a
 * `System` pool.
 */
export type AksNodePool = NodePool & AksNodePoolSettings;
