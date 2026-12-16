import type {FederatedTokenProvider} from './federated_token_provider';
import type {
  AwsCredentials,
  AzureCredentials,
  GcpCredentials,
  ProviderCredentials,
} from './types';

/**
 * The credentials `providerCredentials` accepts as an object: a
 * {@link ProviderCredentials} in which each federated token (`aws.webIdentityToken`,
 * `azure.federatedToken`, `gcp.federatedToken`) may also be a
 * {@link FederatedTokenProvider}, called right before each request that carries
 * the token. {@link ProviderCredentials} itself, and the types inside it, keep
 * plain string tokens: they are what a resolver returns and what is sent.
 */
export type ProviderCredentialsInput = Omit<
  ProviderCredentials,
  'aws' | 'azure' | 'gcp'
> & {
  aws?:
    | AwsCredentials
    | {roleArn: string; webIdentityToken: FederatedTokenProvider};
  azure?:
    | AzureCredentials
    | {clientId: string; federatedToken: FederatedTokenProvider};
  gcp?:
    | GcpCredentials
    | {
        serviceAccountEmail: string;
        workloadIdentityProvider: string;
        federatedToken: FederatedTokenProvider;
      };
};
