/**
 * catalogue_constraints.test.ts — enforces ARIA containment (`dependencies`) and
 * peer link (`possibleLinks`) rules across builders, `createFractal()`,
 * `toLiveSystem()`, `operations`, and `liveSystemProblems()`.
 */
import {describe, expect, it} from 'vitest';
import {addDependency, createFractal, defineOffer} from './core';
import type {AnyNode, LiveSystem} from './core';
import {ApiGateway} from './components/api_management';
import {Function as ServerlessFunction} from './components/custom_workloads';
import {Broker, MessagingEntity} from './components/messaging';
import {
  ContainerPlatform,
  SecurityGroup,
  Subnet,
  VirtualMachine,
  VirtualNetwork,
  VpcEndpoint,
} from './components/network_and_compute';
import {EncryptionKey, SecretStore} from './components/security';
import {ContainerRegistry} from './components/storage';
import {Unmanaged} from './components/unmanaged';
import {AwsApiGateway, TraefikGateway} from './offers/api_management';
import {AwsLambda} from './offers/custom_workloads';
import {AwsMessaging, AwsSqsQueue} from './offers/messaging';
import {
  AwsSecurityGroup,
  AwsSubnet,
  AwsVpc,
  AwsVpcEndpoint,
  Ec2Instance,
  Eks,
} from './offers/network_and_compute';
import {AwsKmsKey, AwsSecretsManagerSecret} from './offers/security';
import {AwsEcrRepository} from './offers/storage';
import {UnmanagedAi} from './offers/unmanaged';
import {liveSystemProblems} from './live_system_problems';
import {LiveSystemStructureError} from './validation/live_system_structure_error';

const environment = {name: 'dev'};
const boundedContextId = {name: 'constraints'};
const version = {major: 1, minor: 0, patch: 0};

const withForcedDependency = <N extends AnyNode>(node: N, dep: AnyNode): N => ({
  ...node,
  state: addDependency(node.state, dep.state.id),
});

describe('root components omit dependsOn on their builders', () => {
  it('ContainerRegistry, SecretStore, EncryptionKey, and explicit PaaS ApiGateway expose no dependsOn', () => {
    expect('dependsOn' in ContainerRegistry({id: 'reg'})).toBe(false);
    expect('dependsOn' in SecretStore({id: 'secret'})).toBe(false);
    expect('dependsOn' in EncryptionKey({id: 'kms'})).toBe(false);
    expect(
      'dependsOn' in ApiGateway({id: 'gw', deliveryModel: 'PaaS'}),
    ).toBe(false);
  });

  it('CaaS ApiGateway still exposes dependsOn for ContainerPlatform placement', () => {
    const cluster = ContainerPlatform({id: 'cluster'});
    const gw = ApiGateway({id: 'gw', deliveryModel: 'CaaS'}).dependsOn(cluster);
    expect(gw.state.dependencies).toEqual(['cluster']);
  });
});

describe('containment (dependencies) validation', () => {
  it('rejects ContainerRegistry depending on EncryptionKey and suggests bp.link', () => {
    expect(() =>
      createFractal({
        id: 'reg-on-kms',
        version,
        boundedContextId,
        blueprint: bp => {
          const kms = bp.add(EncryptionKey({id: 'kms'}));
          const reg = bp.add(
            withForcedDependency(ContainerRegistry({id: 'reg'}), kms),
          );
          return {kms, reg};
        },
      }),
    ).toThrow(
      /Component 'reg' \(NetworkAndCompute\.PaaS\.ContainerRegistry\) cannot depend on 'kms': 'Security\.PaaS\.EncryptionKey' is not an allowed parent dependency \(.*root component.*\)\. Use bp\.link\(\.\.\.\) instead\./,
    );
  });

  it('rejects SecretStore depending on EncryptionKey and suggests bp.link', () => {
    expect(() =>
      createFractal({
        id: 'secret-on-kms',
        version,
        boundedContextId,
        blueprint: bp => {
          const kms = bp.add(EncryptionKey({id: 'kms'}));
          const secret = bp.add(
            withForcedDependency(SecretStore({id: 'secret'}), kms),
          );
          return {kms, secret};
        },
      }),
    ).toThrow(
      /Component 'secret' \(Security\.PaaS\.SecretStore\) cannot depend on 'kms': 'Security\.PaaS\.EncryptionKey' is not an allowed parent dependency \(.*root component.*\)\. Use bp\.link\(\.\.\.\) instead\./,
    );
  });

  it('rejects EncryptionKey depending on SecretStore without suggesting bp.link', () => {
    let thrown: unknown;
    try {
      createFractal({
        id: 'kms-on-secret',
        version,
        boundedContextId,
        blueprint: bp => {
          const secret = bp.add(SecretStore({id: 'secret'}));
          const kms = bp.add(
            withForcedDependency(EncryptionKey({id: 'kms'}), secret),
          );
          return {secret, kms};
        },
      });
    } catch (err) {
      thrown = err;
    }
    expect(thrown).toBeInstanceOf(Error);
    const msg = (thrown as Error).message;
    expect(msg).toContain(
      "Component 'kms' (Security.PaaS.EncryptionKey) cannot depend on 'secret'",
    );
    expect(msg).not.toContain('Use bp.link');
  });

  it('rejects VpcEndpoint depending on Subnet or SecurityGroup and suggests bp.link', () => {
    for (const bad of ['subnet', 'sg'] as const) {
      expect(() =>
        createFractal({
          id: `ep-on-${bad}`,
          version,
          boundedContextId,
          blueprint: bp => {
            const vpc = bp.add(VirtualNetwork({id: 'vpc'}));
            const subnet = bp.add(Subnet({id: 'subnet'}).dependsOn(vpc));
            const sg = bp.add(SecurityGroup({id: 'sg'}).dependsOn(vpc));
            const target = bad === 'subnet' ? subnet : sg;
            const ep = bp.add(
              VpcEndpoint({id: 'ep'})
                .dependsOn(vpc)
                .dependsOn(target as never),
            );
            return {vpc, subnet, sg, ep};
          },
        }),
      ).toThrow(/Use bp\.link\(\.\.\.\) instead\./);
    }
  });

  it('rejects explicit PaaS ApiGateway depending on ContainerPlatform at createFractal', () => {
    expect(() =>
      createFractal({
        id: 'paas-gw-on-cluster',
        version,
        boundedContextId,
        blueprint: bp => {
          const cluster = bp.add(ContainerPlatform({id: 'cluster'}));
          const gw = bp.add(
            withForcedDependency(
              ApiGateway({id: 'gw', deliveryModel: 'PaaS'}) as AnyNode,
              cluster,
            ),
          );
          return {cluster, gw};
        },
      }),
    ).toThrow(/APIManagement\.PaaS\.APIGateway is a root component/);
  });

  it('rejects unstated ApiGateway depending on EncryptionKey at createFractal, and cluster-placed ApiGateway when PaaS offer is selected', () => {
    expect(() =>
      createFractal({
        id: 'gw-on-kms',
        version,
        boundedContextId,
        blueprint: bp => {
          const kms = bp.add(EncryptionKey({id: 'kms'}));
          const gw = bp.add(ApiGateway({id: 'gw'}).dependsOn(kms));
          return {kms, gw};
        },
      }),
    ).toThrow(/not an allowed parent dependency/);

    const clusterGw = createFractal({
      id: 'gw-paas-selected',
      version,
      boundedContextId,
      blueprint: bp => {
        const cluster = bp.add(ContainerPlatform({id: 'cluster'}));
        const gw = bp.add(ApiGateway({id: 'gw'}).dependsOn(cluster));
        return {cluster, gw};
      },
    });
    expect(() =>
      clusterGw.toLiveSystem({
        name: 'gw-paas-selected',
        environment,
        select: {
          cluster: Eks({}),
          gw: AwsApiGateway({}),
        },
      }),
    ).toThrow(LiveSystemStructureError);
  });

  it('accepts valid containment: MessagingEntity.dependsOn(broker), VpcEndpoint.dependsOn(vpc), CaaS ApiGateway.dependsOn(cluster)', () => {
    const ls = createFractal({
      id: 'valid-containment',
      version,
      boundedContextId,
      blueprint: bp => {
        const vpc = bp.add(VirtualNetwork({id: 'vpc'}).withCidrBlock('10.0.0.0/16'));
        const ep = bp.add(VpcEndpoint({id: 'ep'}).dependsOn(vpc));
        const broker = bp.add(Broker({id: 'broker'}));
        const queue = bp.add(MessagingEntity({id: 'queue'}).dependsOn(broker));
        const cluster = bp.add(ContainerPlatform({id: 'cluster'}));
        const gw = bp.add(
          ApiGateway({id: 'gw', deliveryModel: 'CaaS'}).dependsOn(cluster),
        );
        return {vpc, ep, broker, queue, cluster, gw};
      },
    }).toLiveSystem({
      name: 'valid-containment',
      environment,
      select: {
        vpc: AwsVpc({}),
        ep: AwsVpcEndpoint({}),
        broker: AwsMessaging({}),
        queue: AwsSqsQueue({}),
        cluster: Eks({}),
        gw: TraefikGateway({}),
      },
    });

    expect(liveSystemProblems(ls)).toEqual([]);
    expect(ls.components.find(c => c.id === 'ep')?.dependencies).toEqual([
      'vpc',
    ]);
    expect(ls.components.find(c => c.id === 'queue')?.dependencies).toEqual([
      'broker',
    ]);
    expect(ls.components.find(c => c.id === 'gw')?.dependencies).toEqual([
      'cluster',
    ]);
  });
});

describe('peer link (possibleLinks) validation', () => {
  it('accepts SecretStore -> EncryptionKey and ContainerRegistry -> EncryptionKey links', () => {
    const ls = createFractal({
      id: 'kms-links',
      version,
      boundedContextId,
      blueprint: bp => {
        const kms = bp.add(EncryptionKey({id: 'kms'}));
        const secret = bp.add(SecretStore({id: 'secret'}));
        const registry = bp.add(ContainerRegistry({id: 'registry'}));
        bp.link(secret, kms);
        bp.link(registry, kms);
        return {kms, secret, registry};
      },
    }).toLiveSystem({
      name: 'kms-links',
      environment,
      select: {
        kms: AwsKmsKey({}),
        secret: AwsSecretsManagerSecret({}),
        registry: AwsEcrRepository({}),
      },
    });

    expect(liveSystemProblems(ls)).toEqual([]);
    expect(ls.components.find(c => c.id === 'secret')?.links).toEqual([
      {componentId: 'kms', settings: {}},
    ]);
    expect(ls.components.find(c => c.id === 'registry')?.links).toEqual([
      {componentId: 'kms', settings: {}},
    ]);
  });

  it('accepts VpcEndpoint -> Subnet/SecurityGroup and ApiGateway -> Workload/VpcEndpoint links', () => {
    const ls = createFractal({
      id: 'apigw-vpce-links',
      version,
      boundedContextId,
      blueprint: bp => {
        const vpc = bp.add(VirtualNetwork({id: 'vpc'}).withCidrBlock('10.0.0.0/16'));
        const subnet = bp.add(
          Subnet({id: 'subnet'}).withCidrBlock('10.0.1.0/24').dependsOn(vpc),
        );
        const sg = bp.add(SecurityGroup({id: 'sg'}).dependsOn(vpc));
        const ep = bp.add(VpcEndpoint({id: 'ep'}).dependsOn(vpc));
        const fn = bp.add(ServerlessFunction({id: 'fn'}));
        const gw = bp.add(ApiGateway({id: 'gw', deliveryModel: 'PaaS'}));
        bp.link(ep, subnet);
        bp.link(ep, sg);
        bp.link(gw, fn);
        bp.link(gw, ep);
        return {vpc, subnet, sg, ep, fn, gw};
      },
    }).toLiveSystem({
      name: 'apigw-vpce-links',
      environment,
      select: {
        vpc: AwsVpc({}),
        subnet: AwsSubnet({}),
        sg: AwsSecurityGroup({}),
        ep: AwsVpcEndpoint({}),
        fn: AwsLambda({}),
        gw: AwsApiGateway({}),
      },
    });

    expect(liveSystemProblems(ls)).toEqual([]);
  });

  it('accepts VirtualMachine linking to Unmanaged', () => {
    const ls = createFractal({
      id: 'vm-unmanaged',
      version,
      boundedContextId,
      blueprint: bp => {
        const vpc = bp.add(VirtualNetwork({id: 'vpc'}).withCidrBlock('10.0.0.0/16'));
        const subnet = bp.add(
          Subnet({id: 'subnet'}).withCidrBlock('10.0.1.0/24').dependsOn(vpc),
        );
        const vm = bp.add(VirtualMachine({id: 'vm'}).dependsOn(subnet));
        const ai = bp.add(Unmanaged({id: 'ai'}));
        bp.link(vm, ai, {envPrefix: 'OPENAI'});
        return {vpc, subnet, vm, ai};
      },
    }).toLiveSystem({
      name: 'vm-unmanaged',
      environment,
      select: {
        vpc: AwsVpc({}),
        subnet: AwsSubnet({}),
        vm: Ec2Instance({amiId: 'ami-1', instanceType: 't3.micro'}),
        ai: UnmanagedAi({endpoint: 'https://api.openai.com'}),
      },
    });

    expect(liveSystemProblems(ls)).toEqual([]);
  });

  it('rejects disallowed EncryptionKey -> SecretStore link', () => {
    expect(() =>
      createFractal({
        id: 'kms-to-secret',
        version,
        boundedContextId,
        blueprint: bp => {
          const kms = bp.add(EncryptionKey({id: 'kms'}));
          const secret = bp.add(SecretStore({id: 'secret'}));
          bp.link(kms, secret);
          return {kms, secret};
        },
      }),
    ).toThrow(
      /Component 'kms' \(Security\.PaaS\.EncryptionKey\) cannot link to 'secret' \(Security\.PaaS\.SecretStore\): 'Security\.PaaS\.EncryptionKey' does not accept any outbound links\./,
    );
  });

  it('rejects disallowed ContainerRegistry -> SecretStore, SecretStore -> ContainerRegistry, and VpcEndpoint -> VirtualNetwork links', () => {
    expect(() =>
      createFractal({
        id: 'reg-to-secret',
        version,
        boundedContextId,
        blueprint: bp => {
          const reg = bp.add(ContainerRegistry({id: 'reg'}));
          const secret = bp.add(SecretStore({id: 'secret'}));
          bp.link(reg, secret);
          return {reg, secret};
        },
      }),
    ).toThrow(/allowed link targets: Security\.PaaS\.EncryptionKey/);

    expect(() =>
      createFractal({
        id: 'secret-to-reg',
        version,
        boundedContextId,
        blueprint: bp => {
          const reg = bp.add(ContainerRegistry({id: 'reg'}));
          const secret = bp.add(SecretStore({id: 'secret'}));
          bp.link(secret, reg);
          return {reg, secret};
        },
      }),
    ).toThrow(/allowed link targets: Security\.PaaS\.EncryptionKey/);

    expect(() =>
      createFractal({
        id: 'ep-to-vpc',
        version,
        boundedContextId,
        blueprint: bp => {
          const vpc = bp.add(VirtualNetwork({id: 'vpc'}));
          const ep = bp.add(VpcEndpoint({id: 'ep'}).dependsOn(vpc));
          bp.link(ep, vpc);
          return {vpc, ep};
        },
      }),
    ).toThrow(
      /allowed link targets: NetworkAndCompute\.IaaS\.Subnet, NetworkAndCompute\.IaaS\.SecurityGroup/,
    );
  });

  it('rejects disallowed operation-authored ctx.link(...)', () => {
    const f = createFractal({
      id: 'op-bad-link',
      version,
      boundedContextId,
      blueprint: bp => ({
        kms: bp.add(EncryptionKey({id: 'kms'})),
        secret: bp.add(SecretStore({id: 'secret'})),
      }),
      operations: (s, ctx) => ({
        badLink: () => ctx.link(s.kms, s.secret),
      }),
    });
    expect(() => f.specialize().badLink()).toThrow(
      /Component 'kms' \(Security\.PaaS\.EncryptionKey\) cannot link to 'secret'/,
    );
  });

  it('rejects disallowed dependencies and links in liveSystemProblems for hand-crafted LiveSystems', () => {
    const valid = createFractal({
      id: 'hand-edit',
      version,
      boundedContextId,
      blueprint: bp => ({
        kms: bp.add(EncryptionKey({id: 'kms'})),
        secret: bp.add(SecretStore({id: 'secret'})),
      }),
    }).toLiveSystem({
      name: 'hand-edit',
      environment,
      select: {
        kms: AwsKmsKey({}),
        secret: AwsSecretsManagerSecret({}),
      },
    });

    const badDep: LiveSystem = {
      ...valid,
      components: valid.components.map(c =>
        c.id === 'secret' ? {...c, dependencies: ['kms']} : c,
      ),
    };
    expect(liveSystemProblems(badDep)).toEqual([
      expect.stringContaining(
        "Component 'secret' (Security.PaaS.SecretStore) cannot depend on 'kms'",
      ),
    ]);

    const badLink: LiveSystem = {
      ...valid,
      components: valid.components.map(c =>
        c.id === 'kms'
          ? {...c, links: [{componentId: 'secret', settings: {}}]}
          : c,
      ),
    };
    expect(liveSystemProblems(badLink)).toEqual([
      expect.stringContaining(
        "Component 'kms' (Security.PaaS.EncryptionKey) cannot link to 'secret'",
      ),
    ]);
  });

  it('skips constraint checks for custom offer types without a catalogue mapping', () => {
    const Custom = defineOffer<'Vendor.Custom', object>({
      satisfies: 'Vendor.Custom',
      offerType: 'Vendor.PaaS.CustomWidgetForConstraintTest',
      deliveryModel: 'PaaS',
    });
    const ls = createFractal({
      id: 'custom-widget',
      version,
      boundedContextId,
      blueprint: bp => ({
        kms: bp.add(EncryptionKey({id: 'kms'})),
        widget: bp.add(
          {
            state: {
              id: 'widget',
              component: 'Vendor.Custom',
              parameters: {},
              locked: new Set(),
              dependencies: ['kms'],
            },
          } as AnyNode,
        ),
      }),
    }).toLiveSystem({
      name: 'custom-widget',
      environment,
      select: {
        kms: AwsKmsKey({}),
        widget: Custom({}),
      },
    });
    expect(liveSystemProblems(ls)).toEqual([]);
  });
});
