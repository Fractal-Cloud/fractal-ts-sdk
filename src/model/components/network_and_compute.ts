/**
 * components/network_and_compute.ts — NetworkAndCompute Component factories.
 *
 * Each agnostic blueprint parameter is a typed `.withXxx()` guardrail setter
 * (locked at design time). Components that can sit under another expose
 * `dependsOn(other)` to declare a structural dependency. Vendor knobs do NOT
 * live here — they belong on Offers (see offers/network_and_compute.ts).
 */
import {
  ComponentNode,
  NodeState,
  AnyNode,
  newNode,
  guardrail,
  addDependency,
} from '../core';
import type {LoadBalancerScheme} from './load_balancer_scheme';
import type {VmSize} from './vm_size';

// ── Shared value types ───────────────────────────────────────────────────────
export type Rule = {
  protocol?: string;
  fromPort: number;
  toPort?: number;
  sourceCidr?: string;
};
export type NodePool = {
  name: string;
  minNodeCount?: number;
  maxNodeCount?: number;
  autoscalingEnabled?: boolean;
};

// ── VirtualNetwork ───────────────────────────────────────────────────────────
export type VirtualNetworkNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.VirtualNetwork'
> & {
  withCidrBlock: (v: string) => VirtualNetworkNode<Id>;
  withTags: (v: Record<string, string>) => VirtualNetworkNode<Id>;
};
const virtualNetworkNode = <Id extends string>(
  s: NodeState,
): VirtualNetworkNode<Id> => ({
  state: s,
  withCidrBlock: v => virtualNetworkNode<Id>(guardrail(s, 'cidrBlock', v)),
  withTags: v => virtualNetworkNode<Id>(guardrail(s, 'tags', v)),
});
export const VirtualNetwork = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): VirtualNetworkNode<Id> =>
  virtualNetworkNode<Id>(
    newNode(cfg.id, 'NetworkAndCompute.VirtualNetwork', cfg.displayName),
  );

// ── Subnet ───────────────────────────────────────────────────────────────────
export type SubnetNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.Subnet'
> & {
  withCidrBlock: (v: string) => SubnetNode<Id>;
  dependsOn: (other: VirtualNetworkNode) => SubnetNode<Id>;
};
const subnetNode = <Id extends string>(s: NodeState): SubnetNode<Id> => ({
  state: s,
  withCidrBlock: v => subnetNode<Id>(guardrail(s, 'cidrBlock', v)),
  dependsOn: other => subnetNode<Id>(addDependency(s, other.state.id)),
});
export const Subnet = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): SubnetNode<Id> =>
  subnetNode<Id>(newNode(cfg.id, 'NetworkAndCompute.Subnet', cfg.displayName));

// ── SecurityGroup ────────────────────────────────────────────────────────────
export type SecurityGroupNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.SecurityGroup'
> & {
  withIngressRules: (v: Rule[]) => SecurityGroupNode<Id>;
  withEgressRules: (v: Rule[]) => SecurityGroupNode<Id>;
  dependsOn: (other: VirtualNetworkNode) => SecurityGroupNode<Id>;
};
const securityGroupNode = <Id extends string>(
  s: NodeState,
): SecurityGroupNode<Id> => ({
  state: s,
  withIngressRules: v => securityGroupNode<Id>(guardrail(s, 'ingressRules', v)),
  withEgressRules: v => securityGroupNode<Id>(guardrail(s, 'egressRules', v)),
  dependsOn: other => securityGroupNode<Id>(addDependency(s, other.state.id)),
});
export const SecurityGroup = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): SecurityGroupNode<Id> =>
  securityGroupNode<Id>(
    newNode(cfg.id, 'NetworkAndCompute.SecurityGroup', cfg.displayName),
  );

// ── VirtualMachine ───────────────────────────────────────────────────────────
export type VirtualMachineNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.VirtualMachine'
> & {
  withOsType: (v: 'linux' | 'windows') => VirtualMachineNode<Id>;
  /**
   * A neutral size (`small`, `medium`, `large`, `xlarge`; see `VmSize`), which
   * each VM offer maps to its own machine type, or a vendor machine type name,
   * which only that vendor's offer accepts.
   */
  withSize: (v: VmSize | (string & {})) => VirtualMachineNode<Id>;
  withTags: (v: Record<string, string>) => VirtualMachineNode<Id>;
  /**
   * OpenSSH public key material (e.g. `ssh-ed25519 AAAA...`) to authorize on the VM. Optional:
   * when omitted, the agent generates an ed25519 key pair and stores the private half in the
   * environment's secret store (the public key + secret name are published as output fields).
   */
  withPublicSSHKey: (v: string) => VirtualMachineNode<Id>;
  dependsOn: (other: AnyNode) => VirtualMachineNode<Id>;
};
const virtualMachineNode = <Id extends string>(
  s: NodeState,
): VirtualMachineNode<Id> => ({
  state: s,
  withOsType: v => virtualMachineNode<Id>(guardrail(s, 'osType', v)),
  withSize: v => virtualMachineNode<Id>(guardrail(s, 'size', v)),
  withTags: v => virtualMachineNode<Id>(guardrail(s, 'tags', v)),
  withPublicSSHKey: v =>
    virtualMachineNode<Id>(guardrail(s, 'publicSSHKey', v)),
  dependsOn: other => virtualMachineNode<Id>(addDependency(s, other.state.id)),
});
export const VirtualMachine = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): VirtualMachineNode<Id> =>
  virtualMachineNode<Id>(
    newNode(cfg.id, 'NetworkAndCompute.VirtualMachine', cfg.displayName),
  );

// ── ContainerPlatform ────────────────────────────────────────────────────────
export type ContainerPlatformNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.ContainerPlatform'
> & {
  withNodePools: (v: NodePool[]) => ContainerPlatformNode<Id>;
  withKubernetesVersion: (v: string) => ContainerPlatformNode<Id>;
  withNetworkPolicyProvider: (v: string) => ContainerPlatformNode<Id>;
  dependsOn: (other: AnyNode) => ContainerPlatformNode<Id>;
};
const containerPlatformNode = <Id extends string>(
  s: NodeState,
): ContainerPlatformNode<Id> => ({
  state: s,
  withNodePools: v => containerPlatformNode<Id>(guardrail(s, 'nodePools', v)),
  withKubernetesVersion: v =>
    containerPlatformNode<Id>(guardrail(s, 'kubernetesVersion', v)),
  withNetworkPolicyProvider: v =>
    containerPlatformNode<Id>(guardrail(s, 'networkPolicyProvider', v)),
  dependsOn: other =>
    containerPlatformNode<Id>(addDependency(s, other.state.id)),
});
export const ContainerPlatform = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): ContainerPlatformNode<Id> =>
  containerPlatformNode<Id>(
    newNode(cfg.id, 'NetworkAndCompute.ContainerPlatform', cfg.displayName),
  );

// ── LoadBalancer ─────────────────────────────────────────────────────────────
export type LoadBalancerNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.LoadBalancer'
> & {
  /**
   * Whether the load balancer is reachable only from inside the network or from
   * the internet. Each offer translates it for its agent (AWS / Azure
   * `lbScheme` as given, GCP `lbScheme` `INTERNAL` / `EXTERNAL`). Unset, the
   * agent's default applies.
   */
  withScheme: (v: LoadBalancerScheme) => LoadBalancerNode<Id>;
  dependsOn: (other: AnyNode) => LoadBalancerNode<Id>;
};
const loadBalancerNode = <Id extends string>(
  s: NodeState,
): LoadBalancerNode<Id> => ({
  state: s,
  withScheme: v => loadBalancerNode<Id>(guardrail(s, 'scheme', v)),
  dependsOn: other => loadBalancerNode<Id>(addDependency(s, other.state.id)),
});
/**
 * A load balancer is placed only in the subnets it declares:
 * `LoadBalancer({id: 'edge-lb', subnets: [publicSubnet]})`. Whether it needs
 * any depends on the offer selected for it, so the offer checks them: the
 * cloud load balancers (`AwsLb`, `AzureLb`, `GcpGlb`) and an `OpenshiftService`
 * of type `LoadBalancer` refuse a Live System without one; an OpenShift
 * ClusterIP or NodePort Service, which takes no address, refuses one.
 */
export const LoadBalancer = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
  subnets?: readonly SubnetNode[];
}): LoadBalancerNode<Id> =>
  loadBalancerNode<Id>(
    (cfg.subnets ?? []).reduce(
      (state, subnet) => addDependency(state, subnet.state.id),
      newNode(cfg.id, 'NetworkAndCompute.LoadBalancer', cfg.displayName),
    ),
  );

// ── VpcEndpoint ──────────────────────────────────────────────────────────────
export type VpcEndpointNode<Id extends string = string> = ComponentNode<
  Id,
  'NetworkAndCompute.VpcEndpoint'
> & {
  withServiceName: (v: string) => VpcEndpointNode<Id>;
  withEndpointType: (v: string) => VpcEndpointNode<Id>;
  withPrivateDnsEnabled: (v: boolean) => VpcEndpointNode<Id>;
  withTags: (v: Record<string, string>) => VpcEndpointNode<Id>;
  dependsOn: (other: VirtualNetworkNode) => VpcEndpointNode<Id>;
};
const vpcEndpointNode = <Id extends string>(
  s: NodeState,
): VpcEndpointNode<Id> => ({
  state: s,
  withServiceName: v => vpcEndpointNode<Id>(guardrail(s, 'serviceName', v)),
  withEndpointType: v => vpcEndpointNode<Id>(guardrail(s, 'endpointType', v)),
  withPrivateDnsEnabled: v =>
    vpcEndpointNode<Id>(guardrail(s, 'privateDnsEnabled', v)),
  withTags: v => vpcEndpointNode<Id>(guardrail(s, 'tags', v)),
  dependsOn: other => vpcEndpointNode<Id>(addDependency(s, other.state.id)),
});
export const VpcEndpoint = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): VpcEndpointNode<Id> =>
  vpcEndpointNode<Id>(
    newNode(cfg.id, 'NetworkAndCompute.VpcEndpoint', cfg.displayName),
  );
