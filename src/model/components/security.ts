/**
 * components/security.ts — Security domain Component factories (Level 1).
 *
 * Abstract, vendor-agnostic capability contracts:
 *   - Security.ServiceMesh
 *   - Security.IdentityProvider
 *   - Security.SecretStore
 *   - Security.EncryptionKey
 *
 * Each agnostic parameter is a typed `.withXxx()` guardrail setter (locks the
 * key at design time). Built exclusively on the LOCKED engine in ../core.
 */
import {
  ComponentNode,
  NodeState,
  newNode,
  guardrail,
  AnyNode,
  addDependency,
} from '../core';

// ── Security.ServiceMesh ─────────────────────────────────────────────────────
export type ServiceMeshNode<Id extends string = string> = ComponentNode<
  Id,
  'Security.ServiceMesh'
> & {
  withMtlsMode: (v: 'off' | 'permissive' | 'strict') => ServiceMeshNode<Id>;
  withAuthenticationMode: (v: string) => ServiceMeshNode<Id>;
  withTags: (v: Record<string, string>) => ServiceMeshNode<Id>;
  /**
   * Declare a structural dependency: e.g. the ContainerPlatform a self-hosted
   * offer is installed on, which its agent requires.
   */
  dependsOn: (other: AnyNode) => ServiceMeshNode<Id>;
};
const serviceMeshNode = <Id extends string>(
  s: NodeState,
): ServiceMeshNode<Id> => ({
  state: s,
  withMtlsMode: v => serviceMeshNode<Id>(guardrail(s, 'mtlsMode', v)),
  withAuthenticationMode: v =>
    serviceMeshNode<Id>(guardrail(s, 'authenticationMode', v)),
  withTags: v => serviceMeshNode<Id>(guardrail(s, 'tags', v)),
  dependsOn: other => serviceMeshNode<Id>(addDependency(s, other.state.id)),
});
export const ServiceMesh = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): ServiceMeshNode<Id> =>
  serviceMeshNode<Id>(newNode(cfg.id, 'Security.ServiceMesh', cfg.displayName));

// ── Security.IdentityProvider ────────────────────────────────────────────────
export type IdentityProviderNode<Id extends string = string> = ComponentNode<
  Id,
  'Security.IdentityProvider'
> & {
  withUserDirectoryName: (v: string) => IdentityProviderNode<Id>;
  withPasswordPolicy: (v: {minLength: number}) => IdentityProviderNode<Id>;
  withMfaConfiguration: (
    v: 'OFF' | 'OPTIONAL' | 'ON',
  ) => IdentityProviderNode<Id>;
  withSessionDuration: (v: number) => IdentityProviderNode<Id>;
  withTags: (v: Record<string, string>) => IdentityProviderNode<Id>;
  /**
   * Declare a structural dependency: e.g. the ContainerPlatform a self-hosted
   * offer is installed on, which its agent requires.
   */
  dependsOn: (other: AnyNode) => IdentityProviderNode<Id>;
};
const identityProviderNode = <Id extends string>(
  s: NodeState,
): IdentityProviderNode<Id> => ({
  state: s,
  withUserDirectoryName: v =>
    identityProviderNode<Id>(guardrail(s, 'userDirectoryName', v)),
  withPasswordPolicy: v =>
    identityProviderNode<Id>(guardrail(s, 'passwordPolicy', v)),
  withMfaConfiguration: v =>
    identityProviderNode<Id>(guardrail(s, 'mfaConfiguration', v)),
  withSessionDuration: v =>
    identityProviderNode<Id>(guardrail(s, 'sessionDuration', v)),
  withTags: v => identityProviderNode<Id>(guardrail(s, 'tags', v)),
  dependsOn: other =>
    identityProviderNode<Id>(addDependency(s, other.state.id)),
});
export const IdentityProvider = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): IdentityProviderNode<Id> =>
  identityProviderNode<Id>(
    newNode(cfg.id, 'Security.IdentityProvider', cfg.displayName),
  );

/**
 * Settings shape for a link from a consumer (a workload, a gateway, ...) to an
 * `Security.IdentityProvider`. Each such link provisions exactly ONE app client
 * on the identity provider, shaped by `clientType`:
 *   - `web`     confidential client (login flow, issues a secret)
 *   - `spa`     public single-page-app client (no secret)
 *   - `machine` client-credentials / resource-server client (no redirect)
 *
 * Carries only consumer-side, vendor-neutral knobs. Connection facts (issuer
 * URL, JWKS URI, the created client id/secret) are published by the identity
 * provider as output fields and injected into the consumer at reconciliation
 * time — they are never set on the link. Use with the generic `bp.link`:
 *
 *   bp.link(workload, idp, {clientType: 'web', redirectUris: ['https://app/cb']}
 *     satisfies IdentityProviderClientLink);
 */
export type IdentityProviderClientLink = {
  clientType: 'web' | 'spa' | 'machine';
  redirectUris?: string[];
  logoutUris?: string[];
  scopes?: string[];
};

// ── Security.SecretStore ─────────────────────────────────────────────────────
export type SecretStoreNode<Id extends string = string> = ComponentNode<
  Id,
  'Security.SecretStore'
> & {
  withRotationDays: (v: number) => SecretStoreNode<Id>;
  withRecoveryWindowDays: (v: number) => SecretStoreNode<Id>;
  withDescription: (v: string) => SecretStoreNode<Id>;
  withTags: (v: Record<string, string>) => SecretStoreNode<Id>;
  dependsOn: (other: AnyNode) => SecretStoreNode<Id>;
};
const secretStoreNode = <Id extends string>(
  s: NodeState,
): SecretStoreNode<Id> => ({
  state: s,
  withRotationDays: v => secretStoreNode<Id>(guardrail(s, 'rotationDays', v)),
  withRecoveryWindowDays: v =>
    secretStoreNode<Id>(guardrail(s, 'recoveryWindowDays', v)),
  withDescription: v => secretStoreNode<Id>(guardrail(s, 'description', v)),
  withTags: v => secretStoreNode<Id>(guardrail(s, 'tags', v)),
  dependsOn: other => secretStoreNode<Id>(addDependency(s, other.state.id)),
});
export const SecretStore = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): SecretStoreNode<Id> =>
  secretStoreNode<Id>(newNode(cfg.id, 'Security.SecretStore', cfg.displayName));

// ── Security.EncryptionKey ───────────────────────────────────────────────────
export type EncryptionKeyNode<Id extends string = string> = ComponentNode<
  Id,
  'Security.EncryptionKey'
> & {
  withKeyRotationEnabled: (v: boolean) => EncryptionKeyNode<Id>;
  withKeyUsage: (
    v: 'ENCRYPT_DECRYPT' | 'SIGN_VERIFY' | string,
  ) => EncryptionKeyNode<Id>;
  withDeletionWindowDays: (v: number) => EncryptionKeyNode<Id>;
  withDescription: (v: string) => EncryptionKeyNode<Id>;
  withTags: (v: Record<string, string>) => EncryptionKeyNode<Id>;
  dependsOn: (other: AnyNode) => EncryptionKeyNode<Id>;
};
const encryptionKeyNode = <Id extends string>(
  s: NodeState,
): EncryptionKeyNode<Id> => ({
  state: s,
  withKeyRotationEnabled: v =>
    encryptionKeyNode<Id>(guardrail(s, 'keyRotationEnabled', v)),
  withKeyUsage: v => encryptionKeyNode<Id>(guardrail(s, 'keyUsage', v)),
  withDeletionWindowDays: v =>
    encryptionKeyNode<Id>(guardrail(s, 'deletionWindowDays', v)),
  withDescription: v => encryptionKeyNode<Id>(guardrail(s, 'description', v)),
  withTags: v => encryptionKeyNode<Id>(guardrail(s, 'tags', v)),
  dependsOn: other => encryptionKeyNode<Id>(addDependency(s, other.state.id)),
});
export const EncryptionKey = <const Id extends string>(cfg: {
  id: Id;
  displayName?: string;
}): EncryptionKeyNode<Id> =>
  encryptionKeyNode<Id>(
    newNode(cfg.id, 'Security.EncryptionKey', cfg.displayName),
  );
