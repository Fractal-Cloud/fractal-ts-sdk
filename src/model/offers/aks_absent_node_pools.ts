/**
 * The one switch for an AKS cluster that declares no node pools (absent or an
 * empty list). The agent refuses to create such a cluster, and leaves the
 * pools of a deployed one as they are, unmanaged; a blueprint cannot tell the
 * two apart.
 *
 * - `'omit'` (current behavior): emit no `nodePools` key at all and raise no
 *   error, so a deployed cluster keeps its pools and a new one is refused by
 *   the agent. Absent pools are sent as in 3.1.0; an empty list, which 3.1.0
 *   sent as `nodePools: []`, is now omitted too, and the agent treats the two
 *   the same.
 * - `'refuse'`: fail before deploy.
 *
 * A cluster that does declare pools is checked the same way in both positions.
 */
export const ABSENT_AKS_NODE_POOLS: 'refuse' | 'omit' = 'omit';
