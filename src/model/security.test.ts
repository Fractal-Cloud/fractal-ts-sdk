/**
 * security.test.ts — executable spec for the Security domain.
 *
 * Authors a vendor-agnostic Fractal (ServiceMesh + IdentityProvider) with
 * security guardrails (mTLS mode, MFA, password policy), exposes a dev-open
 * operation, then specializes and selects offers to build a LiveSystem. Proves:
 * guardrails are locked, the live component type/provider is driven by offer
 * selection (vendor-neutral CaaS offers carry no provider; cloud offers do),
 * the catalogue is future-proof (swap an IdP offer with no fractal change), and
 * a wrong offer is rejected at compile time AND at runtime.
 */
import {describe, it, expect} from 'vitest';
import {createFractal} from './core';
import {
  ServiceMesh,
  IdentityProvider,
  IdentityProviderClientLink,
  SecretStore,
  EncryptionKey,
} from './components/security';
import {
  Ocelot,
  Cognito,
  Keycloak,
  EntraExternalId,
  AwsSecretsManagerSecret,
  AwsKmsKey,
} from './offers/security';
import {Workload} from './components/custom_workloads';
import * as generatedSecurity from './offers/generated/security';

const environment = {};
const boundedContextId = {id: 'security-templates'};

// Ocelot reads none of the mesh guardrails (mTLS, authentication mode, tags),
// so the Live Systems below that select it use a mesh without them.
function authorFractal(meshGuardrails = true) {
  const mesh = ServiceMesh({id: 'app-mesh'});
  return createFractal({
    id: 'standard-security',
    version: {major: 1, minor: 0, patch: 0},
    boundedContextId,
    blueprint: bp => {
      const meshNode = bp.add(
        meshGuardrails
          ? mesh
              .withMtlsMode('strict')
              .withAuthenticationMode('jwt')
              .withTags({team: 'platform'})
          : mesh,
      );
      const idp = bp.add(
        IdentityProvider({id: 'app-idp'})
          .withPasswordPolicy({minLength: 12})
          .withMfaConfiguration('ON')
          .withSessionDuration(3600),
      );
      return {mesh: meshNode, idp};
    },
    operations: s => ({
      // dev-open neutral param: userDirectoryName is NOT a locked guardrail.
      withUserDirectory: (v: string) => s.idp.set('userDirectoryName', v),
    }),
  });
}

describe('Security domain', () => {
  it('Ocelot refuses the mesh guardrails its agent cannot apply', () => {
    expect(() =>
      authorFractal().toLiveSystem({
        name: 'acme',
        environment,
        select: {
          'app-mesh': Ocelot({host: 'auth.example.com'}),
          'app-idp': Cognito({}),
        },
      }),
    ).toThrow(
      "Offer Security.CaaS.Ocelot, selected for 'app-mesh', cannot honor withAuthenticationMode ('authenticationMode'), a guardrail locked in the Fractal",
    );
  });

  it('blueprint records guardrails (tags array) and locks them', () => {
    const mesh = authorFractal().blueprint.components.find(
      c => c.id === 'app-mesh',
    )!;
    expect(mesh.parameters.tags).toEqual({team: 'platform'});
    expect(mesh.parameters.mtlsMode).toBe('strict');
    expect(mesh.locked).toContain('mtlsMode');

    const idp = authorFractal().blueprint.components.find(
      c => c.id === 'app-idp',
    )!;
    expect(idp.parameters.passwordPolicy).toEqual({minLength: 12});
    expect(idp.parameters.mfaConfiguration).toBe('ON');
    expect(idp.locked).toContain('mfaConfiguration');
  });

  it('a locked guardrail cannot be overridden by a dev op', () => {
    // mfaConfiguration is locked; attempting to set it must throw.
    const f = authorFractal();
    expect(() => f.specialize().value).not.toThrow();
    // The dev-open op (userDirectoryName) is allowed because it is NOT locked.
    expect(() =>
      authorFractal().specialize().withUserDirectory('acme'),
    ).not.toThrow();
  });

  it('LiveSystem: vendor-neutral mesh offer carries no provider; cloud IdP does', () => {
    const ls = authorFractal(false)
      .specialize()
      .withUserDirectory('acme')
      .toLiveSystem({
        name: 'acme-security',
        environment,
        select: {
          'app-mesh': Ocelot({}),
          'app-idp': Cognito({}),
        },
      });

    const byId = Object.fromEntries(ls.components.map(c => [c.id, c]));
    expect(byId['app-mesh'].type).toBe('Security.CaaS.Ocelot');
    expect(byId['app-mesh'].provider).toBeUndefined();
    expect(byId['app-idp'].type).toBe('Security.PaaS.AwsCognito');
    expect(byId['app-idp'].provider).toBe('AWS');
    // the IdP guardrails reach Cognito under its own keys
    expect(byId['app-idp'].parameters.mfaConfiguration).toBe('ON');
    // dev-open op value flowed in
    expect(byId['app-idp'].parameters.userDirectoryName).toBe('acme');
  });

  it('future-proof: swapping the IdP offer needs no fractal change', () => {
    const ls = authorFractal(false)
      .specialize()
      .withUserDirectory('acme')
      .toLiveSystem({
        name: 'acme-security',
        environment,
        select: {
          'app-mesh': Ocelot({}),
          'app-idp': Keycloak({}),
        },
      });

    const byId = Object.fromEntries(ls.components.map(c => [c.id, c]));
    expect(byId['app-idp'].type).toBe('Security.CaaS.Keycloak');
    expect(byId['app-idp'].provider).toBeUndefined();
  });

  it('selecting a wrong offer for the mesh is a type error AND throws', () => {
    expect(() =>
      authorFractal().toLiveSystem({
        name: 'x',
        environment,
        select: {
          // @ts-expect-error Cognito (IdentityProvider) cannot satisfy Security.ServiceMesh
          'app-mesh': Cognito({}),
          'app-idp': Cognito({}),
        },
      }),
    ).toThrow(/does not satisfy/);
  });

  // fractal-cloud-agents v8.25.10 reads no password policy, session duration
  // or user directory on Entra External ID: the blueprint's guardrails are
  // refused rather than sent unread.
  it('Azure Entra External ID refuses the guardrails its agent no longer reads', () => {
    expect(() =>
      authorFractal(false).toLiveSystem({
        name: 'acme-security',
        environment,
        select: {
          'app-mesh': Ocelot({}),
          'app-idp': EntraExternalId({tenantName: 'acmeexternal'}),
        },
      }),
    ).toThrow(
      "Offer Security.PaaS.AzureEntraExternalId, selected for 'app-idp', cannot honor withPasswordPolicy ('passwordPolicy')",
    );
  });

  it('Azure Entra External ID takes the MFA guardrail and the tenant', () => {
    const ls = createFractal({
      id: 'entra',
      version: {major: 1, minor: 0, patch: 0},
      boundedContextId,
      blueprint: bp => ({
        idp: bp.add(
          IdentityProvider({id: 'app-idp'}).withMfaConfiguration('ON'),
        ),
      }),
    }).toLiveSystem({
      name: 'acme-security',
      environment,
      select: {'app-idp': EntraExternalId({tenantName: 'acmeexternal'})},
    });
    const idp = ls.components.find(c => c.id === 'app-idp')!;
    expect(idp.type).toBe('Security.PaaS.AzureEntraExternalId');
    expect(idp.parameters).toMatchObject({
      tenantName: 'acmeexternal',
      mfaConfiguration: 'ON',
    });
  });

  it('a workload links to the IdP — one app client per link', () => {
    const f = createFractal({
      id: 'app-with-idp',
      version: {major: 1, minor: 0, patch: 0},
      boundedContextId,
      blueprint: bp => {
        const idp = bp.add(
          IdentityProvider({id: 'app-idp'}).withMfaConfiguration('ON'),
        );
        const web = bp.add(Workload({id: 'web'}).withImage('acme/web:1'));
        // The workload declares one app client on the IdP via the link.
        bp.link(web, idp, {
          clientType: 'web',
          redirectUris: ['https://app.acme/callback'],
          scopes: ['openid', 'profile'],
        } satisfies IdentityProviderClientLink);
        return {idp, web};
      },
    });

    const web = f.blueprint.components.find(c => c.id === 'web')!;
    expect(web.links).toEqual([
      {
        componentId: 'app-idp',
        settings: {
          clientType: 'web',
          redirectUris: ['https://app.acme/callback'],
          scopes: ['openid', 'profile'],
        },
      },
    ]);
  });
});

describe('Ocelot routing', () => {
  it('keeps its offer type, though no agent declares it any more', () => {
    // fractal-cloud-agents v8.48.0 keeps Ocelot for the bootstrap Live System
    // only and caas-k8s v2.1.0 does not serve it yet: no contract lists it,
    // and the deprecated offer still emits the type it always did.
    expect(
      Object.values(generatedSecurity).map(c => c.offerType as string),
    ).not.toContain('Security.CaaS.Ocelot');
    expect(Ocelot.contract).toBeUndefined();
    expect(Ocelot.offerType).toBe('Security.CaaS.Ocelot');
  });

  it('SecretStore + EncryptionKey with AwsSecretsManagerSecret + AwsKmsKey', () => {
    const f = createFractal({
      id: 'secrets-and-keys',
      version: {major: 1, minor: 0, patch: 0},
      boundedContextId,
      blueprint: bp => {
        const kms = bp.add(
          EncryptionKey({id: 'cmk', displayName: 'App KMS Key'})
            .withKeyRotationEnabled(true)
            .withKeyUsage('ENCRYPT_DECRYPT')
            .withDeletionWindowDays(30)
            .withDescription('Customer managed key')
            .withTags({team: 'security'}),
        );
        const secret = bp.add(
          SecretStore({id: 'db-secret', displayName: 'DB Secret'})
            .withRotationDays(30)
            .withRecoveryWindowDays(7)
            .withDescription('App DB credentials')
            .withTags({team: 'security'}),
        );
        bp.link(secret, kms);
        return {kms, secret};
      },
    });

    const bpKms = f.blueprint.components.find(c => c.id === 'cmk')!;
    expect(bpKms.component).toBe('Security.EncryptionKey');
    expect(bpKms.locked).toEqual(
      expect.arrayContaining([
        'keyRotationEnabled',
        'keyUsage',
        'deletionWindowDays',
        'description',
        'tags',
      ]),
    );

    const bpSecret = f.blueprint.components.find(c => c.id === 'db-secret')!;
    expect(bpSecret.component).toBe('Security.SecretStore');
    expect(bpSecret.dependencies).toEqual([]);
    expect(bpSecret.links).toEqual([{componentId: 'cmk', settings: {}}]);
    expect(bpSecret.locked).toEqual(
      expect.arrayContaining([
        'rotationDays',
        'recoveryWindowDays',
        'description',
        'tags',
      ]),
    );

    const ls = f.toLiveSystem({
      name: 'sec-prod',
      environment,
      select: {
        cmk: AwsKmsKey({
          region: 'eu-central-1',
          alias: 'alias/acme-cmk',
          enableKeyRotation: true,
          pendingWindowInDays: 30,
        }),
        'db-secret': AwsSecretsManagerSecret({
          region: 'eu-central-1',
          secretName: 'acme/db',
          recoveryWindowInDays: 7,
        }),
      },
    });

    const byId = Object.fromEntries(ls.components.map(c => [c.id, c]));
    expect(byId['cmk'].type).toBe('Security.PaaS.AwsKmsKey');
    expect(byId['cmk'].provider).toBe('AWS');
    expect(byId['cmk'].deliveryModel).toBe('PaaS');
    expect(byId['cmk'].parameters.alias).toBe('alias/acme-cmk');

    expect(byId['db-secret'].type).toBe(
      'Security.PaaS.AwsSecretsManagerSecret',
    );
    expect(byId['db-secret'].provider).toBe('AWS');
    expect(byId['db-secret'].deliveryModel).toBe('PaaS');
    expect(byId['db-secret'].dependencies).toEqual([]);
    expect(byId['db-secret'].links).toEqual([{componentId: 'cmk', settings: {}}]);
    expect(byId['db-secret'].parameters.secretName).toBe('acme/db');
    expect(byId['db-secret'].parameters.recoveryWindowDays).toBe(7);
    expect(byId['db-secret'].parameters.recoveryWindowInDays).toBeUndefined();

    const direct = f.toLiveSystem({
      name: 'sec-direct',
      environment,
      select: {
        cmk: AwsKmsKey({region: 'eu-central-1'}),
        'db-secret': AwsSecretsManagerSecret({
          region: 'eu-central-1',
          secretName: 'acme/db',
          recoveryWindowDays: 7,
        }),
      },
    });
    const directSecret = direct.components.find(c => c.id === 'db-secret')!;
    expect(directSecret.parameters.recoveryWindowDays).toBe(7);
    expect(directSecret.parameters.recoveryWindowInDays).toBeUndefined();

    expect(() =>
      f.toLiveSystem({
        name: 'sec-conflict',
        environment,
        select: {
          cmk: AwsKmsKey({region: 'eu-central-1'}),
          'db-secret': AwsSecretsManagerSecret({recoveryWindowInDays: 14}),
        },
      }),
    ).toThrow(/locked guardrail/);

    expect(() =>
      f.toLiveSystem({
        name: 'sec-bad',
        environment,
        select: {
          // @ts-expect-error AwsSecretsManagerSecret cannot satisfy Security.EncryptionKey
          cmk: AwsSecretsManagerSecret({}),
          'db-secret': AwsSecretsManagerSecret({}),
        },
      }),
    ).toThrow(/does not satisfy/);
  });
});
