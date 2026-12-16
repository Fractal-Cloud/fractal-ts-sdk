/**
 * azure_aks_absent_node_pools.test.ts — the `'refuse'` position of the
 * absent-pools switch (`ABSENT_AKS_NODE_POOLS`). The `'omit'` position, the
 * one shipped (as in 3.1.0), is covered in azure_aks_node_pools.test.ts.
 *
 * With `'refuse'`, a cluster that declares no pools, or an empty list, fails
 * before deploy, and the refusal leads with what a DEPLOYED cluster must do:
 * the agent deletes the pools a declared list leaves out.
 */
import {describe, it, expect, vi} from 'vitest';
import {createFractal} from './core';
import {
  ContainerPlatform,
  type NodePool,
} from './components/network_and_compute';
import {Aks} from './offers/network_and_compute';

vi.mock('./offers/aks_absent_node_pools', () => ({
  ABSENT_AKS_NODE_POOLS: 'refuse',
}));

const DEPLOYED_FIRST =
  /If this cluster is already deployed, declare EVERY pool it has.*az aks nodepool list.*the agent deletes any pool it does not list/;

const cluster = (nodePools?: NodePool[]) =>
  createFractal({
    id: 'platform-cluster',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId: {name: 'platform'},
    blueprint: bp => {
      const base = ContainerPlatform({id: 'aks'});
      return {
        aks: bp.add(
          nodePools === undefined ? base : base.withNodePools(nodePools),
        ),
      };
    },
  });

const emitted = (
  fractal: ReturnType<typeof cluster>,
  offer: ReturnType<typeof Aks>,
) =>
  fractal
    .toLiveSystem({name: 'platform', environment: {}, select: {aks: offer}})
    .components.find(c => c.id === 'aks')!;

describe("Aks — absent node pools with the switch at 'refuse'", () => {
  it('refuses a cluster that declares no nodePools, leading with the deployed-cluster case', () => {
    const refusal = () => emitted(cluster(), Aks({}));
    expect(refusal).toThrow(
      /^AKS cluster 'aks' declares no 'nodePools'\. If this cluster is already deployed/,
    );
    expect(refusal).toThrow(DEPLOYED_FIRST);
    expect(refusal).toThrow(
      /For a NEW cluster only, declare at least one pool with agentPoolMode 'System'/,
    );
  });

  it("refuses the offer's empty list as declaring no nodePools", () => {
    expect(() => emitted(cluster(), Aks({nodePools: []}))).toThrow(
      /declares no 'nodePools'/,
    );
  });

  it('refuses an empty withNodePools list as declaring no nodePools', () => {
    expect(() => emitted(cluster([]), Aks({}))).toThrow(
      /declares no 'nodePools'/,
    );
  });

  it('emits declared pools with a System pool', () => {
    expect(
      emitted(
        cluster(),
        Aks({nodePools: [{name: 'system', agentPoolMode: 'System'}]}),
      ).parameters.nodePools,
    ).toEqual([{name: 'system', agentPoolMode: 'System'}]);
  });
});
