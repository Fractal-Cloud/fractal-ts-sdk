// infra.ts — a whole Fractal project in one file.
//
//   npx @fractal_cloud/sdk validate infra.ts --offline   # local checks, no account needed
//   npx @fractal_cloud/sdk plan infra.ts --env dev
//   npx @fractal_cloud/sdk deploy infra.ts --env dev
//
// No package.json, tsconfig, compile step or `npm install`: Node.js 22.18+ runs
// this file as is, and `@fractal_cloud/sdk` resolves from the runner. Credentials
// come from FRACTAL_CLIENT_ID and FRACTAL_CLIENT_SECRET.
import {
  AwsSecurityGroup,
  AwsSubnet,
  AwsVpc,
  Ec2Instance,
  SecurityGroup,
  Subnet,
  VirtualMachine,
  VirtualNetwork,
  createFractal,
} from '@fractal_cloud/sdk';
import {defineDeployment} from '@fractal_cloud/sdk/deployment';

// Your Fractal Cloud account (Personal) or organization (Organizational) id.
const owner = {
  ownerType: 'Personal',
  ownerId: '00000000-0000-0000-0000-000000000000',
};

// The blueprint: vendor-neutral components, their guardrails and links.
const fractal = createFractal({
  id: 'one-file-web',
  version: {major: 1, minor: 0, patch: 0},
  boundedContextId: {...owner, name: 'my-team'},
  blueprint: bp => {
    const network = bp.add(
      VirtualNetwork({id: 'main-network'}).withCidrBlock('10.0.0.0/16'),
    );
    const subnet = bp.add(
      Subnet({id: 'app-subnet'}).withCidrBlock('10.0.1.0/24').dependsOn(network),
    );
    const firewall = bp.add(
      SecurityGroup({id: 'web-sg'})
        .withIngressRules([
          {protocol: 'tcp', fromPort: 443, sourceCidr: '0.0.0.0/0'},
        ])
        .dependsOn(network),
    );
    const web = bp.add(
      VirtualMachine({id: 'web-server'}).dependsOn(subnet).dependsOn(firewall),
    );
    return {network, subnet, firewall, web};
  },
});

// The deployment: one offer per component, and the environment to deploy to
// (`--env` overrides its name).
export default defineDeployment({
  fractal,
  liveSystem: fractal.toLiveSystem({
    name: 'one-file-web-dev',
    environment: {...owner, name: 'dev'},
    select: {
      'main-network': AwsVpc({}),
      'app-subnet': AwsSubnet({}),
      'web-sg': AwsSecurityGroup({}),
      'web-server': Ec2Instance({
        amiId: 'ami-0c55b159cbfafe1f0',
        instanceType: 't3.micro',
      }),
    },
  }),
});
