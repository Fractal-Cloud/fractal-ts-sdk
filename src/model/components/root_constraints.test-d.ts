/**
 * root_constraints.test-d.ts — compile-time guarantees on root builders and
 * narrowed `dependsOn` signatures.
 */
import {ApiGateway} from './api_management';
import {
  SecurityGroup,
  Subnet,
  VirtualNetwork,
  VpcEndpoint,
} from './network_and_compute';
import {EncryptionKey, SecretStore} from './security';
import {ContainerRegistry} from './storage';

const reg = ContainerRegistry({id: 'reg'});
const secret = SecretStore({id: 'secret'});
const kms = EncryptionKey({id: 'kms'});
const paasGw = ApiGateway({id: 'gw', deliveryModel: 'PaaS'});
const vpc = VirtualNetwork({id: 'vpc'});
const subnet = Subnet({id: 'subnet'}).dependsOn(vpc);
const sg = SecurityGroup({id: 'sg'}).dependsOn(vpc);
const ep = VpcEndpoint({id: 'ep'}).dependsOn(vpc);

// @ts-expect-error ContainerRegistry is a root component with no dependsOn
export const badReg = reg.dependsOn(kms);
// @ts-expect-error SecretStore is a root component with no dependsOn
export const badSecret = secret.dependsOn(kms);
// @ts-expect-error EncryptionKey is a root component with no dependsOn
export const badKms = kms.dependsOn(secret);
// @ts-expect-error explicit PaaS ApiGateway is a root component with no dependsOn
export const badPaasGw = paasGw.dependsOn(vpc);
// @ts-expect-error VpcEndpoint only accepts VirtualNetwork as its parent dependency
export const badEpSubnet = ep.dependsOn(subnet);
// @ts-expect-error VpcEndpoint only accepts VirtualNetwork as its parent dependency
export const badEpSg = ep.dependsOn(sg);
