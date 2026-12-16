/**
 * azure_aks_node_pools.test.ts — executable spec for AKS node pools:
 *   - the AKS-only pool settings (`agentPoolMode`, `machineType`, …) live on the
 *     `Aks` offer, never on the neutral `NodePool`, so `Eks` and `Gke` never
 *     emit them;
 *   - the `Aks` offer takes its own `nodePools`, or adds `nodePoolSettings` by
 *     pool name to the neutral `withNodePools` pools (locked ones included);
 *   - a cluster that declares no pools emits no `nodePools` key and raises no
 *     error, as in 3.1.0; an empty `.withNodePools([])`, which 3.1.0 sent as
 *     `nodePools: []`, is now omitted too, and the agent treats the two the
 *     same (`ABSENT_AKS_NODE_POOLS` at `'omit'`; the `'refuse'` position is in
 *     azure_aks_absent_node_pools.test.ts);
 *   - pools that declare no `agentPoolMode` are emitted unchanged, as in
 *     3.1.0: the agent defaults them to System on a deployed cluster;
 *   - declared pools the agent would refuse fail before deploy: no System
 *     pool among pools that declare a mode, a pool without a name, duplicate
 *     names, a Windows System pool;
 *   - every refusal leads with what a DEPLOYED cluster must do, because the
 *     agent deletes the pools a declared list leaves out.
 */
import {describe, it, expect} from 'vitest';
import {createFractal} from './core';
import {
  ContainerPlatform,
  type NodePool,
} from './components/network_and_compute';
import {Aks, Eks, Gke} from './offers/network_and_compute';
import type {AksNodePool} from './offers/aks_node_pool';

const environment = {};
const boundedContextId = {name: 'platform'};

const NEUTRAL_POOLS: NodePool[] = [
  {name: 'system', minNodeCount: 1, maxNodeCount: 3, autoscalingEnabled: true},
  {name: 'apps', minNodeCount: 2, maxNodeCount: 10},
];
const SYSTEM_POOL: AksNodePool = {
  name: 'system',
  agentPoolMode: 'System',
  machineType: 'Standard_D2s_v5',
};
const DEPLOYED_FIRST =
  /If this cluster is already deployed, declare EVERY pool it has.*az aks nodepool list.*the agent deletes any pool it does not list/;

const cluster = (nodePools?: NodePool[]) =>
  createFractal({
    id: 'platform-cluster',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId,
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
  offer:
    ReturnType<typeof Aks> | ReturnType<typeof Eks> | ReturnType<typeof Gke>,
) =>
  fractal
    .toLiveSystem({name: 'platform', environment, select: {aks: offer}})
    .components.find(c => c.id === 'aks')!;

/** An offer config the types refuse, to reach the agent's own checks. */
const aksWithPools = (nodePools: readonly unknown[]) =>
  Aks({nodePools: nodePools as AksNodePool[]});

describe('Aks — node pools', () => {
  it('adds nodePoolSettings by name to the locked withNodePools pools, and does not emit the settings key', () => {
    const aks = emitted(
      cluster(NEUTRAL_POOLS),
      Aks({
        nodePoolSettings: {
          system: {agentPoolMode: 'System', machineType: 'Standard_D2s_v5'},
          apps: {
            agentPoolMode: 'User',
            nodeTaints: ['dedicated=apps:NoSchedule'],
          },
        },
      }),
    );
    expect(aks.parameters).toEqual({
      nodePools: [
        {
          ...NEUTRAL_POOLS[0],
          agentPoolMode: 'System',
          machineType: 'Standard_D2s_v5',
        },
        {
          ...NEUTRAL_POOLS[1],
          agentPoolMode: 'User',
          nodeTaints: ['dedicated=apps:NoSchedule'],
        },
      ],
    });
  });

  it('keeps a neutral field over a setting of the same name', () => {
    const aks = emitted(
      cluster([{name: 'system', maxNodeCount: 3}]),
      Aks({
        nodePoolSettings: {
          system: {agentPoolMode: 'System', maxNodeCount: 99} as never,
        },
      }),
    );
    expect(aks.parameters.nodePools).toEqual([
      {name: 'system', maxNodeCount: 3, agentPoolMode: 'System'},
    ]);
  });

  it("emits the offer's nodePools, with every contract pool field", () => {
    const pools: AksNodePool[] = [
      SYSTEM_POOL,
      {
        name: 'win',
        agentPoolMode: 'User',
        osType: 'Windows',
        osSku: 'Windows2022',
        diskSizeGb: 128,
        initialNodeCount: 1,
        minNodeCount: 1,
        maxNodeCount: 4,
        autoscalingEnabled: true,
        maxPodsPerNode: 50,
        maxSurge: 1,
        drainTimeoutInMinutes: 30,
        nodeTaints: ['os=windows:NoSchedule'],
        labels: {team: 'apps'},
      },
    ];
    expect(
      emitted(cluster(), Aks({nodePools: pools})).parameters.nodePools,
    ).toEqual(pools);
  });

  it('matches the System mode as the agent does: trimmed, case-insensitive', () => {
    expect(
      emitted(
        cluster(),
        aksWithPools([{name: 'system', agentPoolMode: ' system '}]),
      ).parameters.nodePools,
    ).toEqual([{name: 'system', agentPoolMode: ' system '}]);
  });

  it('emits no nodePools key and raises no error when none are declared, as in 3.1.0', () => {
    expect(emitted(cluster(), Aks({})).parameters).not.toHaveProperty(
      'nodePools',
    );
  });

  it("emits no nodePools key for the offer's empty list", () => {
    expect(
      emitted(cluster(), Aks({nodePools: []})).parameters,
    ).not.toHaveProperty('nodePools');
  });

  it('emits no nodePools key for an empty withNodePools list', () => {
    expect(emitted(cluster([]), Aks({})).parameters).not.toHaveProperty(
      'nodePools',
    );
  });

  it('emits neutral pools that declare no agentPoolMode unchanged, as in 3.1.0', () => {
    expect(
      emitted(cluster(NEUTRAL_POOLS), Aks({})).parameters.nodePools,
    ).toEqual(NEUTRAL_POOLS);
  });

  it('refuses pools without a System pool, naming them, deployed case first, with no example pool', () => {
    const refusal = () =>
      emitted(
        cluster(NEUTRAL_POOLS),
        Aks({nodePoolSettings: {apps: {agentPoolMode: 'User'}}}),
      );
    expect(refusal).toThrow(
      /declares no System node pool in 'nodePools' \(declared: system, apps\)/,
    );
    expect(refusal).toThrow(DEPLOYED_FIRST);
    expect(refusal).not.toThrow(/e\.g\./);
  });

  it('refuses a pool without a name', () => {
    expect(() =>
      emitted(cluster(), aksWithPools([SYSTEM_POOL, {agentPoolMode: 'User'}])),
    ).toThrow(/node pool 2 of 'nodePools' has no name/);
  });

  it('refuses two pools of one name', () => {
    expect(() =>
      emitted(
        cluster(),
        Aks({
          nodePools: [SYSTEM_POOL, {name: 'System', agentPoolMode: 'User'}],
        }),
      ),
    ).toThrow(/declares the node pool 'System' twice/);
  });

  it('refuses a Windows System pool', () => {
    expect(() =>
      emitted(
        cluster(),
        Aks({
          nodePools: [
            {name: 'win', agentPoolMode: 'System', osType: 'Windows'},
          ],
        }),
      ),
    ).toThrow(/node pool 'win' is a Windows System pool/);
  });

  it('refuses nodePoolSettings for a pool withNodePools does not declare', () => {
    expect(() =>
      emitted(
        cluster(NEUTRAL_POOLS),
        Aks({
          nodePoolSettings: {
            system: {agentPoolMode: 'System'},
            nodepool1: {agentPoolMode: 'User'},
          },
        }),
      ),
    ).toThrow(
      /nodePoolSettings name 'nodepool1', which '\.withNodePools\(\)' does not declare/,
    );
  });

  it('names only named pools when nodePoolSettings name an unknown pool', () => {
    const refusal = () =>
      emitted(
        cluster([{name: 'system'}, {} as NodePool]),
        Aks({
          nodePoolSettings: {
            system: {agentPoolMode: 'System'},
            ghost: {agentPoolMode: 'User'},
          },
        }),
      );
    expect(refusal).toThrow(/name 'ghost'.*\(declared: system\)\.$/);
    expect(refusal).not.toThrow(/undefined/);
  });

  it('refuses a pool without a name that nodePoolSettings do not name', () => {
    expect(() =>
      emitted(
        cluster([{name: 'system'}, {} as NodePool]),
        Aks({nodePoolSettings: {system: {agentPoolMode: 'System'}}}),
      ),
    ).toThrow(/node pool 2 of 'nodePools' has no name/);
  });

  it('emits maxSurge as the integer node count the agent reads', () => {
    const aks = emitted(
      cluster(),
      Aks({nodePools: [{...SYSTEM_POOL, maxSurge: 2}]}),
    );
    expect(
      (aks.parameters.nodePools as Record<string, unknown>[])[0].maxSurge,
    ).toBe(2);
  });

  it('refuses nodePoolSettings when the blueprint declares no pools', () => {
    expect(() =>
      emitted(
        cluster(),
        Aks({nodePoolSettings: {system: {agentPoolMode: 'System'}}}),
      ),
    ).toThrow(/the blueprint declares none with '\.withNodePools\(\)'/);
  });

  it('refuses nodePools and nodePoolSettings together', () => {
    expect(() =>
      emitted(
        cluster(),
        Aks({
          nodePools: [SYSTEM_POOL],
          nodePoolSettings: {system: {agentPoolMode: 'System'}},
        }),
      ),
    ).toThrow(/sets both nodePools and nodePoolSettings/);
  });

  it("refuses the offer's nodePools over LOCKED neutral node pools", () => {
    expect(() =>
      emitted(cluster(NEUTRAL_POOLS), Aks({nodePools: [SYSTEM_POOL]})),
    ).toThrow(/'nodePools' on 'aks' is a locked guardrail/);
  });
});

describe('Eks and Gke — the AKS-only pool settings never reach them', () => {
  it.each([
    ['Eks', Eks({})],
    ['Gke', Gke({})],
  ])('emits the neutral pools unchanged on %s', (_name, offer) => {
    const pools = emitted(cluster(NEUTRAL_POOLS), offer).parameters
      .nodePools as Record<string, unknown>[];
    expect(pools).toEqual(NEUTRAL_POOLS);
    for (const pool of pools) {
      expect(pool).not.toHaveProperty('agentPoolMode');
      expect(pool).not.toHaveProperty('machineType');
    }
  });
});
