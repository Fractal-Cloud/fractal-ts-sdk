/**
 * environment/federated_token_provider.ts — a function that mints a federated
 * (OIDC) token on demand.
 *
 * Accepted wherever a cloud-agent credential takes a federated token
 * (`azure.federatedToken`, `gcp.federatedToken`, `aws.webIdentityToken`) in
 * place of the token string itself. The SDK calls it right before each request
 * that carries the token (every agent `initialize`, every agent update), so each
 * request gets a fresh token. A static string is minted once and reused, and a
 * CI OIDC token lives only minutes (GitHub Actions: about five), while a deploy
 * that waits on the management initialization reaches the operational one much
 * later: by then a static token has expired (Azure refuses it with
 * AADSTS700024).
 *
 * It may be sync or async, and must return a non-empty string. If it throws,
 * the operation fails with an error that names the provider and the environment.
 */
export type FederatedTokenProvider = () => string | Promise<string>;
