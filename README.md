# Fractal Cloud TypeScript SDK

[![NPM Version][npm-image]][npm-url]
[![build status][build-image]][build-url]
[![codecov][codecov-image]][codecov-url]
[![license][license-image]](LICENSE)
[![Known Vulnerabilities][snyk-image]][snyk-url]
[![TypeScript Style Guide][gts-image]][gts-url]

## Overview

The Fractal Cloud TypeScript SDK lets platform engineers and application developers define cloud-agnostic infrastructure blueprints in TypeScript and deploy them to any supported cloud provider.

Infrastructure is modelled as reusable architectural building blocks — **Fractals** — that can be validated, governed, and evolved over time. A **Live System** is produced by selecting, per component, a concrete **Offer** from the catalogue — without ever touching vendor-specific tooling or DSLs.

## Why Fractal

Traditional Infrastructure as Code forces a choice between flexibility and control:

- Tightly coupled to a specific cloud vendor
- String-heavy DSLs with no type safety
- Hard to govern at scale
- Focused on raw resources rather than architecture

Fractal Cloud takes a different approach: define infrastructure as **architecture**, stay cloud-agnostic by design, and let the Fractal Automation Engine handle provisioning and drift reconciliation.

## Core concepts

### Fractal (Blueprint)

A Fractal is a governed, reusable infrastructure pattern. It references **abstract Components only** — never offers or vendors — and declares their structure (dependencies and links) and their **guardrails** (locked parameters). Adding a vendor never requires editing an existing Fractal.

### Live System

A Live System is a running instance of a Fractal. It is built by **per-component offer selection**: each abstract Component is mapped to one concrete provider-specific **Offer** that carries the vendor parameters the Automation Engine needs. There is no global provider — mixed-vendor live systems are normal. There are no state files; the cloud is the source of truth.

### The Catalogue — three levels

```
Level 1 — COMPONENT   {domain}.{name}                  e.g. Storage.ObjectStorage
                      Abstract capability contract. Referenced by blueprints. Never provisioned.

Level 2 — SERVICE     {domain}.{deliveryModel}.{name}   delivery-model contract. Never provisioned.

Level 3 — OFFER       {domain}.{deliveryModel}.{name} + a provider
                      Concrete, vendor-specific. The only level that maps to real infra.
```

A blueprint references a Component (`Storage.ObjectStorage`); a Live System selects any Offer that `satisfies` it (`AwsS3`, `AzureBlob`, `GcsBucket`, `MinIO`, …). Selection is **compile-checked**: an offer that does not satisfy a slot's Component is a type error (and is also rejected at runtime).

**A component has a delivery model, and an offer must match it.** The platform catalogue keeps one component per delivery model, each with its own services and offers: `BigData.PaaS.ComputeCluster` (Databricks) and `BigData.CaaS.ComputeCluster` (Spark on Kubernetes) are different components. Where a component has more than one, state the model on the factory (`ComputeCluster({id: 'c', deliveryModel: 'CaaS'})`); unstated it is the component's default (BigData, storage, messaging and API gateway `PaaS`; `Workload` `CaaS`). The blueprint is published as the catalogue component of that model, and `toLiveSystem` refuses an offer of another model. A few offers sit on a component of another model because the catalogue has none of theirs (see `DELIVERY_MODEL_EXEMPT_OFFERS`).

`provider` is a **vendor** axis (`AWS | Azure | GCP | OCI | Hetzner | Aruba | RedHat | VMware`). `IaaS | PaaS | CaaS | SaaS | FaaS` is the separate `deliveryModel` axis. Vendor-neutral self-hosted offers (e.g. `Kafka`, `KubePrometheusStack`, `MinIO` on any cluster) omit `provider`.

### Guardrails vs operations

| Surface | Who sets it | When | Effect |
|---|---|---|---|
| **Guardrail** — `.withXxx()` on a Component, at design time | The architect, inside `createFractal` | Authoring | Sets a neutral parameter and **locks** it. Devs cannot override; a later write throws. |
| **Operation** — a verb on the Fractal `operations` interface | The consuming dev, via `.specialize()` | Specialization | Application-level intent (`withCollation`, `withDatabases`, `withRoutes`). Writes open params or adds child components. Never a pass-through infra knob. |
| **Vendor config** — an Offer's config object | The dev, at offer selection | Live System | Vendor-only knobs (`bucketRegion`, `amiId`, `resourceGroup`, …). |

## Installation

```bash
npm install @fractal_cloud/sdk
```

[Package page](https://www.npmjs.com/package/@fractal_cloud/sdk) · [Source repository](https://github.com/Fractal-Cloud/fractal-ts-sdk)

Requires Node.js 18+ and TypeScript 5+.

> [!IMPORTANT]
> **Upgrading from 2.4.4 or earlier and using `AzureServiceBus`?** 2.4.5 changed the
> default Service Bus namespace SKU from the agent's Basic to `Standard`. Deploying
> an existing Basic namespace on 2.4.5 or later **deletes that namespace** and
> everything in it, because the agent has no in-place SKU update path. Pin
> `skuTier: 'Basic'` to keep it. Full detail in
> [`CHANGELOG.md`](./CHANGELOG.md) (shipped inside the package) and under
> [Service Bus namespace SKU](#service-bus-namespace-sku-skutier).

## Quick start

The following defines a cloud-agnostic blueprint (a VPC, a subnet, a security group, two VMs, and a container platform), then specializes it and selects AWS offers to build and deploy a Live System.

### 1. Author the Fractal (`fractal.ts`)

```typescript
import {
  createFractal,
  VirtualNetwork, Subnet, SecurityGroup, VirtualMachine, ContainerPlatform,
} from '@fractal_cloud/sdk';

const boundedContextId = {
  ownerType: 'Personal',
  ownerId: process.env['OWNER_ID']!,
  name: 'my-team',
};

export const fractal = createFractal({
  id: 'standard-network',
  version: {major: 1, minor: 0, patch: 0},
  boundedContextId,
  blueprint: bp => {
    const network = bp.add(
      VirtualNetwork({id: 'main-network'})
        .withCidrBlock('10.0.0.0/16')
        .withRegion('us-east-1'),
    );
    const subnet = bp.add(
      Subnet({id: 'app-subnet'}).withCidrBlock('10.0.1.0/24').dependsOn(network),
    );
    const sg = bp.add(
      SecurityGroup({id: 'app-sg'})
        .withIngressRules([{protocol: 'tcp', fromPort: 443, sourceCidr: '0.0.0.0/0'}])
        .dependsOn(network),
    );
    const web = bp.add(VirtualMachine({id: 'web-server'}).dependsOn(subnet));
    const api = bp.add(VirtualMachine({id: 'api-server'}).dependsOn(subnet));
    const cluster = bp.add(
      ContainerPlatform({id: 'app-cluster'}).withKubernetesVersion('1.29').dependsOn(subnet),
    );

    // Runtime link: web can reach api on 8080 (blueprint owns all links).
    bp.link(web, api, {fromPort: 8080, protocol: 'tcp'});

    return {network, subnet, sg, web, api, cluster};
  },
});
```

### 2. Select offers and build the Live System (`aws_live_system.ts`)

```typescript
import {
  AwsVpc, AwsSubnet, AwsSecurityGroup, Ec2Instance, Eks,
} from '@fractal_cloud/sdk';
import {fractal} from './fractal';

const environment = {
  ownerType: 'Personal',
  ownerId: process.env['OWNER_ID']!,
  name: 'dev',
};

export const liveSystem = fractal.specialize().toLiveSystem({
  name: 'acme-net-aws',
  environment,
  select: {
    'main-network': AwsVpc({}),
    'app-subnet':   AwsSubnet({}),
    'app-sg':       AwsSecurityGroup({}),
    'web-server':   Ec2Instance({amiId: 'ami-0c55b159cbfafe1f0', instanceType: 't3.micro'}),
    'api-server':   Ec2Instance({amiId: 'ami-0c55b159cbfafe1f0', instanceType: 't3.small'}),
    'app-cluster':  Eks({}),
  },
});
```

Every component id must map to an offer whose `satisfies` matches its Component. Selecting, say, `AwsVpc({})` for `'app-subnet'` is a compile-time error.

### 3. Deploy (`index.ts`)

```typescript
import {createFractalCloudClient} from '@fractal_cloud/sdk';
import {authorFractal} from './fractal';
import {liveSystem} from './aws_live_system';

const cloud = createFractalCloudClient({
  clientId: process.env['SERVICE_ACCOUNT_ID']!,
  clientSecret: process.env['SERVICE_ACCOUNT_SECRET']!,
});

await cloud.blueprints.create(authorFractal());
await cloud.liveSystems.deploy(liveSystem, {mode: 'wait'});
```

Before submitting, `deploy` asks the control plane to validate every component's parameters
against the contract of its offer: a blocking issue throws a `LiveSystemValidationError` carrying
the issues (and in `wait` mode logs `ERROR Live System validation failed  system=… errors=…`),
warnings are logged and the deploy continues. `cloud.liveSystems.validate(liveSystem)` returns the
same result without deploying.

Before any request, `deploy` and `validate` also refuse a Live System no agent could reconcile as
written, throwing a `LiveSystemStructureError` whose `problems` name each component and the valid
options: a component `type` that is a catalogue component type (`BigData.PaaS.DataProcessingJob`)
instead of the offer type implementing it (`BigData.PaaS.AzureDatabricksJob`), an offer type no
agent declares and no offer is defined on, a `deliveryModel` or `provider` its offer type is not
declared for, a repeated id, or a dependency or link to a component the Live System does not have.
`toLiveSystem` applies the same check, so a Live System built through typed offer selection never
trips it; it guards Live Systems written or edited by hand. `liveSystemProblems(liveSystem)` returns
the same lines without throwing.

## One-file projects

A whole project can be one TypeScript file, run by the SDK's own command line, `fractal-sdk`. It
needs no `package.json`, `tsconfig.json`, compile step, `npm install` or deploy script:

```bash
npx @fractal_cloud/sdk deploy infra.ts --env dev
```

The file exports the blueprint and its offer selection, exactly as the rest of this README builds
them. This one is complete and runnable; it is also
[`examples/one-file/infra.ts`](examples/one-file/infra.ts):

```typescript
// infra.ts
import {
  AwsSecurityGroup, AwsSubnet, AwsVpc, Ec2Instance,
  SecurityGroup, Subnet, VirtualMachine, VirtualNetwork, createFractal,
} from '@fractal_cloud/sdk';
import {defineDeployment} from '@fractal_cloud/sdk/deployment';

// Your Fractal Cloud account (Personal) or organization (Organizational) id.
const owner = {ownerType: 'Personal', ownerId: '00000000-0000-0000-0000-000000000000'};

const fractal = createFractal({
  id: 'one-file-web',
  version: {major: 1, minor: 0, patch: 0},
  boundedContextId: {...owner, name: 'my-team'},
  blueprint: bp => {
    const network = bp.add(VirtualNetwork({id: 'main-network'}).withCidrBlock('10.0.0.0/16'));
    const subnet = bp.add(
      Subnet({id: 'app-subnet'}).withCidrBlock('10.0.1.0/24').dependsOn(network),
    );
    const firewall = bp.add(
      SecurityGroup({id: 'web-sg'})
        .withIngressRules([{protocol: 'tcp', fromPort: 443, sourceCidr: '0.0.0.0/0'}])
        .dependsOn(network),
    );
    const web = bp.add(VirtualMachine({id: 'web-server'}).dependsOn(subnet).dependsOn(firewall));
    return {network, subnet, firewall, web};
  },
});

export default defineDeployment({
  fractal,
  liveSystem: fractal.toLiveSystem({
    name: 'one-file-web-dev',
    environment: {...owner, name: 'dev'},
    select: {
      'main-network': AwsVpc({}),
      'app-subnet': AwsSubnet({}),
      'web-sg': AwsSecurityGroup({}),
      'web-server': Ec2Instance({amiId: 'ami-0c55b159cbfafe1f0', instanceType: 't3.micro'}),
    },
  }),
});
```

```bash
export FRACTAL_CLIENT_ID=...       # a service account; never put credentials in the file
export FRACTAL_CLIENT_SECRET=...

npx @fractal_cloud/sdk validate infra.ts --offline   # local checks only: no account, no network
npx @fractal_cloud/sdk validate infra.ts             # ... and the control plane's parameter validation
npx @fractal_cloud/sdk plan infra.ts --env dev       # what a deploy would create, update or delete
npx @fractal_cloud/sdk deploy infra.ts --env dev     # register, deploy, wait for Active
npx @fractal_cloud/sdk destroy infra.ts --env dev --yes
```

| Command | What it does | Requests |
|---|---|---|
| `deploy <file>` | The local checks; registers the blueprint (create, or update in place); the control plane's parameter validation, printing every issue; submits the Live System; then prints each component's status as it changes until this deploy's mutation has settled: the Live System Active and every component Active, or settled otherwise (Drifted, ReconcileRequested, ManualOverride or ExternallyManaged, each named in a warning). A failed component prints its status, error code and the agent's reason. | reads and writes |
| `validate <file>` | The local checks, then the control plane's parameter validation. `--offline`: local checks only. | GET, and the validation POST, which changes nothing |
| `plan <file>` | The blueprint (`+` to register, `~` registered) and each component: `+` create, `~` update (naming what differs: type, parameters, dependencies, links), `=` unchanged, `-` delete (deployed, not in the file: a deploy sends the whole Live System). | GET only |
| `destroy <file> --yes` | Deletes the Live System and waits until it is gone. The blueprint stays registered. Without `--yes` it says what it would delete and sends nothing. | DELETE, then GET |
| `init` | Writes a `tsconfig.json` for editor autocomplete and type errors only (the runner never reads it). It points at the runner's own copy of the SDK's types, so it needs no `npm install`. `--force` overwrites one. | none |

The local checks are the ones the SDK applies before any request (`liveSystemProblems`), plus: the
Live System must instantiate the exported Fractal (same name, version and Bounded Context) and name
an environment.

**What the file exports.** The default export is `defineDeployment({fractal, liveSystem})`:

- `liveSystem` is what `fractal.toLiveSystem({...})` returns, or
  `fractal.specialize()....toLiveSystem({...})` for a specialization.
- `fractal` is the base Fractal `createFractal` returns. Leave it out when the blueprint is
  registered elsewhere; the runner then deploys the Live System only.
- `defineDeployment` returns its argument unchanged; it exists so an editor type-checks the
  export. A plain `{fractal, liveSystem}` object works the same.
- Several deployments in one file are named exports; pick one with `--name <export>`. The runner
  says which exports are deployments when the name is wrong or there is no default export.
- The runner checks the export's shape at run time, since the file is never type-checked: a bare
  Live System, a Fractal, or a specialization where the base Fractal belongs is refused, saying
  what to export instead.

**Environment.** `--env <name>` picks the environment, of the owner the file declares, that a
**new** Live System is deployed to; `--env <ownerType>/<ownerId>/<name>` names another owner's.
`FRACTAL_ENVIRONMENT` is the default for `--env`; without either, the environment the file names
is used. A Live System's id is its Bounded Context and name, not its environment, so `--env` cannot
move or copy one that exists: `deploy`, `plan` and `destroy` first read the deployed Live System,
and refuse (exit `2`, naming both environments) when it is in another environment than the target.
To run the same file in two environments, give the Live System a name per environment (for
example, from `process.env`).

**Credentials** come from the environment only: `FRACTAL_CLIENT_ID` and `FRACTAL_CLIENT_SECRET`,
or `SERVICE_ACCOUNT_ID` and `SERVICE_ACCOUNT_SECRET`. `FRACTAL_API_URL` targets another control
plane; the runner warns when it is neither https nor localhost, since the secret travels in a
request header. The secret is redacted out of every line the runner prints. (`fractal login` from the
Fractal CLI signs a person in with a browser token, which the SDK's API client does not accept, so
it is not a source.)

**Exit codes**: `0` success; `1` a failed check, validation, deploy or timeout (`--timeout
<minutes>`, default 30); `2` a command line it cannot act on, missing credentials, or `destroy`
without `--yes`. `--no-wait` returns once the deploy or delete is submitted.

**How the file runs.** Node.js strips the types and imports the file as it is, so the runner needs
**Node.js 22.18 or later** (the library itself still supports Node.js 18). Its
`@fractal_cloud/sdk` imports resolve from the runner's own installation, so the project needs no
`node_modules`. Node.js runs TypeScript that only needs its types removed:

- import types with `import type {...}` (or `import {type X}`);
- no `enum`, `namespace` or constructor parameter properties;
- import a local file with its extension: `import {network} from './network.ts'`.

Node.js prints a `MODULE_TYPELESS_PACKAGE_JSON` warning when it has to guess that a `.ts` file is an
ES module; name the file `infra.mts`, or add a `package.json` with `"type": "module"` next to it,
and the warning goes away.

`init`'s `tsconfig.json` turns on `verbatimModuleSyntax` and `erasableSyntaxOnly`, so an editor
flags each of these.

The runner is a separate entry point (`dist/cli.mjs`, the package's `bin`). Projects that import
`@fractal_cloud/sdk` from their own code are unaffected: the package root and `./model` export the
same API, and importing them never loads the runner.

## The client

`createFractalCloudClient({clientId, clientSecret, baseUrl?})` holds your credentials once — no operation takes them as an argument. Operations are grouped by the entity they act on:

| Namespace | Operations |
|---|---|
| `cloud.blueprints` | `create(fractal)` |
| `cloud.liveSystems` | `deploy(ls, opts?)`, `outputs(ls)`, `destroy(ls)` |
| `cloud.environments` | `deploy(management, opts?)`, `list({type, ownerId})`, `get(id)` |
| `cloud.boundedContexts` | `create(definition)`, `get(owner, shortName)`, `list(owner)`, `delete(owner, shortName)` |

Pass `baseUrl` to target a non-production control plane.

### Bounded Contexts

Blueprints, Live Systems and environments belong to a Bounded Context. Create one
before an environment refers to it:

```ts
const payments = await cloud.boundedContexts.create({
  type: 'Organizational',
  ownerId: organizationId, // the organization's GUID
  shortName: 'payments',
  displayName: 'Payments',
  description: 'Everything that moves money',
});
mgmt.withResourceGroup(payments.qualifiedId); // 'Organizational/<org>/payments'
```

- `create` is an upsert: on a short name the owner already has, it updates the
  display name, description and icon (omitted ones keep their stored values).
- An owner is `{type: 'Organizational', ownerId}` or `{type: 'Personal'}`, the
  caller's own (the account the client credentials belong to).
- A new organizational short name is lower-case letters, digits and `-`, at most 30
  characters: it becomes part of the id every Live System in it carries into its
  cloud resources' tags. The control plane refuses any other.
- `get` resolves to `null` when the owner has no Bounded Context by that name; `list`
  returns the ones the caller may see.

### Retries through a brief control-plane outage

A control-plane rollout or restart can answer `502`/`503`/`504` or drop the connection for a short while. The client repeats a call when repeating it is safe, with exponential backoff and jitter (1 s doubling to 15 s), honoring `Retry-After`; no retry starts more than 2 minutes after the first attempt (an attempt in flight is not cut short). Inside a wait-mode deploy or agent update that is not `quiet`, each retry logs one line in the wait-mode format:

```
[2026-10-02T09:00:01.000Z] WARN  Control plane unavailable, retrying  method=GET path=/environments/Personal/<owner>/dev cause=503 attempt=1 retryInMs=730 elapsed=0s
```

| Call | Repeated on |
|---|---|
| `GET`, `PUT` (reads; environment, secret and live-system updates are whole-state overlays) | `502`, `503`, `504`, `ECONNRESET`, `ECONNREFUSED`, `ETIMEDOUT`, `EPIPE`, `EAI_AGAIN`, socket hang up |
| `POST`, `DELETE` (initialize, update, create, destroy) | only when nothing can have started: the control plane's drain refusal (`503`, `reasonCode: ServiceDraining`), the ingress's own plain-text `503` for a request that never reached a pod (the whole body is `no healthy upstream`, or `upstream connect error ... reset reason: connection failure` / `overflow`, and no upstream timing header), or a refused connection |

A `POST .../initialize` is not idempotent — a second accepted initialize starts a second run — so it is never repeated on `502`, `504`, a reset connection or a timeout. `4xx` and `500` are never repeated. Tune or disable it with `retry`:

```typescript
createFractalCloudClient({clientId, clientSecret, retry: {maxElapsedMs: 300_000}});
createFractalCloudClient({clientId, clientSecret, retry: false});
```

Outside those operations (`environments.get`, `list`, `liveSystems.outputs`, ...) retries are silent by default, so a script that pipes a result to a file gets no log lines in it; `retry: {quiet: false}` turns the lines on for every call, `retry: {quiet: true}` off for every call.

### Errors — safe to log

Every operation throws **`FractalApiError`**, never the underlying HTTP client's
error object:

```ts
import {FractalApiError} from '@fractal_cloud/sdk';

try {
  await cloud.liveSystems.deploy(liveSystem);
} catch (err) {
  if (err instanceof FractalApiError) {
    console.error(err.status, err.reasonCode, err.responseBody);
  }
  // Logging the error object itself is safe — see below.
  console.error(err);
  process.exit(1);
}
```

| Field | |
|---|---|
| `status` | HTTP status, when the failure was a response |
| `method` / `url` | the request that failed, query string removed |
| `reasonCode` | the API's error code, e.g. `BlueprintDoesNotExist` |
| `responseBody` | redacted, length-bounded preview of the response body |

**What is covered.** Two layers, because the two exposures are different:

1. **The request** — dropped, structurally. The error carries no request or response
   object, so nothing that held a header can be printed. This covers the client
   credentials *and* the provider credentials an `environments.deploy` sends (Azure
   SP secret, GCP service-account key, AWS keys), plus environment secret values and
   CI/CD private keys in request bodies.
2. **The response body**, which the SDK does quote — every secret it sent for that
   operation is redacted out of it first, matching the raw value and its
   JSON-escaped spellings to arbitrary nesting depth, before any length clip.

Known limit, stated so the guarantee is not read as wider than it is: redaction
matches raw and JSON-escaped spellings. A server that echoed a credential back
**percent-encoded or base64'd** would not match, and no redactor can enumerate every
encoding — which is why layer 1, not layer 2, is what protects the request.

**Why this type exists.** Your credentials travel as request headers. The HTTP
client's error object carries the raw request header block, so `console.error(err)`
on it printed your client secret — 84,937 bytes of output containing the secret, on
the most ordinary failure there is: a mistyped credential returning 403.
`FractalApiError` carries no request or response object and no `cause` chain leading
back to one, so `console.error(err)` is safe to leave in your `catch`. A caller who
previously read `err.response.body` should read `err.responseBody` (or
`err.reasonCode`).

## Blueprint and Live System are separate

A **Blueprint** and a **Live System** are different entities, registered by different calls:

- `cloud.blueprints.create(fractal)` registers the **abstract** blueprint — Level-1 Component contracts (`Storage.ObjectStorage`) carrying no vendor identity. It stays satisfiable by any vendor's Offer, which is what makes a Fractal reusable.
- `cloud.liveSystems.deploy(liveSystem)` deploys one **vendor-resolved** instantiation — Offer types (`Storage.PaaS.AwsS3`) plus `provider`/`deliveryModel`.

Deploying never registers a blueprint as a side effect. The API rejects a Live System whose Fractal is not registered, so register it first — or once, ahead of time, from wherever you govern your Fractals. `blueprints.create` accepts a **base** Fractal only; a specialized one carries application-level intent and is rejected at compile time.

## Cross-Live-System references

A Live System can use a component that **another Live System owns**. This is how an app team consumes shared infrastructure that ops runs: the app's Live System runs on the shared cluster instead of creating its own. To do this, fill the slot with `referenceTo(offer, {liveSystemId, componentId})` instead of an offer. `liveSystemIdOf(boundedContext, liveSystemName)` builds the id the control plane gives a Live System: `<ownerType>/<ownerId>/<boundedContext>/<liveSystemName>`.

The example below is an app Live System that runs on the EKS cluster `eks`. That cluster belongs to the ops Live System `shared-eks` in the Bounded Context `fractal-cloud-platform`. The same code is typechecked in [`guides/cross-live-system-references`](guides/cross-live-system-references/src/app_live_system.ts).

```typescript
import {
  createFractal,
  ContainerPlatform,
  Workload,
  Eks,
  K8sWorkload,
  liveSystemIdOf,
  referenceTo,
} from '@fractal_cloud/sdk';

// References work only inside one organization, so a single id serves both teams.
const organizationId = process.env['ORGANIZATION_ID']!;

// Builds the control-plane id of the ops Live System:
// `Organizational/<organizationId>/fractal-cloud-platform/shared-eks`.
const sharedEks = liveSystemIdOf(
  {
    ownerType: 'Organizational',
    ownerId: organizationId,
    name: 'fractal-cloud-platform',
  },
  'shared-eks',
);

export const ordersService = createFractal({
  id: 'orders-service',
  version: {major: 1, minor: 0, patch: 0},
  // The app's own Bounded Context. It may differ from the target's.
  boundedContextId: {
    ownerType: 'Organizational',
    ownerId: organizationId,
    name: 'orders',
  },
  blueprint: bp => {
    const cluster = bp.add(ContainerPlatform({id: 'cluster'}));
    const api = bp.add(
      Workload({id: 'orders-api'})
        .withImage('ghcr.io/acme/orders-api:1.4.2')
        .withPort(8080)
        // The dependency names the LOCAL id `cluster`, never `eks`.
        .dependsOn(cluster),
    );
    return {cluster, api};
  },
});

export const ordersLiveSystem = ordersService.specialize().toLiveSystem({
  name: 'orders',
  // Must be the environment the shared cluster runs in.
  environment: {
    ownerType: 'Organizational',
    ownerId: organizationId,
    name: 'prod',
  },
  select: {
    // `Eks` names the target's offer. It must satisfy the slot's Component, just
    // as an ordinary selection must. Its configuration is never sent.
    cluster: referenceTo(Eks, {liveSystemId: sharedEks, componentId: 'eks'}),
    'orders-api': K8sWorkload({namespace: 'orders'}),
  },
});
```

The `cluster` slot is emitted like this:

```json
{
  "id": "cluster",
  "type": "NetworkAndCompute.PaaS.AwsEks",
  "provider": "AWS",
  "deliveryModel": "PaaS",
  "reference": {
    "liveSystemId": "Organizational/<organizationId>/fractal-cloud-platform/shared-eks",
    "componentId": "eks"
  },
  "parameters": {},
  "dependencies": [],
  "links": []
}
```

Rules to know:

- **Local ids.** The reference keeps the slot's own id (`cluster`). Every dependency and link in the referencing Live System names that local id: `orders-api` depends on `cluster`. The target's id (`eks`) appears only inside `reference`.
- **No parameters, dependencies or links of its own.** A reference can never change the target. The control plane mirrors the target's parameters, output fields and status onto it, read-only, and no agent reconciles it. When the slot is built:
  - Its guardrail parameters and dependencies are dropped. They belong to the owning Live System.
  - Its outbound links and any children an operation added under it are refused with an error, because nothing would ever act on them. Declare the link from the other side instead: a workload links *to* the reference. For a child, make it a top-level component that depends on the reference.
  - The offer must satisfy the slot's Component, the same as an ordinary selection. A mismatch is a compile-time error and also throws.
- **Same environment and organization only.** The target must run in the environment the referencing Live System is deployed to, inside the same organization. The Bounded Context may differ, as `orders` and `fractal-cloud-platform` do above. Cross-environment and cross-organization references are refused (`ComponentReferenceOutsideEnvironment`).
- **Read access.** The caller deploying the referencing Live System needs read access to the target Live System, or the control plane refuses it with 401 `InsufficientRights`. A reader without that access sees the reference without the mirrored values. The response says why.
- **Feature flag.** The control plane accepts references only when `COMPONENT_REFERENCES_ENABLED=true` is set on the Live Systems service. It is off by default. Until it is enabled, a deploy that declares a reference is refused with `ComponentReferencesNotEnabled`. It must be enabled only after every agent in the environment ships the reference skip guards. An older agent would reconcile the reference as if it owned the target.
- **No chains.** The target must be a real component, not itself a reference (`ComponentReferenceChain`). The type and provider must equal the target's (`ComponentReferenceTypeMismatch`). The target must exist (`ComponentReferenceTargetNotFound`). A component that has already been reconciled cannot be turned into a reference in place.
- **Lifecycle.** A component that another Live System references cannot be deleted (`409 ComponentReferencedByAnotherLiveSystem`), and neither can its Live System. Deleting the referencing Live System removes only the reference, never the target. A dependent of the reference waits until the mirrored status is Active.

## Deployment modes

`cloud.liveSystems.deploy(liveSystem, options)` supports two modes.

### Fire and forget (default)

Submits the live system and returns immediately. Provisioning happens asynchronously. This is the default when no options are passed.

```typescript
await cloud.liveSystems.deploy(liveSystem);
await cloud.liveSystems.deploy(liveSystem, {mode: 'fire-and-forget'}); // equivalent
```

Best for: **applications, CLIs, scripts** where infrastructure deployment is a background concern.

### Wait for Active

Submits, then polls until the live system reaches `Active`. Throws on terminal failure (`FailedMutation`, `Error`) or timeout.

```typescript
await cloud.liveSystems.deploy(liveSystem, {
  mode: 'wait',
  pollIntervalMs: 10_000, // check every 10 s  (default: 5 s)
  timeoutMs: 900_000,     // give up after 15 min (default: 10 min)
  quiet: false,           // set true to suppress wait-mode log lines
});
// reaches here only when the live system is fully Active
```

Best for: **CI/CD pipelines** that must not advance until infrastructure is provisioned.

### Destroy

```typescript
await cloud.liveSystems.destroy(liveSystem);
```

Tears down that instantiation; the registered blueprint stays put.

## Environments as code

An environment is a control-plane resource a Live System is deployed into: a
**management** environment owns the cloud agents, and each **operational**
environment declares the cloud account its workloads land in. Declare the tree,
then `cloud.environments.deploy(...)` creates or updates every environment, pushes
secrets and CI/CD profiles, and initializes the cloud agents — management first.

The example below is a landing zone with the management environment in one AWS
account and two operational environments in two more, deployed from GitHub
Actions with a separate credential set per account.

```ts
import {
  createFractalCloudClient,
  ManagementEnvironment,
  OperationalEnvironment,
  type ProviderCredentials,
} from '@fractal_cloud/sdk';

const ORG = process.env.FRACTAL_ORG_ID!; // Organizational owner id (a GUID)
const rg = (name: string) => `Organizational/${ORG}/${name}`;

const management = ManagementEnvironment({
  id: {type: 'Organizational', ownerId: ORG, shortName: 'mgmt'},
  name: 'Management',
  resourceGroups: [rg('platform')],
})
  .withAwsCloudAgent({
    region: 'eu-central-1',
    organizationId: 'o-abc123def4',
    accountId: '111111111111',
  })
  // No networkTier here: a management tier is inherited by EVERY operational
  // environment and overrides theirs. Leave it unset to tier them individually.
  .withOperationalEnvironment(
    OperationalEnvironment({shortName: 'prod', resourceGroups: [rg('prod')]})
      .withAwsAccount({region: 'eu-central-1', accountId: '222222222222'})
      .withNetworkTier('prod'),
  )
  .withOperationalEnvironment(
    OperationalEnvironment({shortName: 'dev', resourceGroups: [rg('dev')]})
      .withAwsAccount({region: 'eu-central-1', accountId: '333333333333'})
      .withNetworkTier('nonprod'),
  );

// One credential set per AWS account, exported by the workflow (below).
const awsFor = (prefix: string): ProviderCredentials => ({
  aws: {
    accessKeyId: process.env[`${prefix}_AWS_ACCESS_KEY_ID`]!,
    secretAccessKey: process.env[`${prefix}_AWS_SECRET_ACCESS_KEY`]!,
    sessionToken: process.env[`${prefix}_AWS_SESSION_TOKEN`]!,
  },
});
const byEnvironment: Record<string, ProviderCredentials> = {
  mgmt: awsFor('MGMT'),
  prod: awsFor('PROD'),
  dev: awsFor('DEV'),
};

const cloud = createFractalCloudClient({
  clientId: process.env.SERVICE_ACCOUNT_ID!,
  clientSecret: process.env.SERVICE_ACCOUNT_SECRET!,
});

await cloud.environments.deploy(management, {
  // A function is asked per environment, right before that environment's agent is
  // initialized (and only if it needs to be). It receives
  // {environment, tier, provider, accountId, region} and may be async — e.g. to
  // call sts:AssumeRole into `accountId` just in time.
  providerCredentials: ({environment}) => byEnvironment[environment.shortName],
  // Required for a new tree: the control plane refuses an operational
  // initialization until the management one has Completed.
  agentInit: 'wait',
});

// What is there now?
for (const env of await cloud.environments.list({
  type: 'Organizational',
  ownerId: ORG,
})) {
  console.log(env.id.shortName, env.status, env.initializedClouds.join(','));
}
const prod = await cloud.environments.get({
  type: 'Organizational',
  ownerId: ORG,
  shortName: 'prod',
});
console.log(prod?.parameters.networkTier); // 'prod'
```

```yaml
# .github/workflows/environments.yml (excerpt)
permissions:
  id-token: write
  contents: read
steps:
  - uses: aws-actions/configure-aws-credentials@v4
    id: mgmt
    with:
      role-to-assume: arn:aws:iam::111111111111:role/fractal-init
      aws-region: eu-central-1
      output-credentials: true
  # ...same for `prod` (222222222222) and `dev` (333333333333)
  - run: npx tsx environments.ts
    env:
      MGMT_AWS_ACCESS_KEY_ID: ${{ steps.mgmt.outputs.aws-access-key-id }}
      MGMT_AWS_SECRET_ACCESS_KEY: ${{ steps.mgmt.outputs.aws-secret-access-key }}
      MGMT_AWS_SESSION_TOKEN: ${{ steps.mgmt.outputs.aws-session-token }}
      # PROD_AWS_..., DEV_AWS_... likewise
```

**Recommended setup:** run this from GitHub Actions with GitHub OIDC, one deployer
role per AWS account, and no static AWS keys. See
[guides/github-actions](guides/github-actions/README.md) for the role trust
policy, deploy and pull-request workflows, and sample scripts.

Things to know:

- **`providerCredentials`** is either one object, used for every environment in the
  tree (as before), or a function asked per environment and agent. Credentials a
  function returns are redacted from errors like static ones.
- **AWS credentials** are a session (`accessKeyId`, `secretAccessKey`,
  `sessionToken`), long-lived keys (`accessKeyId`, `secretAccessKey`, sent as they
  are), or web identity (`roleArn`, `webIdentityToken`, which the control plane
  exchanges itself). The last two need fractal-environments v3.32.0 or later: an
  older control plane may ignore them and use AWS credentials it already holds. A set
  missing a key, or with an empty `sessionToken`, is refused before anything is
  sent.
- **Federated tokens can be minted per request.** In a `providerCredentials`
  object, wherever a credential takes a federated (OIDC) token —
  `azure.federatedToken`, `gcp.federatedToken`, `aws.webIdentityToken` — you can
  pass a function, sync or async, that returns the token instead of the token
  string. The SDK calls it right before each `initialize` (and each agent update),
  so every request carries a fresh token. Use it when one run initializes several
  environments: a CI OIDC token lives minutes (GitHub Actions: about five), and
  with `agentInit: 'wait'` the operational initialization starts long after the
  management one, when a token minted at start has expired (Azure refuses it with
  `AADSTS700024`). In CI, [`credentialsFromCi`](#deploy-from-ci) already does this
  for you; this is for credentials you write by hand. Pass the function itself, not
  its result: a Promise in its place is refused before anything is written. A token
  string still works as before. A function that throws, or returns no token, fails
  the deploy with an error naming the provider and environment.

  ```typescript
  providerCredentials: {
    azure: {
      clientId: process.env.AZURE_CLIENT_ID!,
      // ci = detectCi(); mints a fresh GitHub Actions / Azure DevOps OIDC token
      federatedToken: () => ci.identity.idToken('api://AzureADTokenExchange'),
    },
  },
  ```

- **Order.** Management is initialized first, then each operational environment.
  With `agentInit: 'wait'` each initialization is awaited before the next starts.
  With the default `fire-and-forget`, an operational agent whose management agent
  has not completed yet is skipped with a notice and left for a later run (see
  [Deploy from CI](#deploy-from-ci)); `pendingManagement: 'fail'` throws instead,
  naming `agentInit: 'wait'`.
- **Parameters merge on update.** The API replaces an environment's parameters
  wholesale on update, so a deploy starts from what the server holds and writes
  only the keys this tree declares (agents, tags, DNS zones, `withNetworkTier`,
  `withParameter`). A key set elsewhere — a `networkTier` chosen in the web UI,
  entries the server records itself — is kept. Removing a `withTags` or
  `withNetworkTier` call from your code therefore does **not** clear the stored
  value: declare it absent with `withParameter('tags', null)` /
  `withParameter('networkTier', null)`.
- **`networkTier`** (`'prod'` / `'nonprod'`, unset means `nonprod`) is read when the
  AWS agent is initialized. The management environment's tier wins over an
  operational one's. Declaring two different tiers is refused at resolve time, and
  an operational tier that a tier STORED on the management environment would
  override is refused at deploy time, before the operational environment is
  written.
- **`environmentSecretsBackend`** (`withEnvironmentSecretsBackend`) picks where the
  AWS agent stores environment secrets: `'ssm-parameter-store'` (the default; SSM
  `SecureString` parameters under `/fractal/environment-secrets/<environment>/`,
  values up to 4096 bytes) or `'secrets-manager'` (the legacy `secret-<uuid>`
  secrets). It applies per environment and is not inherited from the management
  environment. Switching does not migrate or delete the secrets already in the
  other store. Any other value, and on an AWS environment using the SSM backend a
  secret over 4096 bytes, is refused at resolve time.

### Updating cloud agents

An agent initialized before a permission was added to its role does not get that
permission from a deploy: its initialization is `Completed`, so nothing is sent.
`reinitializeAgents` re-runs the whole initialization. An **update** is smaller. The
control plane re-runs the agent's role and permission steps, refreshes its
credential mirror and compute, and redeploys it on the latest published version:

```ts
await cloud.environments.updateAgents(management, {
  // Optional: which agents to update. Default: every agent the tree declares.
  // Receives {environment, tier, provider, accountId, region}.
  only: ({environment, provider}) =>
    environment.shortName === 'mgmt' && provider === 'AWS',
  // 'wait' polls each update to Completed (or throws with the failing step).
  agentUpdate: 'wait',
});
```

- **Calls** `POST /environments/{type}/{ownerId}/{shortName}/initializer/{aws|azure|gcp}/update`
  per agent: management environment first, then each operational one. The request
  has no body and is answered `202`. The run is then read from the same `.../status`
  endpoint initialization uses.
- **Writes no environment.** Deploy first if the tree changed.
- **AWS, Azure and GCP only.** Selecting an OCI or Hetzner agent is refused before any
  request is sent. The control plane refuses (`400`) an agent that was never
  initialized, one that is already updating, and a provider with no published
  agent version.
- **One agent at a time.** A refusal or failure stops the call there. Agents before
  it stay updated, and the ones after it are not started.
- **`providerCredentials`** (an object or a resolver, as for `deploy`) is optional,
  and so is each provider in it. Credentials given for an agent's provider are sent
  as the same headers `initialize` uses. An agent whose provider gets none is updated
  without them. The control plane updates with the credentials sent
  (fractal-environments v3.32.0 or later). An older one updates with the
  credentials it already holds for the environment; one initialized with
  short-lived credentials may hold none by then, and its update fails at the first
  step that needs them (reported with the step's message under `agentUpdate:
  'wait'`).

### Reading DNS zone results

Zones declared with `withDnsZones` are realized by the environment's agents, in the
account / project / subscription of the environment that declares them. You do not
choose where: every agent of the environment that hosts DNS zones hosts its own
copy, with the same records.

```ts
mgmt
  .withAwsCloudAgent({region: 'eu-central-1', organizationId: 'o-abc123', accountId: '123456789012'})
  .withDnsZones([{name: 'fractal.cloud'}, {name: 'yanchware.com'}]);
```

Which agents host DNS zones is what each agent declares to the control plane, so a
new kind of agent hosts them as soon as it says it can, with no SDK change.

To narrow a zone to some of the environment's agents, list them in `agents` — the
declared agent itself, or its id (`aws`, `gcp`, `azure`, see `agentIdOf`; an agent
bound by name, such as an ARIA agent, is `{type}:{shortName}`, e.g. `aria:caas-k8s`):

```ts
import type {CloudAgent} from '@fractal_cloud/sdk';

const gcp: CloudAgent = {provider: 'GCP', region: 'europe-west1', organizationId: '123456789', projectId: 'mgmt'};
mgmt
  .withCloudAgent(gcp)
  .withDnsZones([{name: 'internal.fractal.cloud', agents: [gcp], dnssec: 'required'}]);
```

- Selecting an agent object the environment does not declare, an empty `agents`,
  or text that is not an agent id is refused when the tree is resolved; selecting an
  agent the environment does not have, or one that does not host DNS zones, is
  refused by the control plane. Removing an agent from `agents` tears its copy down.
- A zone is never signed by more than one agent (multi-signer DNSSEC, RFC 8901, is
  not supported): `dnssec: 'required'` needs a single host; `'optional'` on several
  hosts is served unsigned, and a zone already signed by one agent is not copied to
  another while it reports a DS record (remove the DS at the registrar and set
  `'disabled'` first). Each zone's `unassignedReason` says when this applies.
- `dnsZoneType` is deprecated: it still selects a single agent when `agents` is not
  set.

#### Records the declaration does not list: `recordManagement`

A zone's `records` are always kept: a declared record set changed or removed outside
Fractal Cloud is put back on the next pass. `recordManagement` decides what happens to
record sets the declaration does **not** list:

- `'authoritative'` (the default, also when omitted): the declaration is the whole
  zone. Every record set it does not declare is deleted, apex NS and SOA aside,
  whoever created it.
- `'lax'`: Fractal Cloud never deletes a record set it did not define. A record set
  removed from the declaration is deleted only if it is in the last-applied set
  (`managedRecords`) the previous pass recorded (if that state is lost, the record set
  is left in place); a declared name and type that already exists with other values
  is set to the declared values (the declaration wins for the names it declares).

The SDK sends the value exactly as chosen; when the key is omitted, nothing is sent
and the agent applies `'authoritative'`. Any other value (`'additive'`, the removed
per-record ownership, included) is a type error and refused before anything is sent.
Values are matched case-sensitively.

> **`lax` requires cloud agents newer than 8.21.** Agents up to 8.21 accept only
> `'authoritative'` and fail a `lax` zone without changing it.
>
> **Upgrading the agents deletes undeclared record sets in zones that omit the key.**
> Agents up to 8.21 hold an unset zone that holds record sets nobody declared and
> Fractal Cloud did not write (an adopted zone, records made by hand, ACME
> `_acme-challenge` TXT records): nothing in it changes. Newer agents read an unset
> `recordManagement` as `'authoritative'` and delete those record sets. Before
> upgrading the agents, declare `recordManagement: 'lax'` (or list the records) on
> such zones and deploy; until the agents are upgraded, they fail those `lax` zones
> without changing them.
>
> A zone stored as `'strict'` by SDK 2.9.6 fails until it is redeclared with this
> version (`environments.plan` shows a `parameters.dnsZones` update).

Use `lax` when something else writes into the zone, the usual case being ACME DNS-01:
cert-manager or certbot creates `_acme-challenge` TXT records to prove control of the
domain. The declaration does not list them, so under `authoritative` the agent would
delete them, possibly mid-challenge; under `lax` they survive, while the declared
records are still kept and restored:

```ts
mgmt.withDnsZones([
  {
    name: 'fractal.cloud',
    recordManagement: 'lax', // cert-manager writes _acme-challenge TXT records here
    caaIssuers: ['letsencrypt.org'],
    records: [{name: 'www', type: 'CNAME', ttl: 300, values: ['fractal.cloud.']}],
  },
]);
```

#### Letting components write in a zone: `componentAccess`

A component may ask for access to a zone (`withDnsZones` on `ApiGateway`, `Workload`
and `EmailSender`, see [Component access to DNS zones](#component-access-to-dns-zones)).
What it can be granted is capped by the zone's **ceiling**, `componentAccess`, a map
from `'*'` (every grantable type) or a record type (`A`, `AAAA`, `CAA`, `CNAME`, `MX`,
`PTR`, `SRV`, `TXT`) to `none`, `read` or `write`:

```ts
mgmt.withDnsZones([
  {
    name: 'example.com',
    recordManagement: 'lax', // write is allocatable in a lax zone only
    componentAccess: {'*': 'read', TXT: 'write', CNAME: 'write', MX: 'write'},
  },
]);
```

- Absent or empty, nothing is granted. A grant is the component's request cut down to
  the ceiling, type by type; lowering the ceiling reduces existing grants.
- Any access reads the whole zone (Route 53 and Cloud DNS cannot list record sets per
  type), so read is allowed for every type at once (`'*': 'read'`). A per-type `read`
  in a ceiling, an unknown type or level, or a ceiling that is not a map is refused
  before anything is sent, as the control plane would refuse it.
- Write is granted only in a `lax` zone (an `authoritative` zone allows read only) and
  only on the zone's `allowedRecordTypes`. Anything else is inert and the control
  plane warns.
- Operational environments reach their management environment's zones too, so zone
  names must be unique across a management environment and its operational ones.

Nothing is written into the zone's DNS data to track which record sets Fractal Cloud
defined (no marker TXT records): the agent remembers what it applied in control-plane
state, the zone's `managedRecords` output (`"www.fractal.cloud. CNAME"` style entries, typed
on `DnsZoneOutputs`). The same key applies to a Live System zone
(`DnsZoneComponent.withRecordManagement('lax')`).

`cloud.environments.dnsZones(id)` reads what the agents reported: per zone, one
result per agent hosting it, with the name servers and DS records a registrar needs to
delegate the domain.

```ts
const dns = await cloud.environments.dnsZones({
  type: 'Organizational',
  ownerId: ORG,
  shortName: 'prod',
});
for (const zone of dns?.zones ?? []) {
  for (const r of zone.results) {
    // r.agent: 'aws', 'aria:caas-k8s', ...; r.provider: its type ('AWS', ...);
    // r.status: 'Pending' | 'Realizing' | 'Active' | 'Failed' | 'Deleting' | 'ManualOverride'
    console.log(zone.name, r.agent, r.status, r.zoneId);
    console.log('  NS', r.nameServers.join(' '));
    for (const ds of r.dsRecords) {
      console.log('  DS', ds.keyTag, ds.algorithm, ds.digestType, ds.digest);
    }
  }
}
```

- `null` means the environment does not exist; an environment without zones
  returns `{zones: [], problems: []}`.
- An agent the zone is assigned to that has not reported yet is listed with
  status `Pending` and empty outputs. A result with `assigned: false` is a copy the
  environment no longer assigns there (held, or being torn down).
- `dsRecords` stays empty for a zone that is not signed. `outputs` carries every
  field the agent reported, including provider-specific ones.
- `unassignedReason` says why a declared zone is not hosted exactly as
  declared (a selected agent that is missing or does not host DNS zones, or DNSSEC
  that several agents cannot honor); `problems` lists declaration entries the control
  plane could not use (unreadable, or a name declared twice), and any output field
  an agent reported malformed — that field is left empty on its result rather than
  failing the whole read.
- An `ownerId` that is not a GUID, or a `shortName` over 30 characters, is refused
  before the call: the API would answer 404, which would read as a missing
  environment.

#### Deleting many record sets at once: `allowBulkDelete`

Cloud agents v8.22.0 and later guard a zone against mass deletion: a pass that
would delete at least 3 record sets **and** more than half of the zone is refused
and reported instead of applied. When such a deletion is intended, declare
`allowBulkDelete: true` on the zone (the `withDnsZones` entry, or
`DnsZoneComponent.withAllowBulkDelete(true)`):

```ts
env.withDnsZones([{name: 'fractal.cloud', records, allowBulkDelete: true}]);
```

It applies once per declaration change: the agent records a fingerprint of the
declaration when it applies the bulk delete, and while the declaration stays the
same the guard applies again and the agent reports that the flag should be
removed. Remove it afterwards. The default is `false`, and omitted, nothing is
sent. Only agents v8.22.0 and later accept the key; do not declare it on an
environment whose agents are older. A value that is not a boolean is refused
before anything is sent.

---

## Deploy from CI

The SDK carries the CI plumbing an environments-as-code repository would
otherwise write itself: minting the job's OIDC token, exchanging it per cloud,
masking secrets, annotating the run and writing its summary. It sits behind two
CI-agnostic ports, `CiIdentity` (OIDC tokens) and `CiReporter` (notice, warning,
error, mask, step summary), with adapters for **GitHub Actions** and **Azure
DevOps** and a local fallback. `detectCi()` picks the adapter from the
environment; any other CI can supply its own two adapters.

**One job per cloud.** Every job runs the same script over the whole tree, but
holds the credentials of **one** cloud only (`cloud`). The deploy initializes that
cloud's agents and skips every other cloud's with a notice; their own job
initializes them. No job ever holds another cloud's credentials. Run the jobs one
after another, since each writes the environments.

```ts
// deploy.ts — the same script in every job
import {createFractalCloudClient, credentialsFromCi, detectCi, environmentPlanMarkdown} from '@fractal_cloud/sdk';
import {trees} from './environments';

const ci = detectCi();
const cloud = createFractalCloudClient({
  clientId: process.env.FRACTAL_CLIENT_ID!,
  clientSecret: process.env.FRACTAL_CLIENT_SECRET!,
});
const providerCredentials = credentialsFromCi(ci, {
  cloud: ci.variable('FRACTAL_CLOUD'), // 'aws' | 'gcp' | 'azure', set per job
  aws: [{roleArn: 'arn:aws:iam::111111111111:role/FractalDeployer'}], // one per account
  gcp: {
    serviceAccountEmail: 'deployer@my-project.iam.gserviceaccount.com',
    workloadIdentityProvider: 'projects/123/locations/global/workloadIdentityPools/ci/providers/github',
    projectIds: ['my-project'],
  },
  azure: {clientId: '<app registration client id>', subscriptionIds: ['<subscription id>']},
});

const plan = await cloud.environments.plan(trees);
ci.reporter.appendSummary(environmentPlanMarkdown(plan));
for (const tree of trees) {
  await cloud.environments.deploy(tree, {providerCredentials, reporter: ci.reporter});
}
```

```yaml
# .github/workflows/deploy.yml — GitHub Actions
on: {push: {branches: [main]}}
permissions: {contents: read}
jobs:
  deploy:
    strategy: {max-parallel: 1, fail-fast: false, matrix: {cloud: [aws, gcp, azure]}}
    runs-on: ubuntu-latest
    environment: fractal-${{ matrix.cloud }} # protected, main only; each cloud trusts its own subject
    permissions: {id-token: write, contents: read}
    steps:
      - uses: actions/checkout@v4
      - uses: actions/setup-node@v4
        with: {node-version: 24}
      - run: npm ci && npx tsx deploy.ts
        env:
          FRACTAL_CLOUD: ${{ matrix.cloud }}
          FRACTAL_CLIENT_ID: ${{ secrets.FRACTAL_CLIENT_ID }}
          FRACTAL_CLIENT_SECRET: ${{ secrets.FRACTAL_CLIENT_SECRET }}
```

```yaml
# azure-pipelines.yml — Azure DevOps: one job per cloud, one after another
trigger: [main]
pool: {vmImage: ubuntu-latest}
parameters:
  - name: clouds
    type: object
    default: [{cloud: aws}, {cloud: gcp, after: deploy_aws}, {cloud: azure, after: deploy_gcp}]
jobs:
  - ${{ each c in parameters.clouds }}:
      - deployment: deploy_${{ c.cloud }}
        environment: fractal-${{ c.cloud }} # approvals and checks
        ${{ if c.after }}:
          dependsOn: ${{ c.after }}
          condition: not(canceled())
        strategy:
          runOnce:
            deploy:
              steps:
                - checkout: self
                # AzureCLI@2 authorizes the workload-identity service connection for the job
                # and exposes its id as AZURESUBSCRIPTION_SERVICE_CONNECTION_ID.
                - task: AzureCLI@2
                  inputs:
                    azureSubscription: fractal-${{ c.cloud }}
                    scriptType: bash
                    scriptLocation: inlineScript
                    inlineScript: npm ci && npx tsx deploy.ts
                  env:
                    FRACTAL_CLOUD: ${{ c.cloud }}
                    SYSTEM_ACCESSTOKEN: $(System.AccessToken)
                    FRACTAL_CLIENT_ID: $(FRACTAL_CLIENT_ID)
                    FRACTAL_CLIENT_SECRET: $(FRACTAL_CLIENT_SECRET)
```

Azure DevOps issues tokens for one audience only, `api://AzureADTokenExchange`, and
the SDK uses it for every cloud there: a GCP workload identity provider or an AWS
IAM OIDC provider trusting an Azure DevOps organization must accept that audience.

### Credentials: OIDC (default) or CI secrets

**OIDC is the default and the recommended choice**: the job proves who it is with
a token minted for that one request, and no long-lived cloud secret exists to
leak. Each cloud's identity should trust only its own job's subject (the GitHub
environment, or the Azure DevOps service connection).

| Cloud | OIDC (default) | Audience |
|---|---|---|
| AWS | `{roleArn}`, one entry per account. The token is handed to the control plane, which exchanges it with `sts:AssumeRoleWithWebIdentity` at request time (fractal-environments v3.32.0 or later). `exchange: 'sdk'` exchanges it in the job instead and hands over the session (`sessionDurationSeconds`, default 3600), for older control planes. | `sts.amazonaws.com` |
| GCP | `{serviceAccountEmail, workloadIdentityProvider, projectIds}` | `https://iam.googleapis.com/<provider>` |
| Azure | `{clientId, subscriptionIds}` | `api://AzureADTokenExchange` |

**CI secrets (the standard way)** are a first-class alternative, per cloud.
`ciSecret('NAME')` reads a variable the job maps from the CI's protected secret
store (scope the secrets to the cloud's protected environment, so each job only
has its own) when the credential is about to be used:

```ts
credentialsFromCi(ci, {
  cloud: ci.variable('FRACTAL_CLOUD'),
  aws: {
    accountId: '111111111111',
    accessKeyId: ciSecret('AWS_ACCESS_KEY_ID'),
    secretAccessKey: ciSecret('AWS_SECRET_ACCESS_KEY'),
    sessionToken: ciSecret('AWS_SESSION_TOKEN'), // optional: long-lived keys become a session first
  },
  azure: {clientId: '<app id>', clientSecret: ciSecret('AZURE_CLIENT_SECRET'), subscriptionIds: ['<sub>']},
  gcp: {serviceAccountKey: ciSecret('GCP_SERVICE_ACCOUNT_KEY'), projectIds: ['my-project']},
});
```

Long-lived AWS keys are sent as they are, without a session token; the control
plane holds them for the run only and checks their account (fractal-environments
v3.32.0 or later). They are not exchanged for a `sts:GetSessionToken` session,
which could not call IAM without MFA. OIDC and secrets mix freely, one per cloud.

Either way, the resolver:

- mints or reads credentials per initialize request, just in time, and only for
  an agent that needs initializing;
- masks every token and secret through the CI (`::add-mask::`,
  `##vso[task.setsecret]`) before returning it, and never logs one;
- **refuses** an AWS account, GCP project or Azure subscription the configuration
  does not name, a region outside the role's partition, and, with
  `environments: [...]` (prefer full ids, `Organizational/<ownerId>/<shortName>`; a bare
  short name matches under any owner), an
  environment outside the list: the deploy fails rather than handing credentials
  to the wrong target;
- fails on a secret of its own cloud the job was not given, naming the variable.

### What a deploy does under fire-and-forget

- Management environments first, then operational ones.
- An agent of a cloud this job holds no credentials for is skipped with a notice
  (`reason: 'missing-credentials'`), and the deploy goes on with the others.
- An operational agent whose management agent has not completed its
  initialization on that cloud is skipped with a notice (`'pending-management'`)
  rather than failing the run; the operational environment is still written. The
  next run after the management initialization completes picks it up, so a daily
  scheduled run settles a new tree. `pendingManagement: 'fail'` throws instead.
- The order of an environment's agents is not a change: a deploy keeps the stored
  order when only the order differs, so it never flips between runs.
- `deploy` resolves to `{started, completed, inProgress, skipped}`.
- `environments.updateAgents(tree, {providerCredentials, reporter})` behaves the
  same way in a per-cloud job: it updates the job's own cloud's agents, sending
  the same credential headers as `initialize`, and skips the others with a
  notice. It resolves to `{started, skipped}`.

`cloud.environments.plan(trees)` previews the same decisions read-only: create
(`+`), update (`~`, with the changed fields), unchanged (`=`, with the status and
initialized clouds), or refused (`!`, an operational `networkTier` the stored
management tier would override; `plan.refused` is then true).
`formatEnvironmentPlan(plan)` renders it as lines, `environmentPlanMarkdown(plan)`
as a step-summary section.

## Catalogue

The blueprint references the **Component** in the left column; a Live System selects any **Offer** beneath it. Offers with no provider are vendor-neutral self-hosted (run on any cluster).

An offer's config keys, their types and which are required are generated from the parameter contract its agent publishes, so they are exactly the keys the agent reads. A component's neutral setters reach the agent under its own keys (`withSize` becomes `instanceType` on `Ec2Instance`), and one the selected offer's agent cannot honor (`withTags` on `AwsVpc`) is refused by `toLiveSystem` rather than sent unread; see [`docs/offer-contracts.md`](docs/offer-contracts.md). The Hetzner and VMware offers, whose agents publish no contract yet, are hand-written.

`VsphereVm` takes `template`, `cluster`, `datastore` and `datacenter` (all required: the vSphere agent refuses a VM without them, and `toLiveSystem` does too), and optionally `folder` (VM folder path, the datacenter root when unset) and `userData`. The SDK has no `VsphereSubnet` offer, which is what lets the agent inherit `datacenter`, so it is required here.

On OpenShift a `LoadBalancer`'s subnet is a MetalLB IP address pool: select `OpenshiftIpAddressPool` for it (`addresses`, or the Subnet's `withCidrBlock`), and an `OpenshiftService` of `serviceType: 'LoadBalancer'` takes its address from that one pool. A ClusterIP or NodePort `OpenshiftService` takes no address and declares no subnet.

### NetworkAndCompute

| Component | AWS | Azure | GCP | OCI | Hetzner | VMware | RedHat (OpenShift) |
|---|---|---|---|---|---|---|---|
| `VirtualNetwork` | `AwsVpc` | `AzureVnet` | `GcpVpc` | `OciVcn` | `HetznerNetwork` | `VspherePortGroup` | — |
| `Subnet` | `AwsSubnet` | `AzureSubnet` | `GcpSubnet` | `OciSubnet` | `HetznerSubnet` | `VsphereVlan` | `OpenshiftIpAddressPool` |
| `SecurityGroup` | `AwsSecurityGroup` | `AzureNsg` | `GcpFirewall` | `OciSecurityList` | `HetznerFirewall` | — | `OpenshiftSecurityGroup` |
| `VirtualMachine` | `Ec2Instance` | `AzureVm` | `GcpVm` | `OciInstance` | `HetznerServer` | `VsphereVm` | `OpenshiftVm` |
| `ContainerPlatform` | `Eks`, `EcsCluster` | `Aks`, `AzureContainerAppsEnvironment` | `Gke` | — | — | — | — |
| `LoadBalancer` | `AwsLb` | `AzureLb` | `GcpGlb` | — | — | — | `OpenshiftService` |

Two more `ContainerPlatform` offers are managed Kubernetes (KaaS) of providers that are not columns above:
`ArubaKaas` (Aruba) and `FractalKaaS` (Fractal KaaS on WIIT, Talos on OpenStack). Both emit `NetworkAndCompute.PaaS.Kubernetes`.
A Fractal Cloud managed service (`FractalValkey`, `FractalKafka`, ...) runs on such a cluster of its own Live System when it
depends on one — that agent finds it by that exact type and reads the kubeconfig only the Aruba and WIIT agents publish.
With no cluster dependency, the platform places the service on its family's designated cluster (aria-agent-fractalcloud
v0.2.x, `FRACTALCLOUD_SERVICE_CLUSTERS`; the Kafka, Valkey, FerretDB, OpenSearch, Artemis and MinIO families), in a
namespace of its own, invisible to the customer. Spark, Unity Catalog and Mlflow are never designated and always need
their own cluster. A designated-family service wired to another `ContainerPlatform` (`Eks`, `Aks`, `Gke`,
`EcsCluster`, `AzureContainerAppsEnvironment`, referenced or not) and to no `ArubaKaas` or `FractalKaaS` cluster is
refused: the SDK will not let the platform silently place it somewhere else than it was wired. A topic, queue or bucket
runs on its parent's cluster, so one the agent would place elsewhere is refused. A `FractalMlflow` cannot use an artifact
store that depends on no cluster.

**Limit:** cross-cluster credentials are not available yet, so nothing can consume a service on a designated cluster.
A link to a service that depends on no cluster (or to its topics, queues and buckets) is refused. To link to a service,
make it and its consumer depend on a `FractalKaaS` or `ArubaKaas` cluster of your own Live System.

`WiitKaas` is a deprecated alias of `FractalKaaS`, removed in 4.0.0.

`FractalKaaS({serviceProject: 'billing'})` builds the cluster as the one cluster of a service, in an OpenStack project
of its own (`fc-svc-billing`) with that service's quotas and a network from the environment's IPAM. The name is a
lower-case DNS label of 2 to 22 characters. It is **fixed after creation**, and a cluster built without it cannot get it
later. A service has one cluster. The agent refuses the setting unless its operator has enabled service projects and set
quotas for that service.

### CustomWorkloads

| Component | AWS | Azure | GCP | RedHat | Self-hosted |
|---|---|---|---|---|---|
| `Workload` | `EcsService` | `AzureContainerApp` | `CloudRun` | `OpenshiftWorkload` | `K8sWorkload` |
| `Function` | `AwsLambda` | `AzureFunction` | `GcpFunction` | — | — |

A `K8sWorkload` pulls a private image (`withImage`) with an environment secret
holding a Docker config JSON for its registry (caas-k8s v1.17.0). Name the
secret in `containerImageCredentials` and grant it with `withEnvironmentSecrets`:

```ts
K8sWorkload({containerImageCredentials: 'docker-hub-pull'})
  .withEnvironmentSecrets(['docker-hub-pull']);
```

### Storage

| Component | AWS | Azure | GCP | Aruba | RedHat | Self-hosted |
|---|---|---|---|---|---|---|
| `ObjectStorage` | `AwsS3` | `AzureBlob` | `GcsBucket` | — | `OpenshiftPersistentVolume` | `MinIO` |
| `RelationalDbms` | `AwsRdsPostgresDbms` · `AwsRdsMySqlDbms` | `AzurePostgresDbms` | `GcpPostgresDbms` | `ArubaMySqlDbms` | — | — |
| `RelationalDatabase` | `AwsRdsPostgresDatabase` · `AwsRdsMySqlDatabase` | `AzurePostgresDatabase` | `GcpPostgresDatabase` | — | — | — |
| `Search` | — | — | — | — | — | `StorageOpenSearch` |
| `KeyValueDbms` | — | — | — | — | — | — |
| `DocumentDbms` | — | — | — | — | — | — |
| `BlockVolume` | — | — | — | — | — | — |

> `RelationalDatabase` components added under a DBMS via an operation are emitted by the **DBMS's own offer** in its vendor family — selecting `AzurePostgresDbms` makes its databases `AzurePostgresDatabase`. They are not independently offer-selected.

`KeyValueDbms`, `DocumentDbms`, `BlockVolume`, `DataCatalog` and `DataCatalogTable` can be authored
in a blueprint, but no SDK offer satisfies them yet, so a Live System cannot select one. A
`DataCatalogTable` depends on the `DataCatalog` it is created with. Consumers link to them with
`KeyValueDbmsLink` and `DocumentDbmsLink` (both `@experimental`), `DataCatalogLink` and
`DataCatalogTableLink`.

#### Managed-service settings

`KeyValueDbms`, `DocumentDbms`, `DataCatalog`, `Search`, `ObjectStorage`, `Datalake`,
`DistributedDataProcessing` and `Broker` lock four guardrails: `withHaLayout({replicas,
spreadZones})`, `withBackupPolicy({schedule, retentionDays})`, `withMaintenanceWindow({start,
durationHours})` and `withVersionLine('9.1')`. `spreadZones: false`, or leaving it out, asks for
nothing; only `true` is a requirement.

Every existing offer of those components reads or refuses each setting, so none reaches an agent
unread. `MinIO` sends the layout's `replicas` as `servers` and `StorageOpenSearch` as `replicas`;
both refuse fewer than one replica and refuse `spreadZones: true`, which their agent does not
promise. Every other existing offer refuses all four settings, naming the reason. Where a FractalCloud
service publishes config keys for the same thing (`replicas`, `backupSchedule`, `maintenanceWindow`,
`versionChannel`, ...), the refusal names them: set those on the offer.

#### Reaching a FractalCloud service from outside its cluster (`externalAccess`)

Off unless you turn it on. When it is on, the service's client endpoint is published on a load balancer
address of its cluster, with TLS only:

```ts
FractalValkey({
  externalAccess: true,
  externalNames: ['valkey.example.net'],
  externalSourceRanges: ['203.0.113.0/24'],
});
```

> **Every address in `externalSourceRanges` can reach the service.** List only the networks your clients
> come from. Authentication still applies, but the endpoint is exposed to all of them.

| Offer | Endpoint | A linked component's credential |
|---|---|---|
| `FractalValkey` | Valkey (RESP) over TLS | a client certificate |
| `FractalFerretDb` | MongoDB wire protocol over TLS | a short-lived password |
| `FractalOpenSearch` | REST API over HTTPS, port 9200 | a client certificate |
| `FractalKafka` | Kafka over TLS, port 9095 | a client certificate |
| `FractalArtemis` | AMQPS | a client certificate |
| `FractalUnityCatalog` | REST API over HTTPS, port 443 | a token |

No other offer has it: not the Spark platform, not the datalake, not object storage.

**Credentials.** `externalAccess` is useful only together with a component of the same Live System, on the
service's own cluster, that links to it: your outside client connects with that component's credential.
Fractal Cloud issues no credential to an outside client itself, so without such a link your client has
nothing to authenticate with, and the SDK does not hand the component's credential to you. Link to what
grants access: a topic for `FractalKafka` (a link to the Kafka cluster itself grants nothing), a queue or
topic for `FractalArtemis`, the service itself for the others (for `FractalUnityCatalog` with
`tokenMode: 'minted'`, the server, not only a table). Credentials expire and are renewed (24 hours by
default), so the client has to pick up the new one. A Kafka subscriber's consumer groups must start with
`<component id>-`.

**`externalNames`** (1 to 10) are the DNS names clients use; the server certificate carries them. Lower-case
DNS names, no addresses, no wildcards, no duplicates. Point a DNS record (or a hosts entry) for each at the
address in the component's `externalAddresses` output; `externalHostnames` and `externalPort` are reported
too. The SDK creates no DNS record.

**`externalSourceRanges`** (1 to 20) are CIDR ranges written with their network address (`10.1.2.0/24`, not
`10.1.2.3/24`), IPv6 in its shortest lower-case form. IPv4-mapped IPv6 ranges are not accepted. A list that
admits every IPv4 or every IPv6 address is refused, whether it is `0.0.0.0/0`, `::/0` or several ranges that
add up to all of it (`0.0.0.0/1` with `128.0.0.0/1`).

**Kafka.** The first name is the bootstrap name and needs a domain (`kafka.example.net`), its first label at
most 52 characters. Each broker advertises a sibling name (`kafka-0.example.net`, `kafka-3.example.net`, ...)
that needs its own DNS record; the `externalBrokers` output lists them, and `externalBootstrapServers` the
address to connect to. Do not list a broker's name in `externalNames`. Kafka takes one load balancer
address for the bootstrap and one per broker.

**Limits.**

- The service needs a `FractalKaaS` or `ArubaKaas` cluster of your own Live System. A standalone service is
  refused: outside clients cannot get a credential for it yet.
- The agent refuses external access when it runs without access control.
- Source ranges are not the only gate: the cluster's own load balancer settings also decide whether an
  address outside can reach the endpoint.
- Each published endpoint takes a load balancer address from its cluster. A service waits, not ready, until
  one is free.
- Setting `externalAccess` back to `false`, or removing it, removes the endpoint and its address. An address
  you pointed DNS at may not come back.
- `externalNames` and `externalSourceRanges` without `externalAccess` are refused. With an explicit
  `externalAccess: false` they are accepted and ignored. `secretRef(...)` is not accepted for any of the three.

#### Settings to change with care

The SDK passes these to the agent as written. Behavior below is that of aria-agent-fractalcloud 0.2.1.
Not every offer has every key; the offer's config type lists what it has.

> **`restoreId` with `restoreBackupId` replaces the service's data** with the backup's. Writes made after
> that backup are lost, and there is no undo.

- **Restore.** A `restoreId` runs once; a new restore needs a new one. Do not write to the service until the
  `restoreStatus` output is `Succeeded`: until then the restore may be applied again. A component deleted and
  created again with the same declaration restores again. A restore still running after a day is reported
  `Failed`, which does not mean it stopped: check the restore on the cluster before writing. A Valkey
  restore that takes longer than the agent's reconcile timeout (30 minutes by default) is started over on
  every pass and never completes; what is written meanwhile is lost.
- **`backupRetentionDays`.** Lowering it deletes older backups. So does removing it, if you had set more than
  the default of 14 days.
- **`backupSchedule`** changes when backups are taken. No value turns backups off; removing it goes back to
  `0 1 * * *`. Backups need a backup location on the Live System.
- **`replicas`** costs more when raised. Lowering it is applied on `FractalValkey`, `FractalFerretDb` and
  `FractalUnityCatalog` and reduces their redundancy; take a backup first. It is refused on Kafka (any change
  after creation), Artemis, and on OpenSearch for nodes that have run. It must be odd on Kafka and even on
  Artemis; `toLiveSystem` refuses the other.
- **`brokers`** (Kafka) must be left out or equal to `replicas` (3 by default). Fewer than `replicas` is not a
  valid cluster. More is refused by `toLiveSystem` for now: agent 0.2.1 cannot manage a cluster after it
  scales beyond `replicas`. To get more brokers, set `replicas` when you create the cluster.
- **`storage`** costs more, and volumes do not shrink: a smaller size is refused (Kafka, FerretDB, Unity
  Catalog). Valkey's size is fixed at creation. Do not change `storage` on a running OpenSearch.
- **`cpu` and `memory`** cost more when raised, and changing them restarts instances, in the maintenance
  window where the service has one. Set both together.
- **`retentionMs`** (Kafka topic). Lowering it deletes records older than the new value. Removing it goes
  back to 7 days.
- **`replicas` on a Kafka topic.** `1` means a single copy of the data. Set it when you create the topic;
  changing it later may move no data.
- **`versionChannel`** upgrades the service. Treat it as one-way: going back is refused or not possible.
- **`maintenanceWindow` and `maintenanceWindowHours`** decide when disruptive work may happen.
- **`tokenMode`** (Unity Catalog). Changing it on a running server restarts it **at once**, outside any
  maintenance window, and moves every consumer. With `minted`, only a component that links to the server
  itself gets a token; a component that links only to a table does not.

On `FractalKaaS`: `upgradeHold: true` pauses a version upgrade in progress. No further node is upgraded and
nodes already upgraded stay so: the cluster stays partly upgraded until you remove it. `authoritativeDns`
serves DNS from the cluster; with `public: true` it answers on public addresses, by default to every address.

#### Amazon RDS: requiring TLS (`requireSecureTransport`)

`AwsRdsPostgresDbms` and `AwsRdsMySqlDbms` accept `requireSecureTransport?: boolean`.
It has **no default**, and the SDK sends it only when you set it:

| Value | What the agent does |
|---|---|
| unset | A **new** database gets the agent's parameter group that requires TLS (`rds.force_ssl=1` / `require_secure_transport=1`); an **existing** one is left as it is. |
| `true` | Also attaches that group to an existing database on its engine's default group. RDS applies it at the next reboot, which the agent does not force. |
| `false` | Never sets the group up. A group attached earlier is not detached. |

```ts
AwsRdsPostgresDbms({requireSecureTransport: true})
```

Turning it on for an existing database breaks every client that connects without
TLS once the database reboots. A database on an operator's own parameter group keeps
it; set the TLS parameter there. Anything other than a boolean is refused while the
Live System is built.

> Requires fractal-cloud-agents v8.22.1 deployed.

#### `StorageOpenSearch` (`Storage.CaaS.OpenSearch`, caas-k8s agent)

OpenSearch installed by Helm on the cluster it depends on, with the security plugin
on: the agent generates the admin password and a private CA, kept in Secrets in the
release namespace (no demo certificates, no default password). Every key is optional:

| Key | Type | Default |
|---|---|---|
| `namespace` | string | `opensearch` |
| `replicas` | number | `3` |
| `storage` | string | `100Gi` (per node) |
| `storageClassName` | string | resolved as for `GrafanaLoki` |
| `memory` / `cpu` | string | chart default |
| `dashboards` | boolean | `false`: install OpenSearch Dashboards |
| `values` | object | chart values deep-merged over the agent's |

A consumer (a `K8sWorkload`, `Jaeger`, ...) links to it with `searchLinkSettings`:

```ts
bp.link(orders, search, searchLinkSettings({access: 'read-write', indexPrefix: 'orders-'}));
```

`access` (`read`, `write`, `read-write`) is required; `indexPrefix` defaults to
`<consumerId>-` and takes lower-case letters, digits and `-_.` only. The OpenSearch
component does the link work: it makes the consumer its own user, with a role on
`<indexPrefix>*` only, and puts the password and the CA (keys `password`, `ca.crt`) in
a Secret in the consumer's namespace. A `K8sWorkload` receives `SEARCH_URL`,
`SEARCH_USERNAME`, `SEARCH_PASSWORD_REF`, `SEARCH_INDEX_PREFIX` and `SEARCH_CA_REF`. The
target may be a reference to another Live System's OpenSearch.

### Messaging

| Component | Azure | GCP | Self-hosted |
|---|---|---|---|
| `Broker` | `AzureServiceBus` | `GcpPubSub` | `Kafka` |
| `MessagingEntity` | `AzureServiceBusTopic` | `GcpPubSubTopic` | `KafkaTopic` |

`EmailSender` (AWS only): `AwsSesIdentity`.

#### `AwsSesIdentity` (`Messaging.PaaS.AwsSesIdentity`, AWS agent)

An SES v2 domain identity with Easy DKIM. `domain` is required; `mailFromSubdomain`
(one DNS label) sets a custom MAIL FROM `<label>.<domain>`, and unset or blank keeps
SES's own. Values are read as the agent reads them: trimmed, lower case, without a
trailing dot.

```ts
const mail = bp.add(EmailSender({id: 'mail'}));
// ...
select: {mail: AwsSesIdentity({domain: 'example.com', mailFromSubdomain: 'bounce'})}
```

The agent writes no DNS. It publishes `dkimRecords` (three CNAMEs) and, with a MAIL
FROM subdomain, `mailFromRecords` (MX and SPF), and stays `Instantiating` until SES
has verified them. Needs fractal-cloud-agents with agents #829.

**Production access.** SES starts every account in the sandbox (verified recipients
only, low quota). `productionAccess: true` has the agent request production access
once, with `websiteUrl` (http(s)) and `useCaseDescription`, both required then, plus
`mailType` (`TRANSACTIONAL` default, or `MARKETING`) and `contactLanguage` (`EN`
default, or `JA`). AWS reviews it in a Support case; the agent publishes
`productionAccessStatus` (`Sandbox`, `Pending`, `Granted`, `Denied`, `Failed`) and
does not send the request again (a denial is answered in its case).

```ts
AwsSesIdentity({
  domain: 'example.com',
  productionAccess: true,
  websiteUrl: 'https://example.com',
  useCaseDescription: 'Order receipts and password resets to our customers; bounces and complaints suppressed.',
})
```

> [!WARNING]
> Production access is **account-wide and per region**: it applies to every SES
> identity of the AWS account in that region, not only this one. It cannot be
> reverted: setting `productionAccess` back to `false` changes nothing, the agent
> only warns.

Needs fractal-cloud-agents with agents #831, and the agent role's
`ses:GetAccount` / `ses:PutAccountDetails` (fractal-environments #511, applied by an
environment update).

#### Service Bus namespace SKU (`skuTier`)

`AzureServiceBus` accepts `skuTier?: 'Basic' | 'Standard' | 'Premium'` and **defaults
to `Standard`** as of 2.4.5. Read this before upgrading across that version.

> [!WARNING]
> **Changing the SKU of a namespace that is already deployed DELETES it.** The Azure
> agent treats any difference between the requested tier and the live namespace's
> tier as an unrecoverable state: it issues an ARM delete and re-creates on the next
> reconcile pass. The namespace and every queue, topic, subscription and enqueued
> message go with it. There is no in-place SKU update path.
>
> A namespace created before 2.4.5 sits at the agent's own default, **Basic**. The
> first deploy after upgrading therefore destroys it unless you pin the tier:
>
> ```ts
> AzureServiceBus({skuTier: 'Basic'})
> ```

Why the default is `Standard`: a Basic namespace cannot host a topic at all (ARM
rejects the create with 400 SubCode=40000), and `AzureServiceBusTopic` is the only
Azure `MessagingEntity` in this catalogue. Basic namespaces do support **queues**,
but the platform's queue implementation always sets `autoDeleteOnIdle`, which Basic
does not support — so no entity the platform itself creates can live on Basic.

Basic is still the right choice for one shape: provisioning the namespace as
infrastructure and creating queues at runtime from the application
(`ServiceBusAdministrationClient.createQueue`, or framework auto-creation). Basic
carries no monthly base fee where Standard does, so pass `skuTier: 'Basic'`
explicitly for that shape — otherwise the default adds a per-namespace charge.

If an architect locks the tier on the `Broker` component
(`Broker({id: 'broker'}).withTier('Basic')`), that locked guardrail decides the SKU,
and an offer-level `skuTier` contradicting it throws rather than silently discarding
one of the two intents.

### BigData

| Component | AWS | Azure | GCP | Self-hosted |
|---|---|---|---|---|
| `DistributedDataProcessing` | `AwsDatabricks` | `AzureDatabricks` | `GcpDatabricks` | — |
| `ComputeCluster` | `AwsDatabricksCluster` | `AzureDatabricksCluster` | `GcpDatabricksCluster` | `CaaSSparkCluster` |
| `DataProcessingJob` | `AwsDatabricksJob` | `AzureDatabricksJob` | `GcpDatabricksJob` | `CaaSSparkJob` |
| `MlExperiment` | `AwsDatabricksMlflow` | `AzureDatabricksMlflow` | `GcpDatabricksMlflow` | `CaaSMlflow` |
| `Datalake` | `AwsS3Datalake` | `AzureDatalake` | `GcpDatalake` | — |
| `DataCatalog` | — | — | — | — |
| `DataCatalogTable` | — | — | — | — |

### APIManagement

| Component | AWS | Azure | GCP | Self-hosted |
|---|---|---|---|---|
| `ApiGateway` | `AwsCloudFront` | `AzureApiManagement` | `GcpApiGateway` | `Ambassador` · `TraefikGateway` · `Traefik` (deprecated) |

`Traefik` (`APIManagement.CaaS.Traefik`) is deprecated: since fractal-cloud-agents v8.48.0 the
Java agents keep it for the bootstrap Live System only, so a customer Live System using it is
never reconciled. Use `TraefikGateway`.

#### `AwsCloudFront` origins

A distribution serves exactly one of: a linked `AwsS3` bucket (a static site), a
linked `TraefikGateway` or `Traefik` (a VPC origin), an `originDomain`, or
`redirectTo`. For a static site, link the distribution to the bucket with
`{access: 'read'} satisfies ObjectStorageLink` (`read-write` is accepted and granted
read only; the bucket may be a reference). The agent serves it through an origin
access control, with directory indexes and compression. Optional site keys, sent only
when set and accepted only with a bucket origin:

| Key | Default |
|---|---|
| `defaultRootObject` | `index.html` (the object for `/` and every `<path>/`) |
| `spaFallback` | unset: answer a missing key with the root object and 200 when `true` |
| `errorDocument` | unset: the object served with 404 for a missing key; excludes `spaFallback` |

Object keys are letters, digits and `._/-`, with no leading `/` or `.`, no `..`, at
most 255 characters. A bucket and a distribution that both declare `region`
differently are refused. The bucket origin and its keys need cloud agents v8.22.0 or
later.

#### `TraefikGateway` (`APIManagement.CaaS.TraefikGateway`, caas-k8s agent)

Traefik v3.6 installed by Helm on the cluster. On EKS it sits behind an internal
NLB that stays TCP only. List values are arrays in the SDK and travel
comma-separated. Defaults are the agent's; the SDK sends only what you set.

| Key | Type | Default |
|---|---|---|
| `namespace` | string | `traefik` |
| `replicas` | number | `2` |
| `chartVersion` | string | `39.0.9` (Traefik v3.6.15) |
| `host` | string | none (default host of every route) |
| `internalLoadBalancer` | boolean | `true` |
| `tlsCertificateArn` | string | none (NLB TLS listener; not behind a CloudFront VPC origin, not with Traefik TLS) |
| `acmeEmail` | string | none: ACME account email of the gateway's own issuer |
| `acmeServer` | `'production' \| 'staging' \| 'https://...'` | `production` |
| `tlsSecretName` | string | none: an operator-provided certificate Secret; turns the gateway's own issuance off |
| `tlsClusterIssuer` | string | **deprecated, ignored** by the agent (warning `TlsClusterIssuerIgnored`) |
| `tlsHosts` | string[] | `[host]`: exact names or `*.one-label` wildcards; must cover `host`, every route host and every viewer host CloudFront forwards |
| `plainHttp` | boolean | `true` without TLS, `false` with TLS (`false` without TLS is refused) |
| `entryPointIdleTimeoutSeconds` | number | `75` |
| `loadBalancerSourceRanges` | string[] (CIDRs) | none |
| `forwardAuthAddress` | string (http(s) URL) | none = no ForwardAuth |
| `forwardAuthRequestHeaders` | string[] | `authorization,cookie,x-clientid,x-clientsecret,origin` |
| `forwardAuthResponseHeaders` | string[] | `x-jwt` |
| `forwardAuthForwardBody` | boolean | `true` |
| `forwardAuthMaxBodySize` | number | `1048576` |
| `forwardAuthExemptComponentIds` | string[] | none: workloads whose own routes skip ForwardAuth, a bare component id of the gateway's Live System or `<liveSystemId>/<componentId>` |
| `forwardAuthExcludedPrefixes` | — | **removed** from the agent; setting it is refused (a type error, and refused at runtime) |
| `values` | object | none (chart values deep-merged over the agent's) |

Traefik terminates TLS itself with an operator's Secret (`tlsSecretName`) or with a
certificate the gateway issues itself: TCP 443 passes through the NLB to `websecure`,
which is what a CloudFront VPC origin can reach with `originProtocol: 'https'`. To
move a gateway to TLS without downtime, enable it with `plainHttp: true`, switch
CloudFront to `https`, then drop `plainHttp`.

**The gateway's own certificate.** The gateway issues one (ACME DNS-01) when it has
TLS hosts (`tlsHosts`, or `host`), no `tlsSecretName`, and its component's `dnsZones`
grant it TXT write on the zone of at least one host (the zone needs a `componentAccess`
ceiling allowing it, and `recordManagement: 'lax'`). The agent runs one cert-manager
per cluster, shared by its gateways, and solves the challenges with the gateway's own
grant: no zone role is configured by hand, and there is no cert-manager offer any
more. The certificate names the hosts a grant covers (the longest zone containing a
host covers it; `*.a.b` needs `a.b`); the agent warns about each other host
(`TlsHostNotCovered`), and the gateway stays in progress while a grant is pending.

```ts
// blueprint
const gateway = ApiGateway({id: 'gateway'}).withDnsZones([
  {name: 'example.com', access: {TXT: 'write'}},
]);
// Live System
TraefikGateway({
  host: 'api.example.com',
  acmeEmail: 'platform@example.com',
  plainHttp: true,                        // only while CloudFront still uses http
  forwardAuthAddress: 'http://ocelot.security.svc.cluster.local:8080/',
  forwardAuthExemptComponentIds: [`${liveSystemIdOf(platform, 'ocelot')}/ocelot`],
});
```

`tlsClusterIssuer` is deprecated: the agent ignores it, with a warning. A gateway that
served TLS from it keeps serving that certificate, and moves it to its own issuer once
its grant is in force, so dropping `tlsClusterIssuer` in the same change that adds
`dnsZones` keeps TLS. The agent requests no certificate from `tlsClusterIssuer`, so it is
no certificate source: a gateway whose only source it is is refused when the Live
System is built (set `dnsZones` with TXT write on the zone of its hosts, or
`tlsSecretName`).

While a gateway moves to its own issuer, the agent reports these warnings on it:
`TlsServedFromRetiredIssuer` (it still serves a Certificate of the retired issuer),
`CertManagerAdoptionHeld` (it could issue, but other Certificates still use the retired
issuer, so cert-manager's move is held) and, on delete, `CertManagerIdentityKept` (the
cluster's shared cert-manager and its identity stay for other gateways, or the cluster
is gone). A leftover `CertificateManager` component reports `RetiredOffer`.

An empty list is refused for every list key: it would travel blank, which the agent
reads as unset and replaces with its default. Path prefixes no longer exempt a workload route: the
old default `/grafana/`, `/prometheus/`, `/alertmanager/` exemptions are gone, so
those routes are authenticated unless their workload is listed.

With TLS, every route host a workload link names (`routes.<n>.host`) and, while
CloudFront reaches the gateway over `https`, every `AwsCloudFront` alias must be
covered by the certificate (`tlsHosts`, else `host`; `*.parent` covers exactly one
label), checked when the gateway is in the same Live System. An `AwsCloudFront`
that reaches a same-Live-System gateway without TLS over `https` (its default) is
refused: that load balancer has no listener on 443.

Refused while building the Live System: `tlsClusterIssuer` as the only certificate
source, `tlsHosts` without a certificate source (no `tlsSecretName`, and no `dnsZones`
with TXT write on the zone of a host: the agent refuses it rather than serve plain HTTP), `plainHttp: false` without
TLS, `tlsCertificateArn` with Traefik TLS, TLS without `tlsHosts` or `host`, a
malformed certificate host, a `host` the certificate does not cover, an invalid
Kubernetes name, an exempt id that starts or ends with `/`, and a source range that
is not a CIDR.

Output fields: `namespace`, `serviceName`, `releaseName`, `host`, `entryPoint`
(`web` while plain HTTP is served, else `websecure`), `loadBalancerHostname`,
`forwardAuthEnabled`, `forwardAuthMiddlewareName` / `forwardAuthMiddlewareNamespace`
(with ForwardAuth), `forwardAuthExemptComponents` (always, qualified), `tlsEnabled`
and `plainHttpEnabled` (always), `tlsEntryPoint`, `tlsSecretName`, `tlsHosts`,
`tlsCertificateExpiresAt` (with TLS), `tlsCertificateName` (when the gateway
requested the Certificate), `certManagerRelease` and `clusterIssuerName` (when it
issues its own), and the identity its DNS zone grants go to (`workloadRoleArn` on EKS,
`workloadServiceAccount` on GKE, `workloadPrincipalId` and `workloadClientId` on
AKS). The gateway stays in progress until the served certificate covers every
certified host and has not expired.

### Observability (self-hosted, CaaS)

`Monitoring.withScrapeInterval` and `Tracing.withSamplingRate` are deprecated: no
agent reads `scrapeInterval` or `samplingRate`, so every Monitoring and Tracing offer
refuses a Live System that sets them instead of letting the platform drop them.

| Component | Offer |
|---|---|
| `Monitoring` | `KubePrometheusStack` · `SqsExporter` · `Prometheus` (deprecated) |
| `Tracing` | `GrafanaTempo` · `Jaeger` (deprecated) |

`Prometheus` and `Jaeger` are deprecated: fractal-cloud-agents v8.48.0 retired the Java
agents' ownership of `Observability.CaaS.Prometheus` and `Observability.CaaS.Jaeger`, so a
Live System using either is stored and never reconciled. Use `KubePrometheusStack` and
`GrafanaTempo`.
| `Logging` | `GrafanaLoki` |
| `LogShipper` | `GrafanaAlloy` |
| `Visualization` | `Grafana` |

`LogShipper` (`Observability.LogShipper`) collects the logs of the container platform
it runs on and forwards them to a logging backend. It stores nothing, so it has no
retention. Its one blueprint dependency is the `ContainerPlatform`
(`LogShipper({id: 'shipper'}).dependsOn(platform)`).

`Visualization` (`Observability.Visualization`, published as
`Observability.CaaS.Visualization`) shows the metrics, logs and traces of the
components it links to. It has no neutral parameters; its one blueprint
dependency is the `ContainerPlatform`.

Point `GrafanaAlloy` at Loki with `lokiPushUrl`:
`GrafanaAlloy({lokiPushUrl: 'http://loki.monitoring.svc.cluster.local:3100/loki/api/v1/push'})`.
That is the `pushUrl` output of a `GrafanaLoki` component in the `monitoring` namespace
(`http://loki.<namespace>.svc.cluster.local:3100/loki/api/v1/push`). Alloy only checks
the URL's syntax, so a wrong one loses logs silently. A hard-coded `lokiPushUrl` does
not follow the Loki if it moves and gives no start-up ordering; the dependency path
below does.
Alternatively, the shipper may also `dependsOn(logs)`, the `Logging` component that
`GrafanaLoki` fills, and Alloy then uses that Loki's `pushUrl`. That is an extra
Live-System-level dependency which the web editor cannot express: the catalogue
models `LogShipper` with the container platform as its only dependency, so the
component renders outside its platform group in the web canvas.

#### `Jaeger` (`Observability.CaaS.Jaeger`, cloud agents; deprecated)

No agent reconciles it since fractal-cloud-agents v8.48.0; use `GrafanaTempo`. Jaeger v2 keeps its traces in OpenSearch. Link it to exactly one `StorageOpenSearch`
component (or a reference to one) with `access: 'read-write'`, and make it depend on
that component; the link's `indexPrefix` defaults to `<id>-jaeger-`. Its only key is
`namespace`.

```ts
const search = bp.add(Search({id: 'search'}).dependsOn(platform));
const traces = bp.add(Tracing({id: 'traces'}).dependsOn(platform).dependsOn(search));
bp.link(traces, search, searchLinkSettings({access: 'read-write'}));
```

#### The caas-k8s Grafana stack

Installed by the caas-k8s agent with Helm; namespace default `monitoring`. No
CloudWatch anywhere: Grafana has no CloudWatch datasource. The retention is the
component's neutral `withRetentionDays` (sent as `retentionDays`), not an offer key.

| Offer | Keys (agent defaults) | Links and dependencies |
|---|---|---|
| `KubePrometheusStack` (`Observability.CaaS.KubePrometheusStack`) | `namespace`, `storageClassName` (see below), `prometheusStorageGi` (`50`), `lokiUrl` / `tempoUrl` (the Loki / Tempo service in the namespace; `none` = no datasource), `alertRules`, `alertmanagerConfig`, `values`, `bundledGrafana` (`true`; `false` = no Grafana in the stack, below); `retentionDays` `15` | optional route link to a `TraefikGateway` for Grafana (below) |
| `GrafanaLoki` (`Observability.CaaS.GrafanaLoki`) | `namespace`, `storageClassName` (see below), `values`; `retentionDays` `14` | exactly one link to an `AwsS3` bucket with `{access: 'read-write'}` |
| `GrafanaTempo` (`Observability.CaaS.GrafanaTempo`) | as Loki; `retentionDays` `7` | as Loki |
| `GrafanaAlloy` (`Observability.CaaS.GrafanaAlloy`), on `LogShipper` | `namespace`, `lokiPushUrl` (none = the `pushUrl` of the Loki it depends on), `values` | a dependency on a `GrafanaLoki` component, unless `lokiPushUrl` is set |
| `Grafana` (`Observability.CaaS.Grafana`), on `Visualization` | `googleClientId`, `allowedDomains` (required), `hostedDomain`, `admins`, `plugins`, `dashboards`, `datasources`, `secretEnv` (the Google client secret, below), `namespace`, `storageClassName`, `storageGi` (`10`), `retainStorageOnDelete`, `values` | links to the `KubePrometheusStack`, `GrafanaLoki` and `GrafanaTempo` it reads (each a datasource, uid = component id); a dependency on the `ContainerPlatform`; optional route link to a `TraefikGateway` |

Without `storageClassName`, `KubePrometheusStack`, `GrafanaLoki` and `GrafanaTempo`
on EKS use `fractal-gp3`, which the agent creates when absent (encrypted gp3, EKS
Auto Mode's EBS CSI driver, `WaitForFirstConsumer`), provided that CSI driver
exists; otherwise their volumes are ephemeral, so set `storageClassName` on EKS
without Auto Mode. The class chosen is published as the `storageClassName` output
and kept: a release installed before that output stays ephemeral.

Grafana can be routed through a `TraefikGateway` with the workload route link:

```ts
bp.link(prometheus, gateway, gatewayRouteSettings({routes: [{prefix: '/grafana/'}]}));
```

The agent routes to `kps-grafana:80` and strips the sub-path, which must end with
`/` (a `rewritePath` is refused); the route goes through ForwardAuth unless the
gateway's `forwardAuthExemptComponentIds` lists the stack. `KubePrometheusStack`
then publishes `gatewayRoutes`.

The stack reads no environment secrets (caas-k8s v2.0.0). For Google sign-in,
dashboards as code and admins, turn the bundled Grafana off and add a
`Visualization` component with the `Grafana` offer. Its only secret is the
Google client secret: `secretEnv` maps `GF_AUTH_GOOGLE_CLIENT_SECRET` to a
`secretRef`, and `withEnvironmentSecrets` grants it. A raw value, any other
variable, an ungranted secret and an admin outside `allowedDomains` are refused.
With `bundledGrafana: false` the stack refuses `lokiUrl`, `tempoUrl` and
`values.grafana`. `dashboards` and `datasources` are carried as given; the agent
checks their shape.

```ts
const grafana = bp.add(Visualization({id: 'grafana'}).dependsOn(platform));
bp.link(grafana, metrics, {});
bp.link(grafana, gateway, gatewayRouteSettings({routes: [{prefix: '/grafana/'}]}));
// select:
metrics: KubePrometheusStack({bundledGrafana: false}),
grafana: Grafana({
  googleClientId: '123456789012-abc.apps.googleusercontent.com',
  allowedDomains: ['example.com'],
  admins: ['ops@example.com'],
  secretEnv: {GF_AUTH_GOOGLE_CLIENT_SECRET: secretRef('grafana-google')},
}).withEnvironmentSecrets(['grafana-google']),
```

The `Grafana` offer routes as the stack's bundled Grafana: the agent strips the
sub-path, which must end with `/` (a `rewritePath` is refused). The prefix becomes
Grafana's `root_url`, so it may hold only letters, digits, `.`, `_`, `~`, `-` and
`/`. `secretEnv` with `GF_AUTH_GOOGLE_CLIENT_SECRET` is required.

#### `SqsExporter` (`Observability.CaaS.SqsExporter`)

A Prometheus exporter of SQS queue depth (EKS only), scraped by
`KubePrometheusStack` through a ServiceMonitor. Link it (no settings) to every
`AwsSqsQueue` it watches, references to other Live Systems' queues included: it
watches the queue and, once published, its dead-letter queue. Its Pod Identity role
may only `sqs:GetQueueAttributes` on those exact queues.

| Key | Type | Default |
|---|---|---|
| `namespace` | string | `monitoring` |
| `queueUrls` | string[] | none: queues watched besides the linked ones (`https://sqs.<region>.amazonaws.com/<account>/<name>`) |
| `monitorIntervalSeconds` | number | `30` |
| `image` | string | unset: the agent's own multi-arch (amd64 and arm64) release image |
| `imagePullSecrets` | string[] | none: Secrets in the namespace to pull the image with |
| `nodeSelector` | `Record<string, string>` (non-empty) | none |

The agent's own image is private on Docker Hub: give the namespace a pull secret
(`imagePullSecrets`) or set `image` to a mirror. The SDK sends no `image` or
`nodeSelector` unless you set them, so the agent's default always applies.

An exporter with no linked queue and no `queueUrls` is refused. Metrics:
`sqs_approximatenumberofmessages`, `…_delayed`, `…_notvisible`, label `queue`;
alert on dead letters with `KubePrometheusStack({alertRules})`.

#### Pod Identity role outputs

`K8sWorkload`, `GrafanaLoki`, `GrafanaTempo` and `SqsExporter`
publish, besides `podIdentityRoleArn` / `podIdentityAssociationId`, the output fields
`workloadRoleName`, `workloadRoleArn` and `workloadRoleDrift` (`{"corrected": [...],
"at": "<RFC 3339>"}`, the last trust-policy or permissions-boundary correction). Read
them from `liveSystems.state(...)` like any other output field.

### Security

| Component | AWS | Self-hosted |
|---|---|---|
| `ServiceMesh` | — | `Ocelot` (deprecated: no agent serves a customer Ocelot since fractal-cloud-agents v8.48.0, until caas-k8s does) |
| `IdentityProvider` | `Cognito` | `Keycloak` |

#### Certificates

There is no certificate-manager component any more: a `TraefikGateway` issues its own
certificate through its DNS zone grant (see `TraefikGateway` above). The
`CertificateManager` component and the `CertManager` offer were removed when the
caas-k8s agent retired `Security.CaaS.CertManager`.

#### Component access to DNS zones

`withDnsZones([{name, access}])` on `ApiGateway`, `Workload` and `EmailSender` asks
for access to environment DNS zones. The control plane grants the component's own
identity that access, cut down to each zone's `componentAccess` ceiling, in the copy
of the zone hosted on the component's own cloud (EKS → Route 53, GKE → Cloud DNS,
AKS → Azure DNS, a PaaS offer → its provider). The component writes its records
itself; there is no list of records to declare.

```ts
Workload({id: 'app'}).withDnsZones([
  {name: 'example.com', access: {'*': 'read', TXT: 'write'}},
]);
```

- `access` maps `'*'` or a record type to `none`, `read` or `write`; a named type
  overrides `'*'` (`{'*': 'write', MX: 'none'}`). A per-type `read` means whole-zone
  read. One entry per zone; a malformed list is refused when it is set.
- It is an **open default**, not a guardrail: the zones depend on the environment, so
  an Interface operation may change them (`slot.set('dnsZones', [...])`).
- Offers whose agent takes no DNS zone access refuse it (e.g. `AwsCloudFront`,
  `EcsService`). `AwsSesIdentity` refuses it until its agent writes the SES records
  through the grant; it publishes them as output fields meanwhile.
- `K8sWorkload`: on EKS the workload reaches each grant through the AWS profile
  `fractal-dns-<zone with '-' as '--' and '.' as '-'>` (`my-app.example.com` is
  `fractal-dns-my--app-example-com`, so distinct zones never share a profile) of an
  AWS config file the agent mounts
  (`AWS_CONFIG_FILE`); on GKE and AKS its workload identity is granted directly.
- Records a component wrote stay after its access is revoked: removing them is the
  component owner's job.

### Unmanaged (external / SaaS)

A single generic `Unmanaged` component models a third-party service Fractal does not provision, satisfied by per-domain SaaS offers.

| Component | Offer |
|---|---|
| `Unmanaged` | `UnmanagedAi` (`AI.SaaS.Unmanaged`) |

Its `secret` references an environment secret by short name via `secretRef('...')` — the raw value never travels in the blueprint. `secretRef` works in **any** component parameter or link setting:

```typescript
import {UnmanagedAi, secretRef} from '@fractal_cloud/sdk';

select: {openai: UnmanagedAi({secret: secretRef('openai-api-key')})};
// serializes as { secret: { $envSecret: 'openai-api-key' } }; the agent
// resolves it from the environment secret store at reconciliation time.
```

## Extending the catalogue

Both Components and Offers are plain values — you can add your own without forking.

### Add a new Offer (including a new vendor)

`defineOffer` returns an offer constructor. Declare which Component it `satisfies`, its 3-part `offerType`, its `deliveryModel`, an optional `provider` (one of the `Provider` vendors; omit for vendor-neutral self-hosted), and a config type for vendor knobs. **Every existing Fractal can select it automatically** — no blueprint changes.

```typescript
import {defineOffer} from '@fractal_cloud/sdk';

// A self-hosted object store satisfying the built-in Storage.ObjectStorage
// Component. Vendor-neutral, so `provider` is omitted.
const Ceph = defineOffer<'Storage.ObjectStorage', {storageClass?: string}>({
  satisfies: 'Storage.ObjectStorage',
  offerType: 'Storage.CaaS.Ceph',
  deliveryModel: 'CaaS',
});

// Select it for any ObjectStorage slot authored as CaaS
// (`ObjectStorage({id: 'uploads', deliveryModel: 'CaaS'})`), like a built-in offer:
fractal.specialize().toLiveSystem({
  name: 'acme-prod',
  environment,
  select: {uploads: Ceph({storageClass: 'rbd'})},
});
```

The `offerType` is `<Domain>.<DeliveryModel>.<Name>` (a compile error otherwise, typed `OfferTypeName`), its middle segment must be the offer's `deliveryModel`, and it must not be a catalogue component type: `defineOffer({offerType: 'BigData.PaaS.DataProcessingJob', ...})` throws, naming the offers that already implement that component. A custom offer type still needs an agent that registers it, or its components are never reconciled.

By default an offer emits one live component merging the blueprint's neutral params with its vendor config. Pass an `instantiate(ctx, config)` to emit a custom set of live components (e.g. a parent plus one child per `ctx.children` entry).

### Add a new abstract Component

Author a Component factory on the core authoring primitives (`newNode`, `guardrail`, `addDependency`). Each `.withXxx()` setter records a neutral parameter and locks it as a guardrail.

```typescript
import {ComponentNode, NodeState, newNode, guardrail} from '@fractal_cloud/sdk';

type TimeSeriesNode<Id extends string = string> = ComponentNode<Id, 'Analytics.TimeSeries'> & {
  withRetentionDays: (v: number) => TimeSeriesNode<Id>;
};
const node = <Id extends string>(s: NodeState): TimeSeriesNode<Id> => ({
  state: s,
  withRetentionDays: v => node<Id>(guardrail(s, 'retentionDays', v)),
});
export const TimeSeries = <const Id extends string>(cfg: {id: Id}): TimeSeriesNode<Id> =>
  node<Id>(newNode(cfg.id, 'Analytics.TimeSeries'));
```

Then write offers that `satisfies: 'Analytics.TimeSeries'`. Custom domains, components, and vendors must be registered with the Fractal Cloud platform for deployment to succeed.

## Samples

The [sample repository](https://github.com/Fractal-Cloud/fractal-ts-sdk-samples) contains ready-to-run examples consumed via the `@fractal_cloud/sdk/model` subpath. `basic_storage` is the canonical reference.

## Architecture

The package root and the `./model` subpath export the same surface.

```
src/model/
  core.ts          # Engine: createFractal, defineOffer, ComponentNode, typed Selection,
                   #         guardrails/locking, links, child components, fluent .specialize()
  secret.ts        # secretRef: env-secret references for params + link settings
  service.ts       # deploy / destroy a LiveSystem (HTTP + poll + wait-mode log contract)
  index.ts         # Public barrel
  components/      # Abstract Component factories (Level 1, vendor-agnostic)
    network_and_compute.ts   # VirtualNetwork, Subnet, SecurityGroup, VirtualMachine,
                             #   ContainerPlatform, LoadBalancer
    custom_workloads.ts      # Workload, Function
    storage.ts               # ObjectStorage, RelationalDbms, RelationalDatabase
    messaging.ts             # Broker, MessagingEntity
    big_data.ts              # DistributedDataProcessing, ComputeCluster, DataProcessingJob,
                             #   MlExperiment, Datalake
    api_management.ts        # ApiGateway
    observability.ts         # Monitoring, Tracing, Logging, LogShipper, Visualization
    security.ts              # ServiceMesh, IdentityProvider
    unmanaged.ts             # Unmanaged (external / SaaS)
  offers/          # Concrete Offers (Level 3) declaring what Component they satisfy
    <domain>.ts    # one file per domain, mirroring components/ (incl. unmanaged.ts)
  *.test.ts        # vitest specs — the executable regression suite
```

See [`docs/fractal-model.md`](docs/fractal-model.md) for the locked model specification.

## Contributing and feedback

Contributions and feedback are welcome.

See [CONTRIBUTING.md](CONTRIBUTING.md) for contribution guidelines. Use GitHub Issues for bugs and feature requests, and GitHub Discussions for design questions.

## License

Licensed under AGPLv3. See the [LICENSE](LICENSE) file for details.

Made with ❤️ by the Fractal Cloud team.

[npm-image]: https://img.shields.io/npm/v/@fractal_cloud/sdk.svg
[npm-url]: https://npmjs.org/package/@fractal_cloud/sdk
[build-image]: https://github.com/Fractal-Cloud/fractal-ts-sdk/actions/workflows/pr.yml/badge.svg
[build-url]: https://github.com/Fractal-Cloud/fractal-ts-sdk/actions/workflows/pr.yml
[license-image]: https://img.shields.io/github/license/Fractal-Cloud/fractal-ts-sdk.svg
[gts-image]: https://img.shields.io/badge/code%20style-google-blueviolet.svg
[gts-url]: https://github.com/google/gts
[codecov-image]: https://codecov.io/gh/Fractal-Cloud/fractal-ts-sdk/branch/main/graph/badge.svg
[codecov-url]: https://codecov.io/gh/Fractal-Cloud/fractal-ts-sdk
[snyk-image]: https://snyk.io/test/github/Fractal-Cloud/fractal-ts-sdk/badge.svg
[snyk-url]: https://snyk.io/test/github/Fractal-Cloud/fractal-ts-sdk
</content>
