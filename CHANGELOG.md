# Changelog

Notable changes to `@fractal_cloud/sdk`. This file starts at 2.4.5, the first
release that changed what gets deployed without saying so. It ships inside the npm
package (`files: ["dist", "CHANGELOG.md"]`) so an installer can read it without
visiting GitHub.

The version published for a release is the GitHub release tag: `release.yml` runs
`npm version <tag>` at publish time, so `package.json` on `main` is not the source
of truth for what is on npm.

## Unreleased

### Added — M0 AWS offers, Level-1 components, and Lambda/SQS FIFO extensions

- New Level-1 abstract components: `VpcEndpoint` (`NetworkAndCompute.VpcEndpoint`),
  `ContainerRegistry` (`Storage.ContainerRegistry`), `SecretStore`
  (`Security.SecretStore`), and `EncryptionKey` (`Security.EncryptionKey`).
- New AWS Level-3 offers: `AwsVpcEndpoint` (`NetworkAndCompute.IaaS.AwsVpcEndpoint`),
  `AwsEcrRepository` (`Storage.PaaS.AwsEcrRepository`), `AwsSecretsManagerSecret`
  (`Security.PaaS.AwsSecretsManagerSecret`), `AwsKmsKey` (`Security.PaaS.AwsKmsKey`),
  `AwsApiGateway` (`APIManagement.PaaS.AwsApiGateway`), and `AwsMessaging`
  (`Messaging.PaaS.AwsMessaging`).
- Extended `AwsSqsQueue` with `fifo` and `contentBasedDeduplication` options.
- Extended `AwsLambda` with `vpcConfig` (`AwsLambdaVpcConfig`), `ephemeralStorageMb`,
  and `eventSourceMappings` (`AwsLambdaEventSourceMapping`), and relaxed `roleArn` /
  `handler` to optional matching the agent contract (e.g. container-image functions).

## 3.6.0

The FractalCloud offers now follow the aria-agent-fractalcloud 0.2.1 parameter contract, and `FractalKaaS` the
aria-agent-wiit 0.2.0 one. Request bodies are unchanged for a Live System that uses none of the new settings.
Nothing is removed from the public API.

### Changed — `Security.PaaS.FractalWorkloadIdentity` is no longer a known offer type

The aria-agent-fractalcloud 0.2.1 contract no longer has `Security.PaaS.FractalWorkloadIdentity`. The SDK never
offered it: there was no public export, offer or component for it. One change: a Live System written by hand with that
type, which 3.5.0 submitted, is now refused, because the current agent no longer serves it. If you still run
agent 0.1.0 and use this type, define your own offer for it with `defineOffer`
(`offerType: 'Security.PaaS.FractalWorkloadIdentity'`): 3.6.0 then accepts it, as 3.5.0 did.

### Added — external access for managed services, off by default

`FractalValkey`, `FractalFerretDb`, `FractalOpenSearch`, `FractalKafka`, `FractalArtemis` and
`FractalUnityCatalog` take `externalAccess`, `externalNames` and `externalSourceRanges`, which publish the
service's client endpoint outside its cluster over TLS. Every address in `externalSourceRanges` can reach the
service. See [the README](README.md#reaching-a-fractalcloud-service-from-outside-its-cluster-externalaccess).

`toLiveSystem` refuses:

- external access without names or without source ranges;
- names or ranges without `externalAccess` (with an explicit `false` they are accepted);
- a `/0` range, or ranges that together admit every IPv4 or every IPv6 address;
- a single range wider than `/8` (IPv4) or `/16` (IPv6), a limit of the SDK's own;
- ranges or names not written in the form the agent accepts;
- external access on a standalone service;
- for Kafka, a first name without a domain or with a first label over 52 characters, and a name that is also a
  broker's name.

`externalAccess` publishes the endpoint. There is no supported way yet to issue a credential to a client
outside the Live System. Do not copy a component's credential out of the cluster: it is that component's
identity, and it cannot be revoked separately. The cluster's own load balancer settings also decide
reachability, and the agent refuses external access when it runs without access control.

### Added — `serviceProject` on `FractalKaaS`

Builds the cluster as the one cluster of a service, in an OpenStack project of its own. Fixed after creation.
`toLiveSystem` refuses a name that is not a lower-case DNS label of 2 to 22 characters, and two clusters of one
Live System naming the same service.

### Added — further settings of the FractalCloud services and of `FractalKaaS`

Sizes (`replicas`, `brokers`, `cpu`, `memory`, `storage`), backups and restore (`backupSchedule`,
`backupRetentionDays`, `restoreId`, `restoreBackupId`), upgrades (`versionChannel`, `maintenanceWindow`,
`maintenanceWindowHours`), `tokenMode`, Kafka topic `retentionMs`, Spark job and MLflow settings, and on
`FractalKaaS` `authoritativeDns` and `upgradeHold`. Each offer has the keys its contract declares.

**Some of these can delete data, restore over it, lower protection or cost more. Read
[Settings to change with care](README.md#settings-to-change-with-care) before using them.**

Kafka `brokers` must be left out or equal to `replicas` (3 by default). `toLiveSystem` refuses fewer, which is not
a valid cluster, and for now more: agent 0.2.1 cannot manage a Kafka cluster after it scales beyond `replicas`.

`toLiveSystem` also refuses an even `replicas` on `FractalKafka` and an odd one on `FractalArtemis`, which the
agent would refuse after the deploy.

### Changed — refusals of the neutral managed-service settings

`withHaLayout`, `withBackupPolicy`, `withMaintenanceWindow`, `withVersionLine` and a topic's message retention
are still refused on the FractalCloud services, as before, except where an offer already translated one. Where
the offer now has config keys for the same thing, the message names them.

## 3.5.0

### Deprecated — `WiitKaas` is renamed `FractalKaaS`

The WIIT managed-Kubernetes offer is Fractal Cloud's own KaaS offering, so its
export is renamed `WiitKaas` → `FractalKaaS`. Nothing else about the offer
changes: same contract (`NetworkAndCompute_PaaS_Kubernetes_WIIT`), same offer
type (`NetworkAndCompute.PaaS.Kubernetes`), same provider (`WIIT`), same config
keys. `ArubaKaas` is unchanged.

- **Nothing to change yet:** `WiitKaas` stays as a deprecated alias of
  `FractalKaaS`, and will be removed in 4.0.0.
- **Before 4.0.0:** rename every `WiitKaas` selection to `FractalKaaS`. The
  config keys are identical, so it is a one-word change per call site.
- The refusal that names the offers emitting `NetworkAndCompute.PaaS.Kubernetes`
  now says `ArubaKaas or FractalKaaS`.

### Changed — FractalCloud managed services run standalone on the platform's designated cluster

The FractalCloud services listed below no longer need a Kubernetes cluster of
yours. One that depends on no Kubernetes cluster is placed by the platform on a
cluster designated for its family, in a namespace of its own. You do not see or
manage that cluster.

- **Accepted standalone:** the designated families — `FractalKafka`,
  `FractalValkey`, `FractalFerretDb`, `FractalOpenSearch`, `FractalArtemis`,
  `FractalObjectStorage`, `FractalDatalake` and their topics, queues and
  buckets (`FractalKafkaTopic`, `FractalArtemisQueue`, `FractalArtemisTopic`,
  `FractalObjectStorageBucket`). A service that depends on a `FractalKaaS` or
  `ArubaKaas` cluster of its own Live System still runs there, as before.
- **Limit — nothing can consume a standalone service yet:** cross-cluster
  credentials are not available, so a consumer cannot reach a service on a
  designated cluster. `toLiveSystem` refuses any link to a standalone service of
  your Live System, or to its topics, queues and buckets. To link to one, make it
  and its consumer depend on a `FractalKaaS` or `ArubaKaas` cluster of your own
  Live System. As before, a link to a `FractalArtemis` broker itself is refused:
  link to one of its queues or topics. A link to a bucket is also refused, as
  before, unless it comes from a `FractalSparkJob`.
- **Newly refused — a setup that did not work:** a topic, queue or bucket that
  declares, before its parent, a dependency that leads to another `FractalKaaS`
  or `ArubaKaas` cluster: that cluster itself, or a service that runs on it. The
  agent would create it on that cluster, which has no such parent. Declared
  after the parent, such a dependency is ignored, as before.
- **Still refused:** a service that would run on a cluster of another Live System
  (the agent refuses it too); a designated-family service wired to another
  `ContainerPlatform` (`Eks`, `Aks`, `Gke`, `EcsCluster`,
  `AzureContainerAppsEnvironment` or your own), referenced or not, and to no
  `FractalKaaS` or `ArubaKaas` one — the
  agent matches `NetworkAndCompute.PaaS.Kubernetes` exactly, and the SDK refuses
  that wiring rather than let the platform silently place the service somewhere
  else; a topic, queue or bucket on a cluster while its parent is on none; a
  `FractalMlflow` whose artifact store is on no cluster; `FractalSparkPlatform`,
  `FractalSparkCluster`, `FractalSparkJob`, `FractalUnityCatalog`,
  `FractalUnityCatalogTable` and `FractalMlflow` standalone — those offers are
  never placed on a designated cluster, so they still need a cluster of their
  own Live System; a topic, queue or bucket without its parent service.
- **No cluster internals on managed services:** no managed-service offer exposes
  `kubeconfigSecretRef`.
- **Agent requirement:** standalone placement needs a FractalCloud agent of
  version 0.2 or later, with a designated cluster configured for the family.
  Without one, a standalone service fails at deploy time with the agent's own
  error.

### Fixed — a gateway timeout answered as 403 no longer ends a wait

The gateway can answer `403` when its own upstream call ran out of time, while
the work carries on, so a wait could be abandoned although the work was still
running. A `403` whose JSON, plain-text or HTML body says `context deadline
exceeded` is now recognized as such a timeout. Status reads (cloud-agent
initialization and update, Live System deploy) ask again at the poll interval
until the existing time limit, and the error then says that the gateway timed
out. Any other `403` still fails at once, and no request that changes something
is repeated because of this.

For cloud agents the limit is one per agent: time the first status read spends
waiting out a gateway timeout comes off the wait, and when waiting (`'wait'`),
the status is read at least once after `initialize` or `update` is sent. The
Live System outputs read shares the time limit of the deploy wait, but is asked
at least twice before a gateway timeout on it is given up on. An environment
deploy left at the default `agentInit: 'fire-and-forget'` can now wait on the
status read where it failed at once before, for up to `timeoutMs` (55 minutes by
default) per agent.

## 3.4.0

### Breaking — `AzureContainerApp` lost its delivery-model exemption

The control plane now refuses a PaaS offer on a CaaS component (evergreen Tier 3
run 50709793448, 2026-12-21: "Offer `CustomWorkloads.PaaS.AzureContainerApp` is a
PaaS offer and cannot satisfy the CaaS component"), closing the catalogue gap the
exemption covered — the 2.16.0 entry predicted "an exemption goes when its gap is
closed". `CustomWorkloads.PaaS.AzureContainerApp` is removed from
`DELIVERY_MODEL_EXEMPT_OFFERS`, so the strict rule applies to it like to any other
offer: the offer's delivery model must equal the component's.

- **What to change when upgrading:** author the Workload with the offer's model,
  `Workload({id: '...', deliveryModel: 'PaaS'})`, when selecting `AzureContainerApp`.
  A default-model (CaaS) Workload with `AzureContainerApp` selected now fails
  `toLiveSystem` with "Author the component with deliveryModel: 'PaaS'" instead of
  deploying a Live System the control plane rejects.

## 3.3.0

### Breaking — `VsphereVm` takes the placement the vSphere agent requires

`VsphereVm`'s typed config was `{template, userData?}`. It now includes the placement the vSphere
agent reads, and `template`, `cluster`, `datastore` and `datacenter` are required. Existing callers
that omit any of these fields no longer compile.

- **What to change when upgrading:** `VsphereVm({template})` becomes
  `VsphereVm({template, cluster, datastore, datacenter})`; `folder` (VM folder path, the datacenter
  root when unset) is optional.
- `toLiveSystem` now refuses a `VsphereVm` missing `template`, `cluster`, `datastore` or
  `datacenter` (or with a blank one), naming every missing field, before anything is deployed.
- `datacenter` is required because the agent only inherits it from a `VsphereSubnet` dependency, an
  offer the SDK does not have.
- New exported type `VsphereVmConfig`. No runtime export changes, so `public_api_baseline.json` is
  unchanged.

## 3.2.1

### Added — KaaS offers that emit `NetworkAndCompute.PaaS.Kubernetes`

- `ArubaKaas` and `WiitKaas`: `ContainerPlatform` offers for the Aruba and WIIT managed Kubernetes
  agents. In 3.2.0 no exported offer emitted `NetworkAndCompute.PaaS.Kubernetes`, so no Live
  System could satisfy the FractalCloud offers (`FractalValkey`, `FractalKafka`, ...). The
  Kubernetes version is the neutral `withKubernetesVersion`; node pools and a network policy
  provider are refused, as those agents declare neither.
- Only these two providers get an offer: aria-agent-fractalcloud finds its cluster by the exact type
  `NetworkAndCompute.PaaS.Kubernetes` and reads the `kubeconfigSecretRef` output that only the
  Aruba and WIIT agents publish. `Eks`, `Aks` and `Gke` emit their own types and are still refused
  for a FractalCloud service, as in 3.2.0.

### Fixed

- The refusal of a FractalCloud service that reaches no cluster now names the exact type it needs
  and the offers that emit it (`ArubaKaas`, `WiitKaas`), and says that `Eks`, `Aks` and `Gke` do not
  count.

## 3.2.0

### Added — AKS node pools the agent accepts

- The `Aks` offer takes `nodePools`, each a neutral `NodePool` plus the AKS-only settings
  (`AksNodePool`): `agentPoolMode` (`'System'` or `'User'`, required), `machineType` (the VM size),
  `osType`, `osSku`, `diskSizeGb`, `initialNodeCount`, `maxPodsPerNode`, `maxSurge` (a whole number
  of nodes; the agent reads an integer, so a percentage such as `'33%'` is not supported),
  `drainTimeoutInMinutes`, `nodeTaints` and `labels`. The names are the agent's contract keys.
- For pools declared in the blueprint with `.withNodePools()` (locked ones included), the offer's
  `nodePoolSettings` adds the AKS-only settings by pool name (`AksNodePoolSettings`); the neutral
  fields are never changed. Settings for a pool the blueprint does not declare, settings without
  blueprint pools, and `nodePoolSettings` together with `nodePools` are refused.
- Declared pools fail before deploy where the agent would refuse them: no `System` pool among pools
  that declare `agentPoolMode` (compared trimmed and case-insensitively), a pool without a name,
  two pools of one name, a Windows System pool. `Eks` and `Gke` emit the neutral pools as before,
  with no AKS-only field.
- Pools that declare no `agentPoolMode` (`.withNodePools()` without `nodePoolSettings`) are sent
  unchanged, as in 3.1.0: the agent defaults each of them to `System` on a deployed cluster, and
  refuses to create a new cluster without an explicit `System` pool.
- **A cluster that declares no node pools behaves as in 3.1.0:** no `nodePools` key is sent (an
  empty `.withNodePools([])`, which 3.1.0 sent as `nodePools: []`, is now omitted; the agent treats
  the two the same), and nothing is refused. The agent then leaves a deployed cluster's pools as
  they are, and refuses to create a new cluster without a System pool.
- **Warning: once a cluster declares `nodePools`, the agent deletes every pool the list leaves
  out.** Before adding pools to a deployed cluster, declare EVERY pool it has, by its current name,
  `agentPoolMode` and VM size (`machineType`); list them with
  `az aks nodepool list -g <resource-group> --cluster-name <cluster> -o table`. The SDK's error
  messages for refused pools lead with this.

### Added — federated token providers: a fresh OIDC token per initialize

- `azure.federatedToken`, `gcp.federatedToken` and `aws.webIdentityToken` in a
  `providerCredentials` object accept a function (`FederatedTokenProvider`, sync or
  async, returning the token) in place of the token string. The SDK calls it right
  before each agent `initialize` and each agent update (under `agentUpdate: 'wait'`,
  after the status read that precedes the update), so each request carries a fresh
  token. A deploy that minted one CI OIDC token at start (about five minutes of life
  on GitHub Actions) and initialized management, then an operational environment
  some twenty minutes later under `agentInit: 'wait'`, sent an expired assertion to
  the second one, and Azure refused it with `AADSTS700024`. `credentialsFromCi`
  already mints a fresh token per request; this is for credentials written by hand.
- A token string works as before. A provider that throws, or returns anything but a
  non-empty string, fails with an error naming the provider and environment. The
  provider's own message is kept, redacted only of the credentials this deploy or
  update already knows (not of anything new the provider puts in it), and no
  `cause` is attached. A provider mixed with a static secret is refused before it is
  called. The minted token is redacted from every later error like any other
  credential.
- In a `providerCredentials` object, a token that is neither a string nor a
  function is refused before anything is written, with a message naming the key;
  one a resolver returns is refused before that agent's request. The likely case
  is a provider's Promise passed in its place (`federatedToken: mint()` instead of
  `() => mint()`), which TypeScript refuses but a one-file project run by the CLI
  is not typechecked for; it used to be read as no token at all, and the
  initialize went out without the federated credentials.
- The object form is typed `ProviderCredentialsInput`. `ProviderCredentials`,
  `AwsCredentials`, `AzureCredentials` and `GcpCredentials` keep string tokens, so
  code that reads them (a resolver wrapper, `credentialsFromCi`'s result) compiles
  as before. A resolver still returns token strings: it is asked right before each
  request already. Code that reads the `providerCredentials` option back now gets
  a `ProviderCredentialsInput`, not a `ProviderCredentials`.

### Added — Fractal Cloud managed-service offers (aria-agent-fractalcloud v0.1.0)

- One offer per service aria-agent-fractalcloud v0.1.0 publishes, all provider `FractalCloud`,
  delivery model `PaaS`. Storage: `FractalValkey` (`KeyValueDbms`), `FractalFerretDb`
  (`DocumentDbms`), `FractalOpenSearch` (`Search`), `FractalObjectStorage` and
  `FractalObjectStorageBucket` (`ObjectStorage`). Messaging: `FractalKafka` and `FractalArtemis`
  (`Broker`), `FractalKafkaTopic`, `FractalArtemisQueue` and `FractalArtemisTopic`
  (`MessagingEntity`). Big data: `FractalDatalake`, `FractalUnityCatalog`,
  `FractalUnityCatalogTable`, `FractalSparkPlatform`, `FractalSparkCluster`, `FractalSparkJob` and
  `FractalMlflow`. `FractalOpenSearch` is a PaaS offer on `Search`, which the catalog lists as
  CaaS only; it is selected on a `Search` at its default model.
- Each service is refused unless it reaches a `NetworkAndCompute.PaaS.Kubernetes` cluster of its
  own Live System through its dependencies (directly or through its parent), since the agent
  installs it on that cluster and never on another Live System's. A topic, queue, bucket, table,
  Spark cluster or Spark job must depend on exactly one parent of its own Live System (a bucket on
  a `FractalObjectStorage` or a `FractalDatalake`). `FractalUnityCatalog` takes
  `storageBuckets`, `storageEndpoint` and `storageCredentialsSecret` together, or none.
- Managed profiles: the agent runs each service with a fixed profile and publishes no parameter
  for it, so `withHaLayout`, `withBackupPolicy`, `withMaintenanceWindow` and `withVersionLine` are
  refused with what the agent does for that service, never more: only Valkey, FerretDB and Unity
  Catalog are backed up; OpenSearch, Kafka, the object storage and the datalake are not upgraded in
  a maintenance window; the object storage, the datalake and the Spark platform are not highly
  available. The exception is `FractalObjectStorage` and `FractalDatalake`, whose layout's
  replicas become the MinIO server count (`spreadZones: true` is refused).
- Incoming links are rewritten into the settings the agent's access policy reads, or refused where
  it would grant nothing: Valkey takes `accessMode` (and an optional `keyPattern`), FerretDB
  `accessMode: 'readWrite'` only, Unity Catalog `accessMode` on a required `resource`, an Artemis
  queue or topic `publish`, `subscribe` or `publish-subscribe`. A link to an Artemis broker is
  refused (link to its queues and topics), and a bucket link is accepted only from a
  `FractalSparkJob`, its `accessMode` translated to `access`. An older OpenSearch link's
  `{access, indexPrefix}` is translated to `accessMode` and `indexPattern`; one whose `access` and
  `accessMode` disagree is refused, and so are two consumers whose index patterns overlap. Kafka
  links pass through unchanged: v0.1.0 has no Kafka access control.
- Links stay within their own Live System: a link to a referenced component of another Live
  System (`referenceTo`) is refused for Valkey, FerretDB, OpenSearch, Unity Catalog and its tables,
  Artemis queues and topics, and buckets, since the agent grants nothing to a consumer outside the
  service's Live System.
- The agent grants links only with its access control on (`FRACTALCLOUD_ACCESS_ENABLED`, off by
  default in v0.1.0); until then each service keeps its engine's own access. v0.1.0 refuses every
  Spark component (`FractalSparkPlatform`, `FractalSparkCluster`, `FractalSparkJob`,
  `FractalMlflow`): they can be declared now and deploy once the agent serves them.

No existing offer, setter or wire shape changes.

### Changed — dependencies

- `prettier` 3.10.2, `tsdown` 0.23.9 (development only).
- CI: `actions/setup-node` 7.2.0, `github/codeql-action` 4.39.6 (not part of the package).

## 3.1.0

### Added — one-file projects: `npx @fractal_cloud/sdk deploy infra.ts`

- A `fractal-sdk` command (the package's `bin`, so also `npx @fractal_cloud/sdk <command>`) runs a
  project that is a single TypeScript file, with no `package.json`, `tsconfig.json`, compile step,
  `npm install` or deploy script. Commands: `deploy`, `validate` (`--offline` for local checks
  only), `plan` (GET requests only), `destroy` (`--yes`) and `init` (a `tsconfig.json` for the
  editor only).
- `deploy` registers the blueprint, prints the control plane's validation issues, submits the Live
  System and prints each component's status as it changes until every component has settled
  (Active, or Drifted, ReconcileRequested, ManualOverride or ExternallyManaged, which are named in a
  warning); a failed component prints its error code and the agent's reason. Only this deploy's
  outcome counts: the runner waits for the mutation the control plane created for this submission
  (its answer to the submit), never an earlier or another deploy's. Exit code `0` or `1` (`2` for a
  bad command line). `destroy` treats a Live System served with status `Deleted` as gone.
- The file's default export is `defineDeployment({fractal, liveSystem})`, from the new entry point
  `@fractal_cloud/sdk/deployment`; named exports are chosen with `--name`. `--env` (or
  `FRACTAL_ENVIRONMENT`) picks the environment of a new Live System; `deploy`, `plan` and
  `destroy` refuse (exit `2`) a Live System that is deployed in another environment, since its id
  does not include the environment. Credentials come from `FRACTAL_CLIENT_ID` /
  `FRACTAL_CLIENT_SECRET` (or `SERVICE_ACCOUNT_ID` / `SERVICE_ACCOUNT_SECRET`) and are redacted from
  every line printed.
- The runner needs Node.js 22.18 or later (native type stripping); no TypeScript compiler or
  bundler is added as a dependency.

Nothing changes for code that imports the library: the package root and `./model` export the same
names from the same files, no dependency or peer dependency is added, and importing the library
never loads the runner.

## 3.0.0

### Breaking — what to change when upgrading

3.0.0 pins the caas-k8s contract to **v2.1.0**. caas-k8s v2.0.0 removed the environment secrets
of `KubePrometheusStack`; v2.1.0 refuses more stack declarations (below). The agent refuses
them on every SDK version paired with it.

- **`KubePrometheusStack` loses `secretEnv`, `environmentSecretShortNames` and
  `withEnvironmentSecrets`.** Its contract no longer publishes `canAccessSecrets`, so the stack
  reads no environment secret. All three fail to compile; a config that slips one through is
  refused while the Live System is built (`secretEnv` by name, never by value;
  `environmentSecretShortNames` with "cannot access environment secrets").
- **Migration: Google sign-in moves to the new `Grafana` offer.** Turn the bundled Grafana
  off and add a `Visualization` component:

  ```ts
  // before (2.x, caas-k8s v1.17.0)
  KubePrometheusStack({
    values: {grafana: {'grafana.ini': {'auth.google': {/* ... */}}}},
    secretEnv: {GF_AUTH_GOOGLE_CLIENT_SECRET: secretRef('grafana-google')},
  }).withEnvironmentSecrets(['grafana-google']);

  // after (3.0.0, caas-k8s v2.1.0)
  const grafana = bp.add(Visualization({id: 'grafana'}).dependsOn(platform));
  bp.link(grafana, metrics, {});
  // select:
  metrics: KubePrometheusStack({bundledGrafana: false}),
  grafana: Grafana({
    googleClientId: '123456789012-abc.apps.googleusercontent.com',
    allowedDomains: ['example.com'],
    secretEnv: {GF_AUTH_GOOGLE_CLIENT_SECRET: secretRef('grafana-google')},
  }).withEnvironmentSecrets(['grafana-google']),
  ```

  Move a gateway route link from the stack to the `Grafana` component. Turning the bundled
  Grafana off removes it with its data (users, sessions, UI-made dashboards).
- **With `bundledGrafana: false` the stack refuses `lokiUrl`, `tempoUrl` and
  `values.grafana`**, which only its bundled Grafana reads. Remove them.
- **`KubePrometheusStack` `storageClassName` must be a StorageClass name** (caas-k8s v2.1.0
  contract): lowercase letters, digits, `-` and `.`, at most 253. `Fast_SSD` or a template is
  refused before deploy.
- **caas-k8s v2.1.0 refuses, at reconcile, stack `values` / `alertmanagerConfig` /
  `alertRules` templates that read the cluster** (`lookup`, `getHostByName`, `tpl`, `include`,
  `.Files`, chart helpers, unparseable templates) **and `extraManifests` / `extraObjects` at
  any depth**, with or without the bundled Grafana. The SDK carries them; the agent names the
  parameter and path. Install what `extraManifests` would have created as its own component.
- Everything under "Added" and "Changed" below that came after 2.16.0 ships here too.

### Added — `Visualization` component and `Grafana` offer (caas-k8s v2.0.0)

- `Visualization({id})` (`Observability.Visualization`, published as
  `Observability.CaaS.Visualization`): dashboards, exploration and alert views over the
  components it links to. No neutral parameters; `dependsOn(platform)`.
- `Grafana` (`Observability.CaaS.Grafana`) satisfies it: Google sign-in (`googleClientId`,
  `allowedDomains`, `hostedDomain`), `admins`, `plugins`, `dashboards`, `datasources`, storage
  keys and `values`, all from the contract. `secretEnv` is required and takes only
  `GF_AUTH_GOOGLE_CLIENT_SECRET` as a `secretRef`, granted with `withEnvironmentSecrets`.
  Refused before deploy: a missing client secret, a raw `secretEnv` value, any other variable,
  an ungranted secret, an admin outside `allowedDomains`, and a gateway route that sets
  `rewritePath`, whose prefix does not end with `/` or that Grafana's `root_url` cannot carry
  (the agent strips the sub-path, as for the stack's bundled Grafana).
- `dashboards` and `datasources` are typed as the contract publishes them (objects). Their
  shapes and limits (uid keys, 256 KiB per dashboard, datasource types, no inline credentials)
  are checked by the agent; typed shapes follow when the contract carries them.
- `GrafanaConfig` is exported.

### Changed — offer contracts refreshed to the agents' latest releases

- The contract snapshot moves to fractal-cloud-agents **v8.49.0** (AWS, Azure, GCP, OCI, from
  v8.31.0), aria-agent-caas-k8s **v2.1.0** (from v1.17.0) and aria-agent-openshift **v0.2.4**
  (from v0.1.1). Offer configs follow the new contracts: among others, `region` on the Java
  agents' offers reads its legacy aliases (`azureRegion`, `location`, `awsRegion`) and Azure region
  values match without regard to case; caas-k8s adds `bundledGrafana` (default `true`) to
  `KubePrometheusStack` and `cpu`/`memory`/`memoryLimit` to `SparkMlExperiment`; the OpenShift
  offers gain keys.
- **`requireLogicalReplication`** (fractal-cloud-agents v8.49.0) on `AwsRdsPostgresDbms` and
  `AwsRdsMySqlDbms`: optional boolean. `true` enables logical replication (for a replication
  slot, such as a CDC connector); RDS applies it only at the database's next reboot, which the
  agent does not force. Unset or `false` never sets it.
- **Deprecated: `Traefik`, `Prometheus`, `Jaeger` and `Ocelot`.** No agent declares
  `APIManagement.CaaS.Traefik`, `Observability.CaaS.Prometheus`, `Observability.CaaS.Jaeger` or
  `Security.CaaS.Ocelot` for a customer Live System any more: fractal-cloud-agents v8.48.0 retired
  Prometheus and Jaeger and keeps Traefik and Ocelot for the bootstrap Live System only, and
  caas-k8s v2.1.0 does not serve Ocelot yet. The four offers still compile and emit the same
  types, but are now contract-less (their parameters are no longer checked against a contract),
  and a Live System using one is stored and never reconciled. Use `TraefikGateway`,
  `KubePrometheusStack` and `GrafanaTempo` instead; Ocelot has no replacement until caas-k8s
  serves it.

### Added — managed-service components and settings

- New components `KeyValueDbms`, `DocumentDbms`, `DataCatalog`, `DataCatalogTable` (it depends
  on its catalog) and `BlockVolume` (`withSizeGb`). A blueprint publishes them as
  `Storage.PaaS.KeyValueDbms`, `Storage.PaaS.DocumentDbms`, `BigData.PaaS.DataCatalog` (or
  `BigData.CaaS.DataCatalog` with `deliveryModel: 'CaaS'`), `BigData.PaaS.DataCatalogTable` and
  `Storage.IaaS.BlockVolume`. No SDK offer satisfies them yet.
- New link types `DataCatalogLink`, `DataCatalogTableLink`, and the `@experimental`
  `KeyValueDbmsLink` and `DocumentDbmsLink`.
- New guardrails `withHaLayout`, `withBackupPolicy`, `withMaintenanceWindow` and
  `withVersionLine` on the new managed components and on `Search`, `ObjectStorage`, `Datalake`,
  `DistributedDataProcessing` and `Broker`. `Datalake` gains `dependsOn`.
- Every existing offer of those components has a rule for each setting. `MinIO` sends the
  layout's replicas as `servers` and `StorageOpenSearch` as `replicas`; both refuse fewer than one
  replica and refuse `spreadZones: true`. The other 13 offers refuse each setting with a reason.

No existing setter, type member or wire shape changes. A hand-written implementation of one of
the five existing node types must add the four setters.

### Added — a Live System no agent could reconcile is refused before it is submitted

The control plane stores a component whose offer it holds no contract for without checking it,
and every agent skips a type it registers no handler for, so such a component sat in
Instantiating with nothing said. `deploy`, `validate` and `toLiveSystem` now throw a
`LiveSystemStructureError` first, one line per defect naming the component and the valid
options: a catalogue component type (`BigData.PaaS.DataProcessingJob`) where the offer type
belongs, an offer type no agent declares and no offer is defined on, a `deliveryModel` or
`provider` the offer type is not declared for, a repeated component id, or a dependency or link
to a component the Live System does not have. `liveSystemProblems` returns the same lines.

`defineOffer` refuses a catalogue component type as its `offerType`, a type that is not
`<Domain>.<DeliveryModel>.<Name>` (also a compile error, `OfferTypeName`) and one whose middle
segment is not its `deliveryModel`. A Live System built through typed offer selection is
unaffected.

## 2.16.0

### Fixed — blueprint components now use the catalogue's component types

`cloud.blueprints.create` published each component under the SDK's abstract tag
(`BigData.DistributedDataProcessing`). The catalogue declares its components with the
service delivery model in the middle (`BigData.PaaS.DistributedDataProcessing`) and attaches
services and offers to that string, so the Live System editor showed "No services available"
for every blueprint component. The blueprint body now carries the catalogue's type
(`catalogue_component_types.ts`). Offer selection, `satisfies` and the abstract factories are
unchanged.

- **Re-register existing blueprints.** A blueprint published by an earlier release keeps the
  old types until `blueprints.create` is run again (it updates in place).
- Each component is published as the catalogue component of its delivery model: the one the
  author states with `deliveryModel`, else its default (BigData `PaaS`, network components
  `IaaS`, Observability `CaaS`, Workload `CaaS`, ...). `Unmanaged` has one catalogue component
  per domain, so it is still published as `Unmanaged` and checks no model.

### Breaking — an offer's delivery model must be its component's

The catalogue keeps one component per delivery model, each with its own services and offers
(`BigData.PaaS.ComputeCluster` for Databricks, `BigData.CaaS.ComputeCluster` for Spark on
Kubernetes). So `toLiveSystem` now refuses an offer whose delivery model differs from its
component's, instead of accepting it and leaving the offer unreachable in the editor:

```
Offer 'APIManagement.CaaS.TraefikGateway' is CaaS but component 'traefik'
(APIManagement.ApiGateway) is PaaS by default. Author the component with
deliveryModel: 'CaaS', or select a PaaS offer.
```

**What to change when upgrading:** where you select an offer of a model other than the
component's default, state the model on the component:
`ApiGateway({id: 'traefik', deliveryModel: 'CaaS'})`. `deliveryModel` is accepted by
`ApiGateway`, `Broker`, `MessagingEntity`, `ObjectStorage`, `RelationalDbms`,
`RelationalDatabase`, `Workload`, `ComputeCluster`, `DataProcessingJob`, `MlExperiment`,
`Datalake` and `DistributedDataProcessing`, and refuses a model the component has no
catalogue component for, at compile time (each factory accepts only its own models) and at
runtime. Defaults: `ApiGateway`, `Broker`, `MessagingEntity`, `ObjectStorage`,
`RelationalDbms`, `RelationalDatabase` and all BigData components `PaaS`; `Workload` `CaaS`.
The offer check itself runs in `toLiveSystem`, after the blueprint is authored, and is not yet
a compile-time error.

Exceptions, because the catalogue has no component of the offer's model: `OpenshiftService`,
`OpenshiftSecurityGroup`, `OpenshiftIpAddressPool` (their agent publishes them as
`NetworkAndCompute.CaaS.*`, while the catalogue's load balancer, security group and subnet are
IaaS; the agent is moving the last two to IaaS) and `Keycloak` (the catalogue's identity
provider is PaaS only). `AzureContainerApp` is exempt too, the other way round: the catalogue
files this PaaS offer under the `CaaS` `Workload` on purpose, because a Container App nests in
the Container Apps Environment, so keep the `Workload` at its default model for it. They are
listed in `DELIVERY_MODEL_EXEMPT_OFFERS`, and an exemption goes when its gap is closed.

Samples that select a CaaS offer on a component whose default is `PaaS` need the option, for
example an Ambassador `ApiGateway` or an `OpenshiftPersistentVolume` `ObjectStorage`.

### Added — `DatalakeLink` settings for a job-to-lake link

`DatalakeLink` (`{purpose: 'raw' | 'curated' | 'checkpoint', path?}`) types the settings of a
link from a `DataProcessingJob` to a `Datalake`, as `MessagingEntityLink` does for messaging.
Use it with `bp.link(job, lake, {purpose: 'raw'} satisfies DatalakeLink)`. It matches the lake
link properties the catalogue publishes; the agent injects `LAKE_<PURPOSE>_URI` into the job.

## 2.15.0

### Breaking — what to change when upgrading

2.15.0 is a minor release: it re-pins the agent contracts (below), and three of the contract
changes refuse what 2.14.0 accepted.

- **A `CaaSSparkJob` must say what it runs** (caas-k8s v1.17.0). Its contract's `job-artifact`
  rule needs `jarUri` (with `mainClass`) or `artifactUri` (a Python wheel); a job with neither
  is refused before deploy. Set one of them.

- **`AzureApiManagement` `skuName` is checked against the agent's tiers.** A value outside
  `Consumption`, `Developer`, `Basic`, `Standard`, `Premium`, `BasicV2`, `StandardV2` with
  their unit suffixes (`Developer_1`, `Premium_2`, `StandardV2_3`, ...) compiled and was sent
  before; it is now refused while the Live System is built. The agent refused it for a new
  instance anyway; a deployed instance keeps its SKU. Use a listed value.
- **`withEnvironmentSecrets` exists only on offers that can access environment secrets**, at
  runtime as well as in the types. It was never in the type of any other offer, so TypeScript
  callers see no change; a JavaScript caller calling it on such an offer now gets a
  `TypeError` (not a function) instead of a refusal naming the offer. Setting the raw
  `environmentSecretShortNames` config key on such an offer is still refused by name.

**Behavior changes in the pinned agents.** These two change deployed infrastructure, whatever
SDK version emitted the component. Details are under "Changed — contracts re-pinned".

- **BREAKING: GCP `NetworkAndCompute.PaaS.CloudRun` no longer deploys a workload** (agents
  v8.28.0 on). It is the Cloud Run platform: it declares only `region` and creates nothing.
  `image`, `port`, `environment`, `cpu`, `memory`, `minInstances`, `maxInstances`,
  `concurrency`, `ingress` and `serviceAccountEmail` on a component of that type are no longer
  read, and a service it deployed earlier stops being updated. The SDK `CloudRun` offer is
  unaffected: it emits `NetworkAndCompute.CaaS.CloudRunService`. A component of the platform
  type written by other means must move to a `CloudRunService` component.
- **BEHAVIOR CHANGE: unpinned Traefik gateways are upgraded** (caas-k8s v1.14.0). A
  `TraefikGateway` with `chartVersion` unset, or set to the former default `39.0.9`, moves to
  chart 42.0.0 (Traefik v3.7.15) on its next reconcile. To stay on a chart, set `chartVersion`
  to a version that was never a default.

### Added — `withEnvironmentSecrets` on the shipped offers

With the contracts re-pinned, these offers can access environment secrets and have
`withEnvironmentSecrets(shortNames)`: `EcsService`, `CloudRun`, `AzureContainerApp`,
`AwsLambda`, `AzureFunction`, `GcpFunction`, `Ec2Instance`, `AzureVm`, `GcpVm`, `OciInstance`,
`K8sWorkload`, `CaaSSparkCluster`, `CaaSSparkJob`, `OpenshiftWorkload`, `OpenshiftVm`, and the
AWS, Azure and GCP Databricks clusters and jobs (2.14.0 shipped the method with no offer
flagged).

### Added — `K8sWorkload` pulls private images with an environment secret

caas-k8s v1.17.0: `K8sWorkload({containerImageCredentials: '<shortName>'})` names the
environment secret (a Docker config JSON for the registry of the `Workload`'s `withImage`) the
agent reads the image with when it imports it. Grant the same secret with
`withEnvironmentSecrets([...])`; the agent reads only granted secrets, and holds the workload
until the secret exists. The value is a short name, never the credential: a value that is not
one of the workload's `environmentSecretShortNames` is refused while the Live System is built,
naming the key, never the value, so a pasted credential is not stored.

### Added — `KubePrometheusStack` reads environment secrets

caas-k8s v1.17.0: `KubePrometheusStack` can access environment secrets. It has
`withEnvironmentSecrets(shortNames)`, and `secretEnv` sets Grafana environment variables from
them: `KubePrometheusStack({secretEnv: {GF_AUTH_GOOGLE_CLIENT_SECRET: secretRef('grafana-google')}})
.withEnvironmentSecrets(['grafana-google'])`. `secretEnv` takes references only, in its type and
while the Live System is built: a raw value is refused, naming the variable, never the value.

### Added — `GrafanaLoki` `retainStorageOnDelete`

caas-k8s v1.14.0: `GrafanaLoki({retainStorageOnDelete: true})` keeps the object storage the
agent made for Loki, and the logs in it, when the component is deleted. Default `false`.

### Deprecated — `K8sWorkload` `cpuLimit` and `memoryLimit`

caas-k8s (from v1.12.0) no longer declares the flat `cpuRequest`, `memoryRequest`, `cpuLimit`,
`memoryLimit` and `maxReplicas`: they are aliases of `resourceRequests.{cpu,memory}`,
`resourceLimits.{cpu,memory}` and `autoscaling.maxReplicas`. The SDK already sent the nested
keys for the `Workload` setters, so nothing deployed changes.

`K8sWorkload({cpuLimit, memoryLimit})` still compiles, marked `@deprecated`. Like the agent, the
SDK merges per member: a flat value is sent as its `resourceLimits` member when that member is
unset (by `resourceLimits` or `withResources({limits})`), and loses to it otherwise. It is
refused over a locked limits guardrail, whether locked as `withResources({limits})` (as
`resourceLimits` is) or as `resourceLimits` itself (`guardrail(s, 'resourceLimits', ...)`), and a
locked flat value is refused where a set `resourceLimits` member would discard it. A
`resourceLimits` locked without a value is not filled by open `withResources({limits})` either.
A locked `withResources` that sets no limits does not lock them: a lock covers what it sets. A
`DeprecationWarning` (`FRACTAL_K8S_WORKLOAD_FLAT_LIMITS`) says which keys were sent and which
ignored, once per component id and keys (the memory of what was warned holds 1000 messages, then
starts over). Pass `resourceLimits: {cpu, memory}` instead.

### Fixed — offer config cannot replace a locked guardrail of the same name

Offer config is spread over a component's parameters. A config key named like a locked
guardrail parameter (one locked through `guardrail()`, e.g. `region`, or a `K8sWorkload`
`resourceLimits`) replaced the locked value silently, on every offer. It is now refused, naming
the key, unless it repeats the locked value (a list repeats its comma-separated form). A config
key set to `undefined` is not set: it no longer erases the parameter, locked or open, as an own
`undefined` property spread over it did. A key the offer's neutral rules translate was
already refused; a vendor key that only shares its name with a neutral one the rules consumed
(`encryption` on `AzureBlob`) is not affected. The typed `withXxx()` setters lock keys the offer
configs do not declare, so TypeScript callers of the typed API see no change.

One definition of a set value now applies everywhere a vendor value and a neutral or
component value compete: a key set to `undefined` is not set, at any depth, and neither is an
object whose every key is `undefined` (`{cpu: undefined}`). A literal `{}` **is** a value: it is
sent as written, since agents read it as a request (an Azure `networkRuleSet: {}` asserts a
firewall rule set, a caas-k8s `podDisruptionBudget: {}` or `autoscaling: {}` disables the PDB or
HPA). So:

- An offer config key that sets nothing is dropped before it is spread, so
  `K8sWorkload({resourceLimits: {cpu: undefined}})` no longer replaces the component's
  `resourceLimits` with `{}`. A literal `{}` config value is still sent.
- A vendor value that sets nothing no longer beats an open neutral one, and is not refused
  over a locked one. Before, `EcsService({environment: {A: undefined}})` sent an empty task
  environment over an open `withEnv`, and was refused over a locked one; on a Kubernetes
  workload, `resourceLimits: {cpu: undefined}` dropped open `withResources({limits})`. A
  literal `environment: {}` is an empty environment: it wins over an open `withEnv` and is
  refused over a locked one, as before.
- An offer's own refusals still see the config as written.

### Changed — contracts re-pinned

The offer definitions are generated from fractal-cloud-agents **v8.31.0** (aws, azure, gcp,
oci; were v8.25.11), aria-agent-caas-k8s **v1.17.0** (was v1.8.1), aria-agent-aruba
**v0.0.23** (was v0.0.22) and aria-agent-openshift **v0.1.1** (was v0.1.0). What changes,
beyond the sections above:

- caas-k8s v1.15.0 to v1.17.0:
  - `CaaSSparkJob` takes `artifactUri` (an https pure-Python wheel URL ending
    `#sha256=<digest>`), `artifactType` (`python_wheel`), `packageName` and `sparkBaseImage`;
    `jarUri` has no `''` default any more. The contract's `job-artifact` rule needs `jarUri` or
    `artifactUri`: the control plane refuses a Spark job with neither before deploy.
  - caas-k8s also declares `Storage.CaaS.CnpgCluster` and `Storage.CaaS.CnpgDatabase` (beside
    the cloud agents). `containerPlatform` is read by the cloud agents only, and `namespace`
    publishes the Kubernetes name pattern. No SDK offer emits either type.
  - `BigData.CaaS.SparkUnityCatalog` declares its keys (`namespace`, `serverName`,
    `storageBuckets`, `storageCredentialsSecret` (sensitive), `storageEndpoint`,
    `storageRegion`). No SDK offer emits it.
  - `K8sWorkload` probe and autoscaling members publish their defaults; descriptions only.
  - **`Security.CaaS.Ocelot` is not served by caas-k8s v1.17.0** and is not in its contract:
    `Ocelot` stays declared by, and reconciled by, the cloud agents only. A `TraefikGateway`
    linked to an Ocelot is refused by caas-k8s v1.17.0; set its `forwardAuthAddress` instead.
  - Agent behavior, no key changed: images are imported into the environment registry
    pinned by digest; cloud registries (ECR, GAR) get no pull Secret (nodes pull with their own
    identity); a `manifestUri` bundle with cluster-scoped or platform-namespace documents is
    refused.

- `canAccessSecrets` and `environmentSecretShortNames` on 51 agent declarations (44 generated
  contracts once offers several agents declare are merged).
- GCP `GcpFunction` takes `sourceFile` (Python: the entry-point file in the source zip), and
  `runtime` lists the usual runtime ids (a warning, not a refusal: the region decides).
- **Breaking (see above).** GCP `NetworkAndCompute.PaaS.CloudRun` (the Cloud Run container
  platform) declares `region` only: the agent creates no resource for it, and
  `NetworkAndCompute.CaaS.CloudRunService` is no longer published as an alias of it. The
  workload keys (`image`, `port`, `environment`, `cpu`, `memory`, `minInstances`,
  `maxInstances`, `concurrency`, `ingress`, `serviceAccountEmail`) are declared on
  `CloudRunService` only. No SDK offer emits the platform type (the `CloudRun` offer has emitted
  `NetworkAndCompute.CaaS.CloudRunService` since 2.13.0), and its generated contract is not
  exported, so no SDK caller changes. A component of the platform type written by other means:
  the agent (since v8.28.0; pinned here at v8.31.0) no longer reads its workload keys; a Cloud
  Run service it deployed before keeps running unchanged, is reported in `contractWarnings`
  (`legacyPlatformService`), and is deleted with the component. Model the workload as a
  `CloudRun` (`CloudRunService`) component instead.
- Azure Container Instance `dnsNameLabel` (5 to 63 characters, warning) and `restartPolicy`
  (`Always`, `OnFailure`, `Never`, warning) publish their checks.
- caas-k8s publishes MinIO as two offers: `Storage.CaaS.MinioTenant` (what `MinIO` emits,
  unchanged: same type, same keys) now serves only `Storage.CaaS.MinIO`, and the new
  `BigData.CaaS.MinioTenant` serves `BigData.CaaS.MinIO`, as the catalogue already offered it.
  The agent dispatches by offer type and the same handler type serves both (the
  `BigData` registration also checks ownership of an existing tenant), so a deployed
  `Storage.CaaS.MinioTenant` component reconciles as before. Service types are catalogue
  placement: the SDK reads none, and no SDK offer emits `BigData.CaaS.MinioTenant`.
- New agent offers without an SDK offer yet: Azure `Messaging.PaaS.AzureRelayHybridConnection`,
  caas-k8s `BigData.CaaS.MinioTenant` and `Storage.CaaS.MinioBucket`.
- **Behavior change (see above).** caas-k8s `TraefikGateway` `chartVersion` defaults to 42.0.0
  (was 39.0.9). In the agent, whatever the SDK version: a gateway with `chartVersion` unset, or
  set to the former default `39.0.9` (read as unset, with a `TraefikChartVersionFormerDefault`
  warning), is upgraded to chart 42.0.0 running Traefik v3.7.15 on its next reconcile. The SDK
  sends no default. To stay on a chart, set `chartVersion` to a version that was never a
  default.
- Agent behavior changes, no key changed (descriptions updated): Traefik v3 (v3.7.15) with
  traces over OTLP/HTTP only (a non-OTLP `tracing.jaeger` endpoint is remapped to
  `http://<host>:4318/v1/traces` and reported in `contractWarnings`); a new .NET Azure Function
  with no declared `FUNCTIONS_WORKER_RUNTIME` runs the worker its zip package is built for.
- Other changes are description text only.

## 2.14.0

### Added — `withEnvironmentSecrets` on offers that can access environment secrets

An agent contract may flag an offer `canAccessSecrets` and declare the component parameter
`environmentSecretShortNames` with it (fractal-cloud-agents #966, not yet in a release the
snapshot pins). The generator now carries the flag (`OfferContract.canAccessSecrets`), and a
flagged offer gets `withEnvironmentSecrets(shortNames)`:

    select: {api: EcsService({}).withEnvironmentSecrets(['db-password'])}

It sends `environmentSecretShortNames`. Only flagged offers have it in their type, so calling it
on any other offer is a compile error; called past the type, it refuses by name. Blank or
repeated short names are refused, by position and without echoing them, whether set through
the method or as the raw config key. Until the snapshot
is re-pinned to an agent release that publishes the flag, no shipped offer has the method.

### Fixed — `EcsService` and `CloudRun` take `withEnv` and `withSecretEnv`

The ECS task definition and Cloud Run service contracts declare `environment` (variable name
to a value or to `{"$envSecret": "<shortName>"}`), but the SDK refused both setters as
"declares no container environment / container secrets". Both now become `environment`.
A variable set in both is refused, and so is a `withSecretEnv` value that is not a
`secretRef(...)`.

### Changed — a secret reference is exactly `{$envSecret}`

`isSecretRef` no longer accepts a tagged object with other keys beside `$envSecret`: such an
object could carry a raw value next to the tag. It is refused wherever a reference is
required (`secretEnv` on every offer).

## 2.13.1

### Changed — contracts re-pinned

The offer definitions are generated from fractal-cloud-agents **v8.25.11** (aws, azure,
gcp, oci) and aria-agent-caas-k8s **v1.8.1** (were v8.25.10 and v1.8.0); aria-agent-aruba
v0.0.22 and aria-agent-openshift v0.1.0 are unchanged. No key is added, removed or
renamed, and `contracts/key-aliases.json` is unchanged (the generator reports no stale
entry). What changes:

- `TraefikGateway` `forwardAuthAddress` must be an absolute http(s) URL **without
  credentials** (no user info before `@`) and with well-formed `%` escapes. A URL that
  carries a credential is refused while the Live System is built, without echoing the
  value. Move the credential out of the URL.
- `AzureFunction` `storageAccountConnectionString` is marked sensitive by the Azure agent
  itself. The SDK already treated it as a secret (it takes a `secretRef(...)` and a
  refusal never shows it), so nothing changes for callers.
- Descriptions only: AWS `Lambda` `sourceArtifact` (any registry for a zip), Azure
  Function `appSettings`, `siteConfig` (the .NET isolated worker) and `sourceArtifact`,
  GCP Cloud Functions `runtime`.

### Fixed — `AwsSqsQueue` refuses a name its dead-letter queue cannot fit

The AWS agent always creates the queue's dead-letter queue, named `<queueName>-dlq`
(`deadLetterEnabled: false` is refused), and names the queue after the component id
when `queueName` is unset. SQS takes at most 80 characters, so the base name can be at
most 76. The contract only warns about a longer `queueName`, which then cannot deploy;
the SDK now refuses it while the Live System is built, and refuses a component id
longer than 76 characters when no `queueName` is set, naming the fix.

### Fixed — `withEncryption('at-rest')` on `AzureBlob` is satisfied, not sent

`AzureBlob` sent the neutral `ObjectStorage.withEncryption('at-rest')` to the Azure
agent's `encryption`, which is the storage account's customer-managed-key object, so
the Live System was refused with `(value withheld) is not the object 'encryption'
takes`, naming no fix. Azure Storage always encrypts at rest, so `'at-rest'` is now
satisfied and not sent, as on `AwsS3`, `GcsBucket`, `AzureServiceBus` and
`GcpPubSub`; `'none'` is refused while the Live System is built, naming the fix.

A customer-managed key is set with the offer's own `encryption` config
(`AzureBlob({encryption: {keySource: 'Microsoft.Keyvault', keyVaultProperties: ...}})`),
which `AzureServiceBus` now also takes in its config type. No other offer of a
component with `withEncryption` sends it to a key of another shape: a new check
instantiates every offer with every neutral setter and validates each emitted value
against the agent's contract.

## 2.13.0

### Breaking — what to change when upgrading

2.13.0 is a minor release that breaks the following, by the maintainers' decision (no
consumer is known to use the removed APIs). Each item links to its section below.

- **`CertificateManager`, `CertificateManagerNode`, `CertManager`, `CertManagerConfig`
  removed** from the package's exports. cert-manager is internal to `TraefikGateway` now. Replace the component
  with `dnsZones` (TXT write on the zone of the gateway's hosts) and `acmeEmail` on the
  gateway, and remove the `CertificateManager` component only once the caas-k8s agent
  is v1.6.0 or later (see "Removed (BREAKING) — `CertificateManager`...").
- **`ObservabilityElastic` removed** from the package's exports. Select `GrafanaLoki` for `Logging`. Deployed
  Elastic resources are left running, unmanaged.
- **`Jaeger` storage keys removed.** `storageSettings` and `storageClassName` are gone;
  `Jaeger` must link to exactly one `StorageOpenSearch` with `access: 'read-write'` and
  depend on it.
- **`HetznerServer` emits `NetworkAndCompute.IaaS.HetznerCloudServer`** (was
  `NetworkAndCompute.IaaS.HetznerServer`), and **`OpenshiftVm` emits
  `NetworkAndCompute.IaaS.OpenshiftVirtualMachine` with delivery model `IaaS`** (was
  `NetworkAndCompute.CaaS.OpenshiftVm`, `CaaS`); `OpenshiftSecurityGroup` emits
  `NetworkAndCompute.CaaS.OpenshiftSecurityGroup`. No agent declares the old types, so a
  Live System stored with one holds a component that was never reconciled and owns no
  infrastructure. Redeploy the Live System with 2.13.0: the update gives the component
  its new type, which the agent then creates. Nothing has to be deleted. A component
  another Live System references cannot be retyped (`409
  ComponentReferencedByAnotherLiveSystem`): remove the reference first. `OpenshiftVm`
  also requires `name` and `image`. `HetznerServer`'s `region` is sent as `location`,
  the key aria-agent-hetzner reads (the config key stays `region`; a consumer reading
  the emitted parameters reads `location`).
- **`EcsService` and `CloudRun` emit the types their agents reconcile**
  (`NetworkAndCompute.CaaS.ECSService` plus a `<id>-task` task definition, and
  `NetworkAndCompute.CaaS.CloudRunService`, delivery model `CaaS`). Their old
  placeholder types were never reconciled either; redeploy as above.
- **`AwsSesIdentity` requires `mailType` with `productionAccess: true`**, as the AWS
  agent does (it assumes no kind of mail and sends no request without one). Add
  `mailType: 'TRANSACTIONAL'` or `'MARKETING'`.
- **`LoadBalancer` declares its subnets** (`subnets: [...]`) for `AwsLb`, `AzureLb` and
  `GcpGlb`.
- **Config keys the agents dropped, as of the contracts this release is generated from**
  (fractal-cloud-agents v8.25.10, aria-agent-caas-k8s v1.8.0; see "Changed — contracts
  refreshed"), are no longer accepted, and the neutral guardrails that reached them are
  refused naming the offer:
  - the Java agents no longer reconcile the CaaS Spark and Kafka offers, so only what
    aria-agent-caas-k8s reads remains: `CaaSSparkCluster` loses `sparkOperatorName`,
    `CaaSSparkJob` `mainApplicationFile`, `sparkOperatorName`, `type`, `mode`,
    `arguments`, `sparkConf`, the driver / executor sizing and the restart keys,
    `KafkaTopic` `clusterName`; `withSparkVersion` (cluster), `withMaxRetries` (job)
    and `withMessageRetentionHours` (topic) are refused;
  - `EntraExternalId` loses `resourceGroup` and `location`, and refuses
    `withPasswordPolicy`, `withSessionDuration` and `userDirectoryName`;
  - `Eks` refuses `withNetworkPolicyProvider`; `AzureContainerApp` loses
    `resourceGroup`; `AzureNsg` `description`, `AzureSubnet` `vnetName`, `GcpSubnet`
    `networkName`, `Gke` `roles` / `windowsAdminUsername`, the Azure Postgres DBMS
    Citus keys and `Prometheus` `grafanaConfigSecretId` are gone.
- **Offer configs come from the agents' contracts**: keys no agent reads are no longer
  accepted, and some keys were renamed to the agents' spelling (see "Changed — offer
  configs are generated from the agents' published contracts").

### Changed — contracts refreshed

The offer definitions are generated from fractal-cloud-agents **v8.25.10** (aws, azure,
gcp, oci) and aria-agent-caas-k8s **v1.8.0** (were v8.25.2 and v1.6.0); aria-agent-aruba
v0.0.22 and aria-agent-openshift v0.1.0 are unchanged. These contracts carry the value
constraints the SDK now checks before deploy (CloudFront, SES, SQS, SNS, S3, RDS ranges,
patterns and vocabularies; caas-k8s namespaces and counts). `StorageOpenSearch` is now
defined from its published contract (`Storage.CaaS.OpenSearch`; config gains
`sysctlInit`). The Elastic contracts are gone, as the offer is. The new keys
(`size` on the VMs, OCI `compartment`, `ocpus` / `memoryInGBs`, GCP Postgres
`instanceEdition` / `instanceTier`, `Prometheus` `apiGatewayUrl`) are config keys; a
neutral `withSize` is still sent under the vendor key, which also takes a vendor
machine type. `Jaeger` keeps refusing `storageSettings` / `storageClassName`: the
contract marks them deprecated at warning level only (the agent refuses them on a new
Jaeger). `contracts/key-aliases.json` is unchanged: the agents still declare
`diableLocalAuth` and `versioningEnabled` as separate parameters.

### Fixed — release review

- **A validation answer the SDK cannot read no longer fails a deploy.**
  `cloud.liveSystems.deploy` and `cloud.liveSystems.validate` check the whole shape of
  the control plane's answer, nested parts included (each component's `fields`, each
  field's `issues`, each issue, a non-null `summary`). A partial or differently
  versioned answer is treated like no validation at all: `deploy` warns
  (`WARN Live System validation unavailable, submitting`) and submits, `validate`
  returns `undefined`. Before, it failed the deploy with a `TypeError`.
- **Value constraints come from the agents' published contracts.** Every parameter an
  offer emits for its own offer type is checked against the contract of that offer
  type while the Live System is built (`toLiveSystem()`), whether it came from the
  offer's config, a neutral translation or an Interface operation: its type, its
  closed vocabulary (`values`, unless only warned about) and its constraints
  (`pattern`, `minLength` / `maxLength`, `minimum` / `maximum`, unless `level: warn`).
  An environment-secret reference is accepted for any key. Before, only neutral
  translations were checked, and the 2.13.0 release review had re-added hand-written
  per-parameter value checks to make up for it; those are removed again (see "Changed
  — single parameter values are the contracts' to check"). Keys a contract requires
  are required by the offer's config type; the control plane checks them at deploy,
  and may supply one itself (IPAM fills a subnet's `cidrBlock`).
- **Array parameters are checked as the contract spec says** (aria-spec
  `tests/contract/SPEC.md`): a `pattern` on an array applies to each item with a
  rendering (references and objects are skipped), and `minItems` / `maxItems` bound the
  item count. A pattern always matches the whole value. An item's value is never shown.
- **A gateway's own certificate covers only the hosts it can issue for.** A
  `TraefikGateway` that issues its certificate through its DNS zone grants covers each
  host whose zone grants TXT write, not every host once one zone does (as
  aria-agent-caas-k8s names the covered hosts only). A CloudFront alias or a route host
  on another zone is refused as not covered by the gateway's certificate.
- **A validate route that cannot answer does not fail the deploy.** A 5xx, a network
  error or a timeout from `POST /livesystems/validate` is treated like a control plane
  without validation: `deploy` warns (`WARN Live System validation unavailable,
  submitting`, in `wait` mode) and submits, in both modes, and `validate` returns
  `undefined`. A 4xx is an answer and still fails the call.
- **A workload's `secretEnv` is marked sensitive** in the generated contract, as a map
  of secret values, so a refusal never shows it.
- **What the contract check found.** `AzureServiceBus` sent the neutral
  `Broker.withEncryption('at-rest')` to the agent's `encryption`, which is a
  customer-managed-key map: `'at-rest'` is now satisfied (Service Bus always encrypts
  at rest) and not sent, and `'none'` is refused. `K8sWorkload` sends `maxSurge` /
  `maxUnavailable` as the strings the contract declares (`"1"`, `"25%"`); the agent
  reads a count in either form.
- **Rules that combine several parameters stay**, as the agents apply them and as no
  contract can express them: `AwsSesIdentity` `productionAccess` (account-wide,
  cannot be reverted) without `mailType`, `websiteUrl` or `useCaseDescription`, and a
  MAIL FROM domain longer than a domain name; `AwsCloudFront` aliases without an
  origin, `redirectTo` together with an origin, an alias equal to the redirect
  target's host (an endless redirect), `spaFallback` with `errorDocument`;
  `TraefikGateway` ForwardAuth settings without `forwardAuthAddress`, `host` not
  covered by `tlsHosts`, a TLS Secret without hosts, `plainHttp: false` without TLS,
  `tlsCertificateArn` with Traefik TLS, and the removed `forwardAuthExcludedPrefixes`.
- **A key an agent declares twice is one key with a deprecated alias.** The Azure
  agent declares the misspelling `diableLocalAuth` next to `disableLocalAuth`
  (`Messaging.PaaS.EventHubNamespace`), and the AWS agent `versioningEnabled` next to
  `versioning` (`Storage.PaaS.AwsS3` / `S3`, `BigData.PaaS.AwsS3Datalake` / `S3`), each
  as a separate parameter. The generated contracts now carry only the canonical key,
  with the other as a deprecated alias (`contracts/key-aliases.json`, which fails the
  generator once the agent declares the alias itself). `withVersioningEnabled` on an
  `ObjectStorage` or a `Datalake` selected as `AwsS3` / `AwsS3Datalake` is sent as
  `versioning`, the key the agent reads first; `versioning` is no longer a config key
  of those offers, the guardrail sets it.

- **`deploy` reports what was not validated, and decides create or update last.**
  It logs `WARN Live System validation skipped a component` for each component the
  control plane did not validate (`validated: false`), naming the component and the
  reason, and still submits. It checks whether the Live System exists again right
  before submitting, so one created or deleted while it was being validated is
  updated or created as it now is.
- **Contract generator.** A key is deprecated when any agent declaring the offer
  deprecates it (a `false` from another agent no longer wins). Collections of secret
  values are marked sensitive too (`apiKeys`, `secrets`, `connectionStrings`, ...; not
  `imagePullSecrets`).
- A neutral VM size, a contract key and a `secretEnv` name are looked up as own
  properties only, so `constructor` or `__proto__` is neither a size nor a key.

### Removed — `ObservabilityElastic`

The Elastic stack is no longer offered: the agents retired `Observability.CaaS.Elastic`
(fractal-cloud-agents #947), so `ObservabilityElastic` is removed with no deprecation
window. Select `GrafanaLoki` for `Logging`. Deployed Elastic resources are left running,
unmanaged.

### Added — `Search` component and `StorageOpenSearch`

- **New component `Search`** (`Storage.Search`, the catalog's `Storage.CaaS.Search`),
  with no neutral parameters.
- **New offer `StorageOpenSearch`** (`Storage.CaaS.OpenSearch`, aria-agent-caas-k8s):
  OpenSearch on Kubernetes with the security plugin on. Config `namespace`, `replicas`,
  `storage`, `storageClassName`, `memory`, `cpu`, `dashboards`, `values`, all optional.
  Hand-written until the agent publishes it in its contract.
- **New link helper `searchLinkSettings({access, indexPrefix?})`** and type `SearchLink`
  for a consumer → search link: `access` is `read`, `write` or `read-write` (required);
  `indexPrefix` defaults to `<consumerId>-`. `toLiveSystem` refuses a link to a
  `StorageOpenSearch` the agent would refuse: no `access`, an unknown one, or a blank,
  wildcard or upper-case prefix. The catalog spelling `accessMode` is accepted.
- New public type `OpenSearchConfig`.

### Breaking — `Jaeger` keeps its traces in OpenSearch

`Jaeger` no longer has a datastore of its own. It must link to exactly one
`StorageOpenSearch` (or a reference to one) with `access: 'read-write'` and depend on
it; `toLiveSystem` refuses it otherwise, naming the remedy. The link's `indexPrefix`
defaults to `<id>-jaeger-`. The config keys `storageSettings` and `storageClassName` are
removed (a JavaScript caller passing them is refused). Needs the revived Jaeger offer in
fractal-cloud-agents and the OpenSearch offer in aria-agent-caas-k8s.

### Added — components ask for access to environment DNS zones

`ApiGateway`, `Workload` and `EmailSender` gain `withDnsZones([{name, access}])`: the
environment DNS zones the component may read or write in, e.g.
`[{name: 'example.com', access: {TXT: 'write'}}]`. The control plane grants the
component's own identity that access, cut down to each zone's `componentAccess`
ceiling, in the copy of the zone on the component's own cloud; the component writes
its records itself. `access` maps `'*'` or a record type (`A`, `AAAA`, `CAA`, `CNAME`,
`MX`, `PTR`, `SRV`, `TXT`) to `none`, `read` or `write`.

- It is an **open default**, not a guardrail: the zones depend on the environment a
  Live System runs in, so an Interface operation may change them. New authoring
  primitive `openDefault` (the unlocked counterpart of `guardrail`).
- A list the control plane could not read (two entries for one zone, a type such as
  `NS` that cannot be granted, an unknown level) is refused when it is set.
- `TraefikGateway` and `K8sWorkload` send it (aria-agent-caas-k8s). It is the
  component's, not an offer config key: `K8sWorkload({dnsZones})` does not compile,
  and a JavaScript caller passing it is refused when the Live System is built, naming
  `withDnsZones`, instead of the key replacing the component's zones. Every other offer of
  these components refuses it, naming the offer: their agents take no DNS zone access.
  `AwsSesIdentity` refuses it until the AWS agent writes the SES records through a
  grant; it publishes them as output fields meanwhile.
- New public types: `DnsZoneAccessRequest`, `DnsZoneAccess`, `DnsAccessLevel`,
  `DnsGrantableRecordType`.

Needs fractal-livesystems v2.37.0 and fractal-environments v3.38.0 or later; the
zone's agent grants only with the `dnsZoneGrants` capability (fractal-cloud-agents
with DNS zone grants).

### Added — OpenShift offers from aria-agent-openshift's contract; `OpenshiftIpAddressPool`

aria-agent-openshift v0.1.0 publishes its parameter contract; the OpenShift offers are
generated from it (`contracts/snapshot/aria-agent-openshift.json`) like the cloud offers.

- **New `OpenshiftIpAddressPool`** (Subnet, `NetworkAndCompute.CaaS.OpenshiftIpAddressPool`):
  a MetalLB `IPAddressPool` and its `L2Advertisement` / `BGPAdvertisement`. Config `name`,
  `addresses` (CIDRs or ranges), `advertisement`, `interfaces`, `nodeSelector`. The
  Subnet's `withCidrBlock` becomes its one CIDR; a pool with no addresses is refused.
- **An `OpenshiftService` of `serviceType: 'LoadBalancer'` takes its address from one
  pool**, the `OpenshiftIpAddressPool` it declares as its subnet: `toLiveSystem` refuses
  one without a pool, with two, or with a subnet of another offer (which the agent does
  not read), like `AwsLb`/`AzureLb`/`GcpGlb`. A ClusterIP (the agent's default) or
  NodePort Service, with or without a Route, takes no address: it needs no subnet, and
  one it declares is refused, since the agent would not use it. Config is the agent's
  (`serviceType`, `port`, `targetPort`, `protocol`, `createRoute`, `routeHostname`,
  `routeTlsTermination`, `name`); `withScheme` is refused (the address comes from the pool).

### Fixed (BREAKING for TypeScript callers) — OpenShift offer types the agent reconciles

- `OpenshiftSecurityGroup` emitted `NetworkAndCompute.CaaS.OpenshiftNetworkPolicy` and
  `OpenshiftVm` emitted `NetworkAndCompute.CaaS.OpenshiftVm`; no agent reconciles either.
  They emit `NetworkAndCompute.CaaS.OpenshiftSecurityGroup` and
  `NetworkAndCompute.IaaS.OpenshiftVirtualMachine` (delivery model `IaaS`).
- Neutral setters reach the agent under its keys: security group rules as the JSON
  strings it parses (egress peer as `destCidr`), `withEnv` as `envVars`, `withResources`
  as `cpuRequest`/`memoryRequest`/`cpuLimit`/`memoryLimit`, `withPublicSSHKey` as
  `sshPublicKey`. Those it cannot honor are refused, naming the offer: Workload
  autoscaling, probes, rollout, disruption budget, node selector, stop hook and timeout,
  topology spread, `withSecretEnv`, `withDnsZones`; VM `withOsType`, `withSize`,
  `withTags`; ObjectStorage `withStorageClass` (a tier, not a Kubernetes
  StorageClass), versioning, encryption, retention, tags and public access.
- Config types follow the contract. `OpenshiftVm` requires `name` and `image`, and
  `OpenshiftPersistentVolume` `name` and `storageSize`: the agent refuses either
  without them although its contract marks them optional. `OpenshiftVm({userData})`
  alone no longer compiles.

### Added — `componentAccess` on environment DNS zones

An environment zone (`withDnsZones`) takes `componentAccess`, the ceiling on what its
components may be granted, e.g. `{'*': 'read', TXT: 'write'}` (new type
`DnsZoneComponentAccess`). Absent or empty, nothing is granted. A type takes `write` or
`none` only: any access reads the whole zone, so read is allowed for every type at once
(`'*': 'read'`). A per-type `read`, an unknown type or level, or a ceiling that is not a
map is refused when the tree is resolved, naming the environment and the zone, as
fractal-environments refuses it. Write is granted only in a `lax` zone and on the zone's
`allowedRecordTypes`; the control plane warns about the rest. Needs
fractal-environments v3.38.0 or later.

### Added — `TraefikGateway` issues its own certificate; `tlsClusterIssuer` deprecated

The gateway issues its own certificate (ACME DNS-01) when it has TLS hosts
(`tlsHosts`, or `host`), no `tlsSecretName`, and its component's `dnsZones` grant it
TXT write on the zone of a host: the agent runs one cert-manager per cluster, shared by
its gateways, and solves the challenge through the gateway's grant. New config keys
`acmeEmail` and `acmeServer` (`'production'`, the default, `'staging'` or an
`https://` directory URL). New output fields `certManagerRelease`, `clusterIssuerName`
and the identity granted DNS access.

`tlsClusterIssuer` is `@deprecated` and still compiles: the agent ignores it with a
warning, keeps serving a certificate it issued, and moves that certificate to the
gateway's own issuer once its grant is in force. A gateway asking for TXT write on the
zone of its host now counts as terminating TLS for the `AwsCloudFront` checks (an https
VPC origin, aliases covered by its hosts); the refusal for a gateway without TLS names
`dnsZones` instead of `tlsClusterIssuer`.

A gateway whose only certificate source is `tlsClusterIssuer` is **refused** when the
Live System is built, naming the gateway and the fix: aria-agent-caas-k8s requests no
certificate from it, so a new gateway would wait for a Secret nothing writes, and the
SDK cannot know whether an earlier certificate exists. Give the gateway `dnsZones` with
TXT write on the zone of its hosts (a certificate already served from the issuer is kept
until the gateway's own is issued) or `tlsSecretName`, then drop `tlsClusterIssuer`;
next to either it is accepted and ignored. It no longer counts as terminating TLS for
the `AwsCloudFront` checks.

`tlsHosts` without a certificate source (no `tlsSecretName`, and no `dnsZones` with TXT
write on the zone of a host) is refused when the Live System is built, naming the
gateway, as the agent refuses it rather than serve plain HTTP.

While a gateway moves to its own issuer the agent warns `TlsServedFromRetiredIssuer`,
`CertManagerAdoptionHeld` and, on delete, `CertManagerIdentityKept`; see the README.

Needs aria-agent-caas-k8s v1.6.0 or later; the offer configs are generated from its
contract.

### Added — `cloud.boundedContexts`

Create, read, list and delete Bounded Contexts, so a script can create the one an
environment refers to: `create({type, ownerId?, shortName, displayName, description?,
icon?})` (an upsert), `get(owner, shortName)` (`null` when absent), `list(owner)` and
`delete(owner, shortName)`. An owner is `{type: 'Organizational', ownerId}` or
`{type: 'Personal'}`, the caller's own. A `BoundedContext` carries its `qualifiedId`
(`Type/ownerId/shortName`), which an environment's `withResourceGroup` takes. New
public types: `BoundedContext`, `BoundedContextId`, `BoundedContextOwner`,
`BoundedContextDefinition`.

### Fixed — refusals never echo a secret; reported validation errors are logged

- A translated value the agent's contract would not take is refused naming the key and
  what was expected. Its value is withheld by default. It is shown only when all of
  these hold: it is a number, a boolean, or an identifier checked against the key's
  allowed values; the parameter is not marked `sensitive`; and the key is not named
  like a secret (password, token, pre-shared key, connection string, ...). Every other
  string, object or array is withheld whatever its key, since it may carry a
  credential a contract does not mark (a connection string, user data, a URI with
  user info). No string outside a closed vocabulary is ever shown.
- A key named for a secret value (`...Password`, `...Passphrase`, `...Secret`,
  `...Token`, `...ApiKey`, `...AccessKey`, `...PrivateKey`, `...PresharedKey`,
  `...ConnectionString`) is generated `sensitive` even when its agent does not mark
  it, so it takes a `secretRef(...)` and is never shown. The one key this changes is
  `AzureFunction`'s `storageAccountConnectionString` (it embeds the storage account
  key), which fractal-cloud-agent-azure v8.25.2 leaves unmarked: pass it as
  `secretRef('<shortName>')`. A secret's name or id (`secretName`, `...SecretId`) is
  not a secret and is unchanged.
- Two route declarations to one gateway whose link settings contradict are refused
  showing a timeout, retry count or port, and withholding any other setting (a link
  setting may carry a token); before, both values were printed.
- `cloud.liveSystems.deploy` logs, in `wait` mode, every non-blocking issue the control
  plane reports, an error it does not enforce as well as a warning
  (`WARN Live System validation error (not enforced): ...`); before, such an error was
  dropped. The line carries the control plane's message, which renders no parameter
  value except one of the key's declared allowed values of a key that is not
  `sensitive` (aria-spec, contract `SPEC.md` section 16), never the value sent.
- The contract generator refuses an offer whose declaring agents share no allowed value
  for a key, and keeps a key `sensitive` when any of them marks it so. Every other
  member of a key several agents declare keeps its strictest reading instead of the
  first agent's: allowed values only warn or fold case when every agent declaring them
  says so; an older key (`aliases`) is kept only when every agent reads it; `derived`
  only when all agree; and two different `constraints` are refused, naming the agents.
- The Aruba contract is pinned to aria-agent-aruba v0.0.22, which marks
  `ArubaObjectStorageAccount.password` and `ArubaVpnTunnel.presharedKey` `sensitive`.
  It also declares `location` and `name` on `ArubaElasticIp` and `name` on
  `ArubaSecurityGroup` (all optional).

### Removed (BREAKING) — `CertificateManager`, `CertificateManagerNode`, `CertManager`, `CertManagerConfig`

The caas-k8s agent (v1.6.0) retired the offer `Security.CaaS.CertManager` and the component
`Security.CertificateManager`: cert-manager is now internal to `TraefikGateway` (see
above), and the agent no longer declares either. The `CertificateManager` component
factory and its `CertificateManagerNode` type, the `CertManager` offer and the
`CertManagerConfig` type are removed.

**Migrating.** Give the gateway's component `dnsZones` with TXT write on the zone of its
hosts, allow it in the zone's `componentAccess` (in a `lax` zone), set `acmeEmail`, then
remove the `CertificateManager` component from the Live System. Remove it only once the
caas-k8s agent reconciling it is v1.6.0 or later: that release
reconciles a leftover component to nothing (`RetiredOffer`) and completes its deletion
without touching the cluster, adopting its cert-manager; an older agent deleting it
uninstalls cert-manager, and a gateway still serving a certificate from it loses
renewal. The retired offer's ClusterIssuer and its former IAM roles are left for an
operator to remove.

**Why removed, not deprecated.** A deprecated builder would keep emitting a component
no agent declares, which the agent reconciles to nothing; there is no behavior left to
deprecate. The removal ships in the 2.13.0 minor, with no shim, by the maintainers'
decision ("nobody is using those. remove and keep minor"): no
consumer uses these types, so it breaks no one (as the `LogShipper` break shipped in
the 2.11.0 minor). It is a compile error only: deployed infrastructure changes when the
component is removed from a Live System, in the order above.

### Changed — dependencies

- `vitest` and `@vitest/coverage-v8` 5.0.5 (development only).

### Added — `dependsOn` on every component an offer may need to place

`ApiGateway`, `ServiceMesh`, `IdentityProvider`, `ObjectStorage`,
`RelationalDbms`, `Broker`, `Monitoring`, `Tracing` and `Logging` gain
`dependsOn(other)`. Without it, the cluster that a self-hosted gateway, broker or
monitoring stack is installed on could not be declared
from TypeScript, and neither could the subnets an RDS DBMS is placed in. The agents
place these components through their dependencies, so they now get the dependency
they need.

`dependsOn` is ordering only: it carries no settings, and a runtime relationship
belongs in `links`. On every builder, declaring the same dependency again is now a
no-op instead of a duplicate entry, and a component that depends on itself is
rejected with an error naming it.

### Added — the control plane validates a Live System before it is deployed

`cloud.liveSystems.deploy` now asks the control plane (`POST /livesystems/validate`,
or `/livesystems/{id}/validate` for an update) to check every component's parameters
against the contract of its offer before submitting anything. A blocking issue refuses
the deploy with a `LiveSystemValidationError` carrying the full
`ParameterValidationResult` (issues per component and parameter, with fixes); in `wait`
mode one `ERROR Live System validation failed  system=… errors=… warnings=…` line is
logged, and each warning is logged as a `WARN` line. A control plane without validation
(404) is reported with a `WARN` line and the deploy continues. New:
`cloud.liveSystems.validate(ls)`, `DeployOptions.skipValidation`, and the result types
(`ParameterValidationResult`, `ComponentValidationResult`, `ValidationIssue`, ...). A
`400 OfferParametersInvalid` from the create or update is surfaced as the same error.

### Changed — single parameter values are the contracts' to check

**Rule: value constraints come from the agents' published contracts; the SDK no longer
hand-checks single parameter values; structural rules stay.** A parameter's type,
allowed values, pattern, length and range belong in the contract its agent publishes,
and the SDK checks every emitted parameter against that contract (see "Fixed — release
review"). The per-offer `validate` functions keep only what a contract cannot express:
rules on several parameters or components (dependencies, links, keys that exclude or
require each other), how the SDK encodes a value (an empty list sent blank), and
guardrails an offer cannot honor, which are refused naming the remedy.

So the SDK no longer refuses, at `toLiveSystem()`, a single value its agent's contract
does not constrain yet; the agent refuses it at deploy. That includes `AwsCloudFront`
host names, `redirectTo` grammar, `originProtocol`, WAF and timeout bounds and object
keys; `TraefikGateway` names, URLs, header names, CIDRs, counts and the ACM ARN
(`forwardAuthAddress` user info included: aria-agent-caas-k8s does not refuse it);
`Eks` node-pool names, architectures, capacity types and log types; the Grafana stack's
and `SqsExporter`'s namespaces, storage classes, retention, sizes and URLs; the RDS
DBMS storage type, login length, secure transport and log exports; SNS / SQS sizes
and ranges, names included; `AwsSesIdentity` domain, MAIL FROM label, website URL,
mail type and contact language; `AwsS3` `lifecycleExpirationDays`;
`AwsRoute53HostedZone` `recordManagement` set past the `DnsZone` setters (the setters
and the environment's `withDnsZones` still refuse it; `allowBulkDelete` is refused by
its contract type); and the `K8sWorkload` probe, rollout, autoscaling, disruption-budget,
grace-period, `ssmParameters` and `sesIdentityArns` values. A `secretEnv` value that
is not a `secretRef(...)` reference is still refused, without echoing it.

**Known gap.** The contracts this release is generated from carry many of these
constraints (see "Changed — contracts refreshed"), not all: aria-agent-caas-k8s declares
no constraint on `forwardAuthAddress` (a URL with user info included), host names,
CIDRs, Secret names, storage classes or URLs, several patterns only at warning level,
and fractal-cloud-agents none on EKS `controlPlaneLogTypes` or DNS `recordManagement`.
Such a value is refused by the agent at deploy rather than at `toLiveSystem()`.

### Breaking — a load balancer declares its subnets

A load balancer is placed only in the subnets it declares (the agents refuse one
without a Subnet dependency, fractal-cloud-agents #872), so `LoadBalancer` now takes
them: `LoadBalancer({id: 'edge-lb', subnets: [subnet]})`. `AwsLb`, `AzureLb` and
`GcpGlb` refuse a Live System whose load balancer has no dependency on a subnet of
their own cloud. Whether a load balancer needs a subnet depends on the offer selected
for it, so `subnets` is optional on the component and the offer checks it: an OpenShift
ClusterIP or NodePort Service takes no address and declares none.

### Changed — offer configs are generated from the agents' published contracts

Every offer whose agent publishes a parameter contract is now defined from it: its
offer type, its config keys, their types and which are required come from the
contract (fractal-cloud-agents v8.25.2, aria-agent-caas-k8s v1.6.0,
aria-agent-aruba v0.0.20), and every vendor key an offer writes from a neutral parameter (`lbScheme`,
OCI `keyName`, the caas-k8s workload keys) is named through it, so a key an agent
renames or drops is a compile error instead of a value nobody reads. See
[`docs/offer-contracts.md`](docs/offer-contracts.md). Offers whose agent publishes no
contract (Hetzner, OpenShift, vSphere, `Keycloak`) are unchanged.

New public types: `OfferContract`, `ContractConfig`, `ContractParameters`,
`ContractParameter`, `ContractValue`, `ContractValueType`, `ContractDeclaration`. An
`Offer` carries its `contract`, and an offer constructor exposes `offerType`,
`satisfies` and `contract`.

**Breaking — config keys no agent read are removed.** A value set under them never
took effect:

- `AzureServiceBus`, `AzurePostgresDbms`, `AzureDatalake`: `resourceGroup`
  (`AzureNsg` keeps it, now optional: its agent declares it).
- `AzureApiManagement`: `sku`; the agent reads `skuName`. `publisherEmail` is now
  optional, as the agent declares it.
- `OciVcn`, `OciSubnet`, `OciSecurityList`, `OciInstance`: `region` (the OCI agent
  reads no per-component region). `OciSubnet`:
  `availabilityDomain` is now the agent's own key, `availabilityZone`.
- `GcpPostgresDbms`: `tier`. `ArubaMySqlDbms`: `region`.
- `TraefikGateway`: `forwardAuthExcludedPrefixes` (already refused at runtime).

**Breaking — keys the agents require are required.** Each of these failed at
reconcile when missing: `nodeTypeId` on `AwsDatabricksCluster`,
`AzureDatabricksCluster` and `GcpDatabricksCluster`; `sparkOperatorName` on
`CaaSSparkCluster` and `CaaSSparkJob`, and `mainApplicationFile` on `CaaSSparkJob`;
`apiConfig` on `GcpApiGateway`; `clusterName` on `KafkaTopic`; `elasticInstances` and
`storage` on `ObservabilityElastic`; `host` on `Ocelot`; `entryPoints` on `Traefik`.

**Breaking — a guardrail the selected offer's agent cannot honor is refused.**
`toLiveSystem` used to send it under a key nobody reads, so the Live System deployed
without it; it now throws, by design rather than warning: a guardrail is the
architect's requirement, and an offer that cannot meet it is the wrong offer. The
refusal names the offer, the component, the setter and its parameter, whether it is a
guardrail locked in the Fractal or a parameter left open, and why, and says how to fix
it:

    Offer APIManagement.PaaS.AwsCloudFront, selected for 'api-gateway', cannot honor
    withHttpsOnly ('httpsOnly'), a guardrail locked in the Fractal: <why>. Fix: select
    an offer for 'api-gateway' whose agent supports withHttpsOnly, or remove
    withHttpsOnly from 'api-gateway' in the Fractal.

A neutral value an offer cannot translate (e.g. `withSize('huge')`) is refused the same
way, adding "give withSize a value <offer> accepts". `maxSurge` and `maxUnavailable` are
named by their setter, `withRollout`. A Fractal that set any of these and
selected one of these offers built in 2.12.0 and is refused from 2.13.0 on (neutral
parameter names; the setter is `with<Name>`, e.g. `tags` is `withTags`, and
`maxSurge` / `maxUnavailable` are `withRollout`):

  - `AwsVpc`: `tags`
  - `AzureVnet`: `tags`
  - `GcpVpc`: `cidrBlock`, `tags`
  - `Ec2Instance`: `osType`, `tags`
  - `AzureVm`: `osType`, `tags`
  - `GcpVm`: `osType`, `tags`
  - `Aks`: `kubernetesVersion`, `networkPolicyProvider`
  - `EcsCluster`: `kubernetesVersion`, `networkPolicyProvider`, `nodePools`
  - `AzureContainerAppsEnvironment`: `kubernetesVersion`, `networkPolicyProvider`, `nodePools`
  - `OciVcn`: `tags`
  - `OciInstance`: `osType`, `tags`
  - `AwsS3`: `storageClass`, `tags`
  - `AzureBlob`: `retentionDays`, `storageClass`, `tags`, `versioningEnabled`
  - `GcsBucket`: `retentionDays`, `tags`
  - `MinIO`: `encryption`, `retentionDays`, `tags`, `versioningEnabled`
  - `AzurePostgresDbms`: `highAvailability`, `sizeTier`
  - `GcpPostgresDbms`: `backupRetentionDays`, `engineVersion`, `highAvailability`, `sizeTier`, `storageGb`
  - `GcpMySqlDbms`: `backupRetentionDays`, `engineVersion`, `highAvailability`, `sizeTier`
  - `AwsRdsPostgresDbms`: `highAvailability`, `sizeTier`
  - `AwsRdsMySqlDbms`: `highAvailability`, `sizeTier`
  - `ArubaMySqlDbms`: `backupRetentionDays`, `engineVersion`, `highAvailability`, `sizeTier`, `storageGb`
  - `AwsRdsPostgresDatabase`: `charset`, `collation`
  - `AwsRdsMySqlDatabase`: `charset`, `collation`
  - `CaaSSparkCluster`: `autoTerminationMinutes`, `clusterName`, `dataSecurityMode`, `maxWorkers`, `minWorkers`
  - `CaaSSparkJob`: `jobName`, `taskType`
  - `CaaSMlflow`: `experimentName`
  - `AzureDatalake`: `retentionDays`, `versioningEnabled`
  - `GcpDatalake`: `retentionDays`
  - `AwsDatabricks`: `workspaceName`
  - `AzureDatabricks`: `workspaceName`
  - `GcpDatabricks`: `workspaceName`
  - `GcpPubSub`: `tier`
  - `Kafka`: `encryption`, `tier`
  - `AzureServiceBusTopic`: `deadLetterEnabled`, `maxDeliveryAttempts`, `partitionCount`
  - `GcpPubSubTopic`: `deadLetterEnabled`, `maxDeliveryAttempts`, `messageRetentionHours`, `partitionCount`
  - `KafkaTopic`: `maxDeliveryAttempts`
  - `AwsSnsTopic`: `deadLetterEnabled`, `maxDeliveryAttempts`, `messageRetentionHours`, `partitionCount`
  - `AwsSqsQueue`: `partitionCount`
  - `AwsCloudFront`: `cors`, `httpsOnly`, `rateLimit`, `routes`
  - `AzureApiManagement`: `cors`, `customDomain`, `httpsOnly`, `rateLimit`, `routes`
  - `GcpApiGateway`: `cors`, `customDomain`, `httpsOnly`, `rateLimit`, `routes`
  - `Ambassador`: `cors`, `httpsOnly`, `rateLimit`, `routes`
  - `Traefik`: `cors`, `httpsOnly`, `rateLimit`, `routes`
  - `TraefikGateway`: `cors`, `httpsOnly`, `rateLimit`, `routes`
  - `Prometheus`: `retentionDays`, `scrapeInterval`
  - `Jaeger`: `retentionDays`, `samplingRate`
  - `ObservabilityElastic`: `retentionDays`
  - `KubePrometheusStack`: `scrapeInterval`
  - `GrafanaTempo`: `samplingRate`
  - `SqsExporter`: `retentionDays`, `scrapeInterval`
  - `Ocelot`: `authenticationMode`, `mtlsMode`, `tags`
  - `Cognito`: `tags`
  - `EntraExternalId`: `tags`
  - `EcsService`: `autoscaling`, `maxReplicas`, `env`, `secretEnv`, `healthCheck`, `readinessProbe`, `livenessProbe`, `startupProbe`, `maxSurge`, `maxUnavailable`, `nodeSelector`, `podDisruptionBudget`, `preStopSleepSeconds`, `terminationGracePeriodSeconds`, `topologySpread`
  - `CloudRun`: `env`, `secretEnv`, `healthCheck`, `readinessProbe`, `livenessProbe`, `startupProbe`, `maxSurge`, `maxUnavailable`, `nodeSelector`, `podDisruptionBudget`, `preStopSleepSeconds`, `terminationGracePeriodSeconds`, `topologySpread`
  - `AzureContainerApp`: `env`, `healthCheck`, `livenessProbe`, `maxSurge`, `maxUnavailable`, `nodeSelector`, `podDisruptionBudget`, `preStopSleepSeconds`, `readinessProbe`, `secretEnv`, `startupProbe`, `terminationGracePeriodSeconds`, `topologySpread`
  - `AwsLambda`: `concurrency`
  - `AzureFunction`: `concurrency`, `memory`, `runtime`, `timeout`
  - `GcpFunction`: `concurrency`, `environment`, `memory`, `timeout`
  - `UnmanagedAi`: `tags`

A value the offer satisfies anyway is accepted and not sent (`withEncryption('at-rest')`
on `AwsS3`, `GcsBucket` and `GcpPubSub`, `withPublicAccess(false)` on `AwsS3`, `GcsBucket`
and `MinIO`, `withDeadLetterEnabled(true)` on `AwsSqsQueue` and `KafkaTopic`). This
replaces the 2.12.0 `scrapeInterval` / `samplingRate` refusal, whose message changes.
The `AzureServiceBus` offer no longer sends the neutral `tier` it consumes.

**Fixed — neutral setters that reached no agent now do**, under the agent's key:
`withSize` (EC2 `instanceType`, Azure `vmSize`, GCP `machineType`, OCI `shape`; the
first three are now optional in the configs), `withEngineVersion` on the RDS and Azure
PostgreSQL DBMS (`version`), `withStorageGb` on RDS (`allocatedStorageGb`) and Cloud SQL
MySQL (`instanceDataDiskSizeGb`), `withRetentionDays` on `AwsS3` / `AwsS3Datalake`
(`lifecycleExpirationDays`), `withMemory` / `withTimeout` on `AwsLambda`,
`withEnvironment` on `AzureFunction` (`appSettings`), replicas, autoscaling and CPU /
memory requests on `AzureContainerApp`, partitions on `KafkaTopic`,
retention on `AzureServiceBusTopic` (`defaultMessageTimeToLive`), `withCustomDomain` on
`AwsCloudFront` (`aliases`), `Traefik` (`hostname`), `TraefikGateway` and `Ambassador`
(`host`), and `cronSchedule` on `CaaSSparkJob` (`schedule`). An explicit vendor value
wins over an open neutral one and is refused against a locked one.

**Fixed (BREAKING for existing Live Systems: new offer types, delivery model `CaaS`) —
`EcsService` and `CloudRun` deploy.** They emitted placeholder types the agents
provision nothing for. `CloudRun` now emits `NetworkAndCompute.CaaS.CloudRunService`, and
`EcsService` an ECS task definition `<id>-task` plus the `NetworkAndCompute.CaaS.ECSService`
that depends on it, with the Workload's image, port, CPU / memory requests and replicas
translated into their keys. New `EcsCluster` offer (`NetworkAndCompute.PaaS.ECS`) for the
`ContainerPlatform` an `EcsService` workload depends on.

  **Existing Live Systems.** The old types (`CustomWorkloads.PaaS.AwsEcsService`,
  `CustomWorkloads.PaaS.GcpCloudRun`) are phantoms of the AWS and GCP agents: still
  registered, reading no parameters, provisioning nothing (their v8.25.2 contracts
  declare no provider resources, and fractal-cloud-agents'
  `docs/offer-parameter-contracts.md` lists both as "phantom, no parameters"). A Live
  System deployed with
  2.12.0 has no ECS service or Cloud Run service behind those components; deploying it
  with 2.13.0 creates them, under the new types (and, for ECS, the `<id>-task` task
  definition). Both agents reconcile the new types from fractal-cloud-agents v8.25.2 on;
  deploy that release first. Workload settings these offers cannot honor are refused
  (see above).

**Breaking — translated values must be values the agent accepts.** `withSize` takes
`small` / `medium` / `large` / `xlarge` (new `VmSize`, mapped to each vendor's machine types)
or that vendor's own type name, and refuses anything else; Kubernetes CPU / memory quantities
are converted (Container Apps `0.5Gi`, ECS CPU units and MiB) and refused when they are not
quantities; every translated value is checked against the contract's type, vocabulary and
constraints.

**Breaking — keys only some agents of a self-hosted CaaS offer read are not offered.** Any
of them may reconcile the component, so such a key is neither a config key nor a translation
target: `KafkaTopic` refuses `withMessageRetentionHours` (aria-agent-caas-k8s reads no
retention), `CaaSSparkCluster` / `CaaSSparkJob` refuse `withSparkVersion` / `withMaxRetries`,
and the Java-only sizing keys and `region` are no longer config keys of the CaaS offers.

**Added — every other contract key is an optional config key**, e.g. `AwsLb.lbType`,
the storage-account settings of `AzureBlob`, `AwsVpc.enableDnsHostnames`. Keys a
neutral setter fills (`lbScheme`, `cidrBlock`, `ingressRules`, ...) are not offered
as config, so a config value cannot bypass a locked guardrail.

### Fixed — IaaS parameters now reach the agents under the keys they read

- **`LoadBalancer.withScheme(...)` takes effect.** It was emitted as `scheme`, a key
  no agent reads: the AWS, Azure and GCP agents read `lbScheme`, so every load
  balancer got the agent default whatever the blueprint said (AWS and the SDK's
  absent value: `internet-facing`; Azure: `internal`; GCP: `INTERNAL`). `AwsLb`,
  `AzureLb` and `GcpGlb` now emit `lbScheme`, spelled for each agent: `internal` /
  `internet-facing` on AWS and Azure, `INTERNAL` / `EXTERNAL` on GCP. An unset scheme
  still emits nothing. A value other than `internal` or `internet-facing` (possible
  through a dev-open `.set('scheme', ...)`) is now refused at `toLiveSystem`. The
  blueprint keeps the neutral `scheme`. The type is exported as `LoadBalancerScheme`.

  **Existing AWS load balancers:** a load balancer whose blueprint asked for
  `internal` was created `internet-facing`. Its next reconcile now asks for
  `internal`, and the AWS agent refuses a scheme change on an existing load balancer
  ("scheme cannot be changed"). Drop `withScheme('internal')` to keep the running one,
  or let the agent recreate it by replacing the component. Azure and GCP read the
  scheme only when creating, so their existing load balancers are untouched.
- **`OciSubnet`'s availability domain takes effect.** The OCI agent reads it as
  `availabilityZone`, which is now the config key (`availabilityDomain` is removed,
  see above).
- **`VirtualMachine.withPublicSSHKey(...)` reaches OCI.** `OciInstance` now emits it as
  `keyName`, which the OCI agent writes to the instance's `ssh_authorized_keys`.
- **`HetznerServer` is reconciled.** It was emitted as
  `NetworkAndCompute.IaaS.HetznerServer`, the type of the retired Java Hetzner agent;
  `aria-agent-hetzner` reconciles `NetworkAndCompute.IaaS.HetznerCloudServer`, which
  is what the offer now emits. Its `region` is sent as `location`, the key that agent
  reads. No migration is needed: no running agent reconciled the old type, so no
  server was ever created from it. Evidence: aria-agent-hetzner declares
  `OfferHetznerCloudServer = "NetworkAndCompute.IaaS.HetznerCloudServer"` and its
  `location` key (`internal/reconciler/handlers/cloud_server.go:13` and `:40` in v0.2.0,
  the same in v0.1.0, its only other release); neither release declares
  `NetworkAndCompute.IaaS.HetznerServer`. Tested in `iaas_vendor_param_keys.test.ts`.
- **Hetzner network and firewall parameters match the agent.** `HetznerNetwork` sends
  the neutral `cidrBlock` as `ipRange` (it was ignored, and every network got
  `10.0.0.0/16`). `HetznerFirewall` sends each egress rule's peer CIDR as `destCidr`;
  the agent refused egress rules without one ("destCidr is required",
  `firewall_rules.go:106` in v0.2.0), so no firewall with egress rules was ever created
  from the old key and none changes shape. `region` on `HetznerNetwork`,
  `HetznerSubnet` and `HetznerFirewall` is deprecated and no longer sent: Hetzner has
  no location for those resources (a subnet is placed by `networkZone`).

## 2.12.0

### Changed — the 2.10.0 and 2.11.0 notes, corrected

- **2.10.0 and 2.11.0 are separate sections.** The packaged 2.11.0 CHANGELOG still
  listed everything since 2.9.7 under "Unreleased". Its own changes (SES production
  access on `AwsSesIdentity`, `LogShipper`) now sit under 2.11.0 with their own
  requirements table, the rest under 2.10.0. SES production access moved out of
  2.10.0 and its requirements row with it.
- **The `GrafanaAlloy` → `LogShipper` break says how it shipped.** The note no longer
  asks for a major version: the break shipped in the 2.11.0 minor. `GrafanaAlloy`
  exists since 2.9.5 (2026-10-03), so callers on 2.9.5 to 2.10.0 that select it for a
  `Logging` component break on upgrading; migrate as the 2.11.0 section describes.
- **Agent releases are named.** `EmailSender` needs fractal-cloud-agents v8.23.0
  (agents #829); SES production access needs the first fractal-cloud-agents release
  after v8.23.0 (agents #831).

### Changed — dependencies

- `@types/node` 26.6.5, `tsdown` 0.23.1 (development only).

## 2.11.0

### Changed (BREAKING for TypeScript callers) — `GrafanaAlloy` satisfies the new `LogShipper`

**BREAKING:** selecting `GrafanaAlloy` for a `Logging` component is now a type error,
and is refused while building the Live System (`does not satisfy`). It shipped in a minor
release regardless: `GrafanaAlloy` has existed since 2.9.5 (2026-10-03), and callers
written against 2.9.5 to 2.10.0 that select it for a `Logging` component break on
upgrading. Migrate as below.

Grafana Alloy is a log shipper, not a logging backend. Listed under `Logging` next to
Elastic and Loki, it was picked as one, and then failed without a Loki to ship to. The
catalogue now has a component for it (fractal-webbff #718), and the SDK follows:

- New component **`LogShipper`** (`Observability.LogShipper`), with
  `dependsOn(other)`. Its one blueprint dependency is the `ContainerPlatform` it runs
  on. It has no guardrails: a shipper stores nothing, so it has no retention.
- **`GrafanaAlloy`** now satisfies `Observability.LogShipper` instead of
  `Observability.Logging`. Its offer type (`Observability.CaaS.GrafanaAlloy`), its keys
  and the `GrafanaLoki`-dependency-or-`lokiPushUrl` check are unchanged, and so is what
  reaches the agent.

Migration: declare the shipper as a `LogShipper` that depends on its container
platform, and point Alloy at Loki with `lokiPushUrl`:

```ts
// before
const shipper = bp.add(Logging({id: 'shipper'})); // plus a dependency on the Loki component
// after
const shipper = bp.add(LogShipper({id: 'shipper'}).dependsOn(platform));
// select: {shipper: GrafanaAlloy({lokiPushUrl: 'http://loki.<namespace>.svc.cluster.local:3100/loki/api/v1/push'})}
```

The URL is the `pushUrl` output of the `GrafanaLoki` component. A hard-coded
`lokiPushUrl` does not follow the Loki if it moves and gives no start-up ordering; the
dependency path below does.

Alternatively, keep the shipper's dependency on the Loki component
(`.dependsOn(platform).dependsOn(logs)`, no `lokiPushUrl`). That is an extra
Live-System-level dependency which the web editor cannot express: the catalogue models
`LogShipper` with one dependency, so the component renders outside its platform group
in the web canvas.

Drop any `withRetentionDays` from the shipper: `LogShipper` has none, and Alloy never
read it. A Live System already deployed with Alloy on a `Logging` component keeps
reconciling (agents match the offer type), but its blueprint must be updated before
it is rebuilt with this SDK.

### Added — SES production access on `AwsSesIdentity`

- `productionAccess?: boolean`, `mailType?: 'TRANSACTIONAL' | 'MARKETING'`,
  `websiteUrl?`, `useCaseDescription?`, `contactLanguage?: 'EN' | 'JA'`. Sent only
  when set. `true` has the agent request SES production access once.
- With `productionAccess: true`, `websiteUrl` (http(s)) and `useCaseDescription` are
  required, and an unknown `mailType` / `contactLanguage` is refused, while building
  the Live System: the agent would send no request.
- Production access is account-wide and per region, and cannot be reverted.
  **Requires the first fractal-cloud-agents release after v8.23.0 (agents #831, not yet released)**, and the
  agent role from fractal-environments #511.

### Requirements — deploy these agents before upgrading to this release

| Feature | Needs |
|---|---|
| `AwsSesIdentity` `productionAccess`, `mailType`, `websiteUrl`, `useCaseDescription`, `contactLanguage` | the first fractal-cloud-agents release after **v8.23.0** (agents #831, not yet released); agent role from fractal-environments #511 |
| `LogShipper` | nothing new: the agent offer (`Observability.CaaS.GrafanaAlloy`, aria-agent-caas-k8s **v1.3.0**) is unchanged; the web catalogue lists it under Log Shipper from fractal-webbff #718 |

## 2.10.0

### Requirements — deploy these agents before upgrading to this release

The control plane prunes every parameter key that the offer's agent does not declare,
before any agent sees it. On an older agent the keys below are therefore dropped
silently: the Live System deploys, and the feature is simply not there. Upgrade the
agents first, then this SDK.

| Feature | Needs |
|---|---|
| `allowBulkDelete` on DNS zones | fractal-cloud-agents **v8.22.0** |
| `AwsCloudFront` `errorDocument`, and the bucket link that takes `access` only (`read` / `read-write`) | fractal-cloud-agents **v8.22.0** |
| `requireSecureTransport` on `AwsRdsPostgresDbms` / `AwsRdsMySqlDbms` | fractal-cloud-agents **v8.22.1** |
| `EmailSender` / `AwsSesIdentity` | fractal-cloud-agents **v8.23.0** |
| `CertManager` | aria-agent-caas-k8s **v1.3.0** |
| `SqsExporter` | aria-agent-caas-k8s **v1.3.0** |
| `TraefikGateway` TLS (`tlsClusterIssuer`, `tlsSecretName`, `tlsHosts`, `plainHttp`), `forwardAuthExemptComponentIds`, `loadBalancerSourceRanges`, `values` | aria-agent-caas-k8s **v1.3.0** |
| `KubePrometheusStack` keys and its Grafana route | aria-agent-caas-k8s **v1.3.0** |
| `K8sWorkload` `ssmParameters`, `sesIdentityArns`; `replicas: 0` (older agents run 1) | aria-agent-caas-k8s **v1.4.0** |
| `GrafanaLoki`, `GrafanaTempo`, `GrafanaAlloy` keys | aria-agent-caas-k8s **v1.3.0** |

**Security-relevant on caas-k8s v1.2.3:** `forwardAuthExemptComponentIds` is pruned
there, and so are the TLS keys. v1.2.3 also has no handler for `TraefikGateway`,
`KubePrometheusStack` or the Grafana offers (they were added after it), so nothing
reconciles such a gateway and none of what it declares, TLS or which workloads skip
ForwardAuth, is in force. Do not rely on any of the caas-k8s keys above until v1.3.0
is the agent running in the environment.

### Refused now, accepted by 2.9.x

Every check this release adds that rejects a Live System 2.9.x built, in one place.
"Agent refusal" says whether an agent already refused the same input, so whether a
Live System that relied on it ever deployed in working order.

| Now refused while building the Live System | Agent refusal |
|---|---|
| `scrapeInterval` / `samplingRate` on any Monitoring or Tracing offer (BREAKING, below) | none: no agent reads them; the platform pruned them |
| `TraefikGateway({forwardAuthExcludedPrefixes})` (BREAKING, below) | none: no released agent reads it |
| `GrafanaLoki` / `GrafanaTempo` without exactly one `read-write` `AwsS3` link; `GrafanaAlloy` without a `GrafanaLoki` dependency or `lokiPushUrl` | yes: caas-k8s v1.3.0 fails the component |
| A `namespace` that is not a Kubernetes name (RFC 1123 label) on `TraefikGateway`, `KubePrometheusStack`, `GrafanaLoki`, `GrafanaTempo` or `GrafanaAlloy` | none in the agent: the Kubernetes API fails the install |
| `withRetentionDays` below 1 or not a whole number on `KubePrometheusStack`, `GrafanaLoki` or `GrafanaTempo` | yes: caas-k8s v1.3.0 refuses a retention that is not a positive integer |
| An empty list (`[]`) for any `TraefikGateway` list key, e.g. `forwardAuthRequestHeaders` | none: the agent reads it as unset and applies its default; refused because the default is not what `[]` says |
| A malformed percent-escape in `forwardAuthAddress` | yes: caas-k8s v1.3.0 parses it as the SDK now does |
| `KubePrometheusStack` linked to a `TraefikGateway` with a route the agent cannot read | yes: caas-k8s v1.3.0 refuses the route |
| `AwsCloudFront` VPC origin over `https` to a same-Live-System `TraefikGateway` without TLS | none: the agent deploys it, and CloudFront fails every request (no listener on 443) |
| `AwsCloudFront` bucket link carrying a key besides `access` (such as `accessMode`) | yes: agents v8.22.0 refuse the link |
| `AwsCloudFront` and its `AwsS3` bucket declaring different `region`s | yes: agents v8.22.0 refuse the bucket origin |
| `AwsCloudFront` `defaultRootObject` that is not an object key | yes: agents v8.22.0 refuse it |
| `replicas: 0` on a Kubernetes workload with autoscaling and no `minReplicas` | yes: caas-k8s v1.4.0 refuses it; older agents read 0 as 1 and deployed it |

### Added — `K8sWorkload` grants: `ssmParameters`, `sesIdentityArns`

**Requires aria-agent-caas-k8s v1.4.0 deployed.** EKS only: grants on the workload's
Pod Identity role.

- `ssmParameters: {service, access: 'read' | 'read-write', kmsKeyArn?}` (type
  `WorkloadSsmParameters`): Parameter Store under `/fractal/<service>`; `kmsKeyArn`
  is the customer-managed key of its SecureStrings (omit for `aws/ssm`).
- `sesIdentityArns: string[]`: send email as exactly these SES identities.
- Refused while building the Live System, as the agent refuses them: a `service`
  that is not one path segment, an `access` besides `read` / `read-write`, a
  `kmsKeyArn` that is not a key ARN (aliases included), an SES ARN that is not one
  identity (no wildcards).
- `replicas: 0` scales the workload to zero on v1.4.0 (older agents ran one). With
  autoscaling and no `minReplicas` it is refused: an HPA cannot scale to zero.

### Added — `EmailSender` and the `AwsSesIdentity` offer

- `EmailSender` component (`Messaging.EmailSender`) and its AWS offer `AwsSesIdentity`
  (`Messaging.PaaS.AwsSesIdentity`): `domain` required, `mailFromSubdomain` optional.
  **Requires the fractal-cloud-agents release with agents #829 deployed.**

### Added — `requireSecureTransport` on the Amazon RDS DBMS offers

**Requires fractal-cloud-agents v8.22.1 deployed.**

- `AwsRdsPostgresDbms` and `AwsRdsMySqlDbms` take `requireSecureTransport?: boolean`
  (key `requireSecureTransport`). No default, and it is sent only when set. Unset, a
  new database gets the agent's parameter group that requires TLS and an existing
  one is left as it is; `true` also attaches the group to an existing database on
  its engine's default group (applied at the next reboot); `false` never sets it
  up. A value that is not a boolean is refused while building the Live System.

### Added — the caas-k8s platform offers: cert-manager, the SQS exporter, Traefik TLS

All keys are the ones the caas-k8s agent declares in each offer's catalog `Config`;
defaults are the agent's and the SDK sends only what you set.

- **`CertManager`** (`Security.CaaS.CertManager`, vendor-neutral CaaS) on a new
  abstract component **`CertificateManager`** (`Security.CertificateManager`).
  Keys: `hostedZoneId`, `role` (the zone role ARN), `email` (all required),
  `acmeServer` (`production` | `staging` | an `https://` directory URL; default
  `production`), `clusterIssuerName` (default `letsencrypt`), `namespace` (default
  `cert-manager`). The chart (v1.21.2) is pinned by the agent and is not a key.
  A malformed zone id, role ARN, email, ACME server or Kubernetes name is refused
  while building the Live System.
- **`SqsExporter`** (`Observability.CaaS.SqsExporter`) on `Monitoring`. Keys:
  `namespace` (`monitoring`), `queueUrls` (string[], sent comma-separated),
  `monitorIntervalSeconds` (`30`), `image` (unset: the agent's own multi-arch
  release image, private on Docker Hub), `imagePullSecrets` (string[], sent
  comma-separated) and `nodeSelector` (unset: none; an empty selector is refused,
  as the agent would read it as unset). The SDK sends no default. Link it,
  without settings, to
  the `AwsSqsQueue` components it watches (references included); an exporter with
  neither a linked queue nor `queueUrls` is refused.
- **`TraefikGateway`**: Traefik-terminated TLS with `tlsClusterIssuer`,
  `tlsSecretName` (default `traefik-tls` with an issuer), `tlsHosts` (string[],
  default `[host]`) and `plainHttp` (default `true` without TLS, `false` with TLS);
  ForwardAuth exemption by workload with `forwardAuthExemptComponentIds` (string[],
  no default: name the auth workload, e.g. `<authLiveSystemId>/ocelot`;
  `<liveSystemId>/<componentId>` for another Live System); and the
  keys of the caas-k8s v1.3.0 gateway the SDK did not expose, `loadBalancerSourceRanges` (string[]
  of CIDRs) and `values`. Refused as the agent refuses them: `tlsHosts` or
  `plainHttp: false` without TLS, `tlsCertificateArn` together with Traefik TLS,
  TLS without `tlsHosts` or `host`, a malformed certificate host, a `host` the
  certificate does not cover, an exempt id starting or ending with `/`, a source
  range that is not a CIDR. A Traefik TLS gateway is accepted as a CloudFront VPC
  origin. With TLS, a route host of a workload link and, over `https`, an
  `AwsCloudFront` alias that the certificate (`tlsHosts`, else `host`; wildcards
  cover one label) does not cover are refused, as the agent refuses the route. A
  route link carrying a nested `routes` array is read from that array only, as the
  agent reads it.
- **`AwsCloudFront`**: a VPC origin over `https` (the agent default) to a
  `TraefikGateway` of the same Live System that does not terminate TLS is refused:
  its load balancer has no listener on 443. Give the gateway TLS or set
  `originProtocol: 'http'`. A referenced gateway is not checked.
- **Grafana stack keys**: `KubePrometheusStack` gains `storageClassName`,
  `prometheusStorageGi` (`50`), `lokiUrl`, `tempoUrl` (`none` = no datasource),
  `alertRules`, `alertmanagerConfig`, `values`; `GrafanaLoki` and `GrafanaTempo`
  gain `storageClassName` and `values`; `GrafanaAlloy` gains `lokiPushUrl` and
  `values`. Retention stays the component's `withRetentionDays` (agent defaults 15 /
  14 / 7).
- **Grafana route**: `KubePrometheusStack` may link to a `TraefikGateway` with the
  workload route settings (`gatewayRouteSettings({routes: [{prefix: '/grafana/'}]})`);
  a sub-path not ending with `/`, or a `rewritePath`, is refused. The link is read
  and refused as the agent reads it: no routes, a route without a prefix, a prefix or
  rewritePath not starting with `/`, a backtick, a host that is not a DNS name, a
  nested entry that is not an object or an unknown `routes.<n>.<field>` key. The same
  reading applies to route links checked against a TLS gateway's certificate. A blank
  `imagePullSecrets` entry on `SqsExporter` is refused rather than dropped.
- **Documented outputs** of caas-k8s #43: `storageClassName` on
  `KubePrometheusStack`, `GrafanaLoki` and `GrafanaTempo` (unset on EKS, the agent
  uses its `fractal-gp3` class when the EBS CSI driver of Auto Mode exists),
  `tlsCertificateExpiresAt` on `TraefikGateway`, `gatewayRoutes` on
  `KubePrometheusStack`.
- The config types are exported: `CertManagerConfig`, `SqsExporterConfig`,
  `TraefikGatewayConfig`, `KubePrometheusStackConfig`,
  `GrafanaObjectStorageBackendConfig`, `GrafanaAlloyConfig`.
- Documented output fields, including `workloadRoleName`, `workloadRoleArn` and
  `workloadRoleDrift` on every component with a Pod Identity role (`K8sWorkload`,
  `CertManager`, `GrafanaLoki`, `GrafanaTempo`, `SqsExporter`). The SDK has no typed
  output helpers; they are read from `liveSystems.state(...)` as before.

### Added — DNS zones: `allowBulkDelete` (cloud agents v8.22.0 and later)

`DnsZoneGuardrails.allowBulkDelete?: boolean` (environment `withDnsZones` entries
and `DnsZoneComponent.withAllowBulkDelete`), default `false`. The agents refuse a
pass that would delete at least 3 record sets and more than half of a zone;
`true` lets one such pass through. It applies once per declaration change (the
agent fingerprints the declaration when it applies a bulk delete, and an unchanged
declaration is guarded again with a request to remove the flag): remove it
afterwards. Omitted, nothing is sent. A non-boolean value is refused before
deploying. **Requires** cloud agents v8.22.0 or later, which are the only ones
that accept the key.

### Changed (BREAKING at build time) — Loki, Tempo and Alloy without what the agent needs

`GrafanaLoki` and `GrafanaTempo` now require exactly one link to an `AwsS3` bucket
with `{access: 'read-write'}`, and `GrafanaAlloy` a dependency on a `GrafanaLoki`
component unless `lokiPushUrl` is set. The agent already failed such components
after deploying; a Live System that relied on that is now refused while being
built.

This matches an existing agent refusal: caas-k8s v1.3.0, the first release that
reconciles these offers, fails exactly these components. No such component ever
deployed in working order, so only the moment of the failure moves.

### Changed (BREAKING, agent behavior) — ForwardAuth exempts workloads, not paths

With caas-k8s agents of this contract, a gateway with `forwardAuthAddress` no longer
exempts routes by path. The old default of the removed `forwardAuthExcludedPrefixes`,
`/ocelot/,/grafana/,/prometheus/,/alertmanager/`, served those paths without
authentication; now only the routes of the workloads in
`forwardAuthExemptComponentIds` (default `ocelot`, of the gateway's own Live System)
skip ForwardAuth. Grafana, Prometheus or Alertmanager routed through the gateway are
authenticated from then on, and an `ocelot` workload in another Live System must be
listed by its qualified id `<liveSystemId>/<componentId>`. An empty list is refused
for every `TraefikGateway` list key: it would travel blank, and the agent reads blank
as unset and applies its default (so `[]` would still exempt `ocelot`).

**Why a minor.** The change is in the agent, and no released agent had the old
behavior: caas-k8s v1.2.3 does not reconcile `TraefikGateway`, and v1.3.0 is the first
release that does, with workload exemptions. Nothing deployed through a released agent
changes. Staying on 2.9.x would not keep path exemptions either: what decides is the
agent, not the SDK.

### Changed (BREAKING) — `scrapeInterval` and `samplingRate` are refused

`Monitoring.withScrapeInterval` and `Tracing.withSamplingRate` are deprecated. No
agent reads `scrapeInterval` or `samplingRate` and no offer declares them, so the
platform pruned them before any agent saw them. Every Monitoring offer
(`Prometheus`, `KubePrometheusStack`, `SqsExporter`) and Tracing offer (`Jaeger`,
`GrafanaTempo`) now refuses a Live System whose component carries either key,
whether set as a guardrail or through an operation. Remove the call.

**Why a minor.** Nothing that deploys changes: the keys never reached an agent, so a
Live System carrying them behaved exactly as one without them. The methods still
compile (deprecated), and the only code affected is code that asked for something the
platform has never done. A major would suggest that 2.x kept those settings working;
it never did.

### Changed — URL checks read URLs as the agent does

A URL with a malformed percent-escape (`%` not followed by two hex digits) is
refused for `acmeServer`, `forwardAuthAddress`, `lokiPushUrl`, `lokiUrl`, `tempoUrl`
and `queueUrls`. A queue URL may now carry a `#fragment`, which the agent accepts.

### Removed (BREAKING) — `TraefikGateway({forwardAuthExcludedPrefixes})`

The caas-k8s agent removed the key and its output. Its type is now `never`, and a
value that still reaches the gateway (plain JavaScript, a cast) is refused while
building the Live System. Exempt workloads with `forwardAuthExemptComponentIds`.

**Why a minor.** No released agent ever read the key (caas-k8s v1.2.3 has no
`TraefikGateway`, and v1.3.0 removed it), so removing it changes no deployment. A
caller who sets it gets a compile error instead of a key the platform would drop; the
refusal exists so that this happens before deploying, not after.

### Changed — **`AwsCloudFront` static site: `errorDocument`, `read-write`, stricter link**

The bucket origin shipped in 2.9.7 (see there). This release adds `errorDocument`,
accepts a `read-write` link, serves directory indexes, and refuses what the agents
v8.22.0 refuse; the entry below describes the offer as it now is.

LINK the distribution to an `AwsS3` bucket with the object-storage link
`{access: 'read'} satisfies ObjectStorageLink` (at most one; the bucket may be a
reference). The agent serves the bucket through an origin access control and grants
this distribution alone in the bucket policy. Three optional keys, sent only when set,
apply to a bucket origin only:
- `defaultRootObject`: the object for `/` and for every `<path>/`; the agent applies
  `index.html` when unset.
- `spaFallback`: answer missing keys with the root object and 200.
- `errorDocument`: the object served with 404 for a missing key (e.g. `404.html`).
  It excludes `spaFallback`.

Directory indexes (`<path>/` → `<path>/<defaultRootObject>`) and compression need no
key: a bucket origin always has them.

Validation, mirroring the agent:
- `aliases` with a bucket link and no `originDomain` is accepted.
- A bucket link combined with `originDomain`, a linked gateway or `redirectTo` is
  refused, as are two bucket links.
- The link takes `access` only. `read` and `read-write` are accepted (the distribution
  is granted read only). `write`, a missing `access`, and any other key such as
  `accessMode` are refused.
- A bucket and a distribution that both declare `region`, differently, are refused
  (the agent also refuses a mismatch with the environment's default region).
- `defaultRootObject` and `errorDocument` must be object keys: letters, digits and
  `._/-`, no leading `/` or `.`, no `..`, at most 255 characters.
- The site keys are refused without a bucket origin: on a redirect, on a distribution
  without aliases or a linked origin, or on a gateway or `originDomain` origin.
  `spaFallback: false` sets nothing and is accepted anywhere.

**Requires** cloud agents v8.22.0 or later (see Requirements above).

## 2.9.7

### Also shipped in 2.9.7 — listed as "Unreleased" in its packaged CHANGELOG

2.9.7 was published from a commit that already held the three entries below, under
"Unreleased" in the CHANGELOG of that commit and of the npm package. They are part of
2.9.7, and are recorded here as of that release. 2.9.7 was published on 2026-10-04,
before cloud agents v8.22.0 (2026-10-05), which these features need.

#### Added — **Amazon RDS for MySQL: `AwsRdsMySqlDbms`, `AwsRdsMySqlDatabase`**

`Storage.PaaS.AwsRdsMySql` and `Storage.PaaS.AwsRdsMySqlDatabase`, the MySQL twins of
the PostgreSQL offers. They take exactly the same keys (`AwsRdsDbmsConfig`), have the
same two modes, and the database link is the same RelationalDatabase link (`access`), so
a linked workload gets the same `DB_*` environment. The agent's defaults follow the
engine: version 8.4, port 3306. The SDK sends no default. `administratorLogin` is
refused above 16 characters on MySQL and 63 on PostgreSQL (each engine's limit, which
the agent already enforced). `AwsRdsMySqlDatabase` takes
`databaseName` only: MySQL has no schema below a database.

#### Added — **`cloudwatchLogExports` on both RDS DBMS offers (opt-in)**

`AwsRdsPostgresDbms` and `AwsRdsMySqlDbms` take an optional `cloudwatchLogExports:
string[]`. Unset, nothing is sent and the database's exports are left as they are
(none on a new one). `[]` is sent, and turns exports off. The SDK refuses a value that
is not a list of non-blank strings, or that names a type twice (compared trimmed, in
lower case, as the agent does); the agent refuses a type the engine and mode do not
offer.

#### Added — **`AwsCloudFront`: a static site from an S3 bucket**

LINK the distribution to an `AwsS3` bucket with the object-storage link
`{access: 'read'} satisfies ObjectStorageLink` (at most one; the bucket may be a
reference). The agent serves the bucket through an origin access control and grants
this distribution alone in the bucket policy. Two optional keys, sent only when set,
apply to a bucket origin only:
- `defaultRootObject`: the object for `/`; the agent applies `index.html` when unset.
- `spaFallback`: answer missing paths with the root object and 200.

Validation:
- `aliases` with a bucket link and no `originDomain` is accepted.
- A bucket link combined with `originDomain`, a linked gateway or `redirectTo` is
  refused.
- A link granting anything but `read` is refused, as are two bucket links.
- The site keys are refused without a bucket origin.

**Requires** cloud agents v8.22.0 or later. An older agent does not know the MySQL
offers, `cloudwatchLogExports` on PostgreSQL, the bucket origin or the site keys. Its
control plane prunes undeclared keys, so on such an agent the bucket link alone would
not serve the site. Release this SDK (a minor) only after those agents are deployed.

### Fixed — **2.9.6 regression: DNS zones failed on the cloud agents in service**

2.9.7 removes the `'strict'` value 2.9.6 introduced, from the type and from the
wire. 2.9.6 sent `recordManagement: 'strict'`; the deployed cloud agents (up to
8.21) accept only `'authoritative'` and mark a zone carrying any other value Fatal,
so DNS zones deployed with 2.9.6 failed (their record sets were not changed).

`DnsRecordManagement` is now `'authoritative' | 'lax'`:

- `'authoritative'` (the default, also when omitted): every record set the zone does
  not declare is deleted, apex NS and SOA aside.
- `'lax'`: record sets Fractal Cloud did not define are left alone (an ACME DNS-01
  `_acme-challenge` TXT survives); a record set removed from the declaration is
  deleted only if it is in the last-applied set (`managedRecords`). Requires cloud
  agents newer than 8.21; older ones fail a `lax` zone without changing it.

The value is sent exactly as chosen on every path (`withDnsZones` on management and
operational environments, `DnsZoneComponent.withRecordManagement`, an Interface
operation or a raw guardrail reaching `AwsRoute53HostedZone`). When it is omitted,
nothing is sent, as before 2.9.6. A wire-format test pins these values.

**Code that used `'strict'` must switch to `'authoritative'`**: `'strict'` is now a
type error, and is refused at runtime (as are `'additive'` and any other value) with
a message naming `'authoritative'` and `'lax'`.

A zone stored as `'strict'` by 2.9.6 keeps failing until it is redeclared with
2.9.7; `environments.plan` shows that redeclaration as a `parameters.dnsZones`
update.

**Before upgrading the cloud agents, check zones that omit `recordManagement`.**
Agents up to 8.21 hold an unset zone that holds record sets nobody declared and
Fractal Cloud did not write (an adopted zone, records made by hand, ACME
`_acme-challenge` TXT records from cert-manager or certbot): nothing in it changes.
The next agents release reads an unset `recordManagement` as `'authoritative'` and
deletes those record sets on the zone's next pass. The safe sequence:

1. With 2.9.7, declare `recordManagement: 'lax'` (or list those records in
   `records`) on every such zone, and deploy it.
2. Then upgrade the cloud agents.

Between steps 1 and 2, agents up to 8.21 fail those `lax` zones without changing
them, until they are upgraded. This replaces the upgrade sequence given for 2.9.6.

Also in this release:

- `DnsZoneOutputs.managedRecords` (`"<fqdn with trailing dot> <TYPE>"`) is typed.
- The README describes `lax` precisely: a record set removed from the declaration
  is deleted only if it is in the last-applied set (`managedRecords`) from the
  previous pass.

## 2.9.6

> Superseded by 2.9.7: `'strict'` is removed, and the upgrade advice below is replaced by the 2.9.7 entry.

### Added — **DNS zones: `recordManagement: 'strict' | 'lax'`**

`DnsZoneGuardrails.recordManagement` (environment `withDnsZones` entries and
`DnsZoneComponent.withRecordManagement`) is now `'strict' | 'lax'`, exported as
`DnsRecordManagement`:

- `'strict'` (the default, also when omitted): every record set the zone does not
  declare is deleted, apex NS and SOA aside.
- `'lax'`: record sets Fractal Cloud did not define are left alone, so an ACME
  DNS-01 `_acme-challenge` TXT written by cert-manager or certbot survives. The
  declared record sets are still kept and put back when changed outside Fractal
  Cloud; one removed from the declaration is deleted only if Fractal Cloud applied
  it before.
- Nothing is written into DNS data to track ownership: the agent keeps what it
  applied in control-plane state (the zone's existing `managedRecords` output).
- `'authoritative'` still compiles, `@deprecated`, and is sent as `'strict'`. A
  zone stored as `authoritative` therefore shows as a `parameters.dnsZones` change
  in `environments.plan` once it is redeclared through this version.
- Omitted, nothing is sent and the agent applies `strict`.
- `'additive'` stays a type error and is refused at runtime; that message, and the
  one for any other value, now names `'strict'` and `'lax'`.

**Requires** cloud agents that know `strict` and `lax`: an older agent refuses them
as unknown values and fails the zone without changing it. Code that declares
`'authoritative'` behaves as before. **Omitting the key now means `'strict'`** on those
agents: a zone holding record sets that nobody declared and Fractal Cloud did not write
(an adopted zone, one edited by hand), which the agents held untouched until now, has
them deleted on its next pass. Declare `'lax'` to keep them.

### Removed (BREAKING for TypeScript callers) — `AwsSqsQueue({dlqAlarm})`

The AWS agent creates no CloudWatch alarm or log group for a queue any more; dead-letter
depth is alerted on by the self-hosted Prometheus / Grafana. The option is gone from the
type. A `dlqAlarm: false` that still reaches the queue (plain JavaScript, a cast) is dropped,
as it asks for what the agent does; any other value is refused while building the Live
System instead of being sent and silently ignored.

### Added — `withEnvironmentSecretsBackend('ssm-parameter-store' | 'secrets-manager')`

On both environment tiers: declares the `environmentSecretsBackend` parameter that picks
where the AWS agent stores environment secrets. `ssm-parameter-store` (the agent default)
writes `SecureString` parameters under
`/fractal/environment-secrets/<environmentShortName>/` with a per-environment KMS key
(values up to 4 KB); `secrets-manager` keeps the legacy `secret-<uuid>` secrets. Any other
value, including one set through `withParameter` or under a differently cased key the agent
would not read, is refused before deploying, since the agent would fail the Live System on
it. The setting is per environment (not inherited from the management environment), and
switching does not migrate or delete secrets already in the other store.

On an environment with an AWS agent or account whose backend is SSM (declared or by
default), a `withSecret` value over 4096 UTF-8 bytes is now refused at resolve time, naming
the secret: the agent would refuse it at patrol time. Secrets Manager allowed 64 KB, so a
large secret (a PEM, a kubeconfig) that deployed before needs
`withEnvironmentSecretsBackend('secrets-manager')`.

### Changed — documentation of the AWS offers, to match the agent

- `Eks`: the neutral `withKubernetesVersion` is honored: unset is never upgraded, a
  newer version is applied one minor per round, and a downgrade is refused.
- `Eks({controlPlaneLogTypes})` is opt-in: absent, a new cluster gets no control-plane
  logging and an existing cluster's is left as it is; `[]` turns it off. The SDK never
  sends a default.
- `AwsCloudFront({originProtocol})` defaults to `https` for a VPC origin (the NLB passes
  TCP 443 through to the gateway, which terminates TLS) and for `originDomain`; `http` is
  an explicit opt-in. `originDomainName` cannot sit on an NLB used as a VPC origin.
- `AwsRdsPostgresDbms`: `readerCount` / `multiAz` default from the environment's
  `networkTier`; only declared keys are reconciled on an existing database; with no
  `Subnet` dependency the agent places the database in the spoke's private subnets.
- `AwsRdsPostgresDatabase({databaseName})`: on a referenced (shared) DBMS the default
  name is scoped by the Live System; set it when a fixed name is needed.

## 2.9.5

### Added — cross-Live-System references: `referenceTo(offer, {liveSystemId, componentId})`

A slot can now stand in for a component another Live System owns (a shared cluster,
DBMS or gateway, another service's topic). Select it with `referenceTo` instead of an
offer; `liveSystemIdOf(boundedContext, liveSystemName)` builds the id the control plane
gives a Live System (`<ownerType>/<ownerId>/<boundedContext>/<liveSystemName>`).

- The slot is emitted under its local id with the offer's type, provider and delivery
  model, a `reference` (`ComponentReference`), and no parameters, dependencies or
  links: the control plane mirrors the target's, read-only, and no agent reconciles it.
- Everything that depends on or links to the slot names the local id; the deploy body
  carries `reference` unchanged, and only on referencing components.
- Refused while building the Live System: an offer that does not satisfy the slot (also
  a type error), a malformed id, and a referenced slot with outbound links or
  application-added children (nothing would ever act on them).
- Requires a control plane and agents that accept references (Phase 5); until the control
  plane enables them, a deploy declaring one is refused with `ComponentReferencesNotEnabled`.
  The control plane also refuses a reference to the referencing Live System itself, to
  another organization, or whose type or provider differs from the target's, and an update
  that turns a component this Live System owns into a reference under the same id (remove
  it first, then add the reference).

### Added — AWS messaging: `AwsSnsTopic`, `AwsSqsQueue`, `MessagingEntity.withTopic`, `MessagingEntityLink`

- `AwsSnsTopic({topicName?, kmsMasterKeyId?, maximumMessageSize?})`; `maximumMessageSize`
  up to 1 MiB (1048576) when every subscriber is SQS, Firehose or Lambda.
- `AwsSqsQueue({queueName?, visibilityTimeoutSeconds?, messageRetentionSeconds?,
  maxReceiveCount?, dlqRetentionSeconds?, rawMessageDelivery?, filterEventNames?,
  filterPolicy?, dlqAlarm?})`: a queue with a dead-letter queue, subscribed to the one
  `AwsSnsTopic` it depends on (`withTopic(topic)`, which may be a reference).
  `filterEventNames` travels comma-separated, `filterPolicy` as JSON text. The neutral
  `withMessageRetentionHours` / `withMaxDeliveryAttempts` map onto the queue (and are
  range-checked there); `withDeadLetterEnabled(false)` is refused, as every queue has a
  dead-letter queue.
- `MessagingEntityLink` types the Workload → topic / queue link (`access`).

### Added — `TraefikGateway` and the Workload → gateway route link

- `TraefikGateway` (`APIManagement.CaaS.TraefikGateway`, owned by the caas-k8s agent):
  `namespace`, `replicas`, `chartVersion`, `host`, `internalLoadBalancer`,
  `tlsCertificateArn`, `entryPointIdleTimeoutSeconds`, and a ForwardAuth middleware
  (`forwardAuthAddress`, `forwardAuthRequestHeaders`, `forwardAuthResponseHeaders`,
  `forwardAuthForwardBody`, `forwardAuthMaxBodySize`, `forwardAuthExcludedPrefixes`; lists
  travel comma-separated). `Traefik` keeps the Java agents' shape. A gateway behind a
  CloudFront VPC origin must stay TCP-only: `tlsCertificateArn` there is refused.
- `gatewayRouteSettings({routes: [{prefix, rewritePath?, host?}], responseTimeoutMs?,
  idleConnTimeoutMs?, retryAttempts?, servicePort?})` builds the flat, indexed settings of
  an outbound Workload → gateway link (`bp.link(service, gateway, gatewayRouteSettings(…))`).
  Route declarations from one workload to one gateway merge into ONE link (the control
  plane keeps one link per source and target), their routes numbered on. Timeouts,
  retries and the port belong to the first declaration: a later one that contradicts
  them, adds one the earlier routes did not set, or repeats a prefix for the same host
  is refused.

### Added — shared-platform knobs

- `Eks({nodePools, controlPlaneLogTypes})`: EKS Auto Mode node pools
  (`EksAutoModeNodePool`: architectures, instance families, capacity types, sizes) and
  control-plane log types.
- `AwsCloudFront`: a site mode in front of the platform gateway: `aliases` with a custom
  origin (`originDomain`) or a VPC origin to a linked `TraefikGateway` / `Traefik`;
  `originProtocol`, `originReadTimeoutSeconds`, `originKeepaliveTimeoutSeconds`,
  `wafEnabled`, `wafRateLimitPer5Min`, `originDomainName`.
- `AwsRdsPostgresDbms({storageType})`; `AwsS3({lifecycleExpirationDays})`.
- Observability offers for the caas-k8s agent: `KubePrometheusStack`, `GrafanaLoki`,
  `GrafanaAlloy`, `GrafanaTempo`.

### Added — Workload rollout, drain, scaling, probes and secret env

`withSecretEnv`, `withResources`, `withAutoscaling`, `withPodDisruptionBudget`,
`withRollout`, `withTerminationGracePeriodSeconds`, `withPreStopSleepSeconds`,
`withReadinessProbe` / `withLivenessProbe` / `withStartupProbe`, `withTopologySpread`,
`withNodeSelector`. `secretEnv` takes environment-secret references only; a raw value is
refused without echoing it.

### Changed — Kubernetes workloads receive every Workload setter

On `K8sWorkload` (and a Workload added under a ContainerPlatform), `port`,
`cpuRequest` / `memoryRequest`, `maxReplicas` and `healthCheck` used to be pruned before
the agent saw them, so the agent's defaults applied. They now arrive as
`containerPort`, `resourceRequests`, `autoscaling.maxReplicas` and
`readinessProbe` + `livenessProbe`. A deployed workload that set them changes on its next
deploy: its port, its requests, an autoscaler, and its probes now follow the blueprint.

An environment-secret reference in `env` used to reach the container as the reference's
JSON; it now moves to `secretEnv`, which the agent resolves (a name in both is refused).

Building a Live System with a Kubernetes workload now refuses what the agent could only
reject or apply wrongly, so a blueprint that built before can fail here with the reason:
a probe (including the older `healthCheck`) whose path does not start with `/`, a probe
port outside 1-65535 or a negative timing, `autoscaling` without a `maxReplicas` of at
least 1 or with `minReplicas` above it, a negative grace period or preStop sleep, a
preStop sleep not shorter than the grace period, a rollout pace that is neither a count
nor a percentage up to 100%, `maxSurge` and `maxUnavailable` both zero, and a raw value in
`secretEnv`.

## 2.9.4

### Added — `AwsCloudFront({redirectTo, aliases})`: a whole-site redirect under your own host names

- `redirectTo`: an `https://` URL. Every request the distribution receives, over
  HTTP or HTTPS, is answered with `301 Moved Permanently` to that URL followed by the
  request's own path and query string, by a CloudFront Function at the edge (no
  origin, no bucket).
- `aliases`: the host names the distribution answers for, only together with
  `redirectTo`. The agent requests a DNS-validated ACM certificate for them in
  us-east-1 and attaches them once it is issued.

The agent writes no DNS record for either: a DNS zone belongs to whoever declares it.
It publishes, as output fields of the component (`cloud.liveSystems.outputs`), the
distribution's `dnsName` and `hostedZoneId` (for an alias record) and the certificate's
`certificateValidationRecords`; the component stays `Instantiating` until the owner of
each name's zone declares those records and the certificate is issued.

`certificateValidationRecords` is a JSON array of `{name, type, value}`, as text:
parse it with `JSON.parse`.

Both are checked when the Live System is built, by the agent's own rules: a target
that is not `https://` + a DNS host name + an optional URL path (no query, fragment,
port, credentials, or character a URL path may not hold), an alias that is not a host
name, an alias equal to the target's host (a redirect loop), or aliases without
`redirectTo` are refused with the reason. A blank `redirectTo` is no redirect.
Requires cloud agents with the CloudFront redirect (the release after 8.20.2).

### Changed — a structured output field arrives as its JSON

`cloud.liveSystems.outputs` coerced every output field with `String(value)`: an
object, or an array of objects, arrived as `[object Object]`, and an array of plain
values comma-joined (`a,b`). Both now arrive as their JSON (`[{"name":"a"}]`,
`["a","b"]`), which `JSON.parse` reads back; a caller that split such an array on
commas parses it instead. Strings, numbers and booleans read as before. Output fields
are strings by contract, and the cloud agents publish structured values as JSON text
already, which passes through unchanged.

## 2.9.3

### Changed — **DNS zones are owned as a whole: `recordManagement: 'additive'` is gone**

Fractal Cloud no longer keeps per-record ownership of a DNS zone: nothing is written
into a zone's DNS data to say which record sets it manages (cloud agents 8.20 wrote a
`_fractal-…` TXT record per record set; the next agent release deletes them). A zone
belongs to the environment or Live System that declares it and holds its declared
`records`.

- `DnsZoneGuardrails.recordManagement` (environment `withDnsZones` entries and
  `DnsZoneComponent.withRecordManagement`) now accepts only `'authoritative'`:
  every record set the zone does not declare is deleted, apex NS and SOA aside.
- Omitted, the zone is reconciled the same way as long as it holds nothing Fractal
  Cloud did not write, which is always true of a zone Fractal Cloud created. A zone
  holding a record set nobody declared and Fractal Cloud did not write (an adopted
  zone, one edited by hand) is held: its agent changes none of its record sets and
  reports the record sets in the way, until they are declared or `'authoritative'`
  is set. Before, omitting it meant `'additive'`.
- `'additive'` is a type error, and is refused at runtime (a JavaScript caller, or a
  cast) with the reason, per-record ownership isn't supported yet; zones are managed
  authoritatively: by `withRecordManagement`, when an environment is resolved
  (`resolveEnvironment`, deploy), and when a Live System selecting
  `AwsRoute53HostedZone` is built.

**Why a minor version although a type lost a value.** The value stopped working on
the platform, not in this package: fractal-environments refuses an environment that
declares it (once the zone's entry is added or edited) and the cloud agents hold the
zone, whatever SDK version sent it. Keeping it in the type would only move that
failure from compile time to a deploy; a major version would suggest that staying on
2.x keeps additive zones working, which it does not. Code that never mentions
`'additive'` compiles and behaves as before.

**To migrate** a zone declaring `recordManagement: 'additive'`: declare every record
set it should keep in `records` and set `'authoritative'`, or remove the key and let
the agent report what is in the way. A stored additive zone left unchanged does not
make an environment update fail; editing its entry does until the value is changed.

## 2.9.2

### Added — **API calls are retried through a brief control-plane outage**

A control-plane rollout answered `503` for minutes and failed every call in that
window, `environments.deploy` included. The client now repeats calls when repeating
is safe, with exponential backoff and jitter (1 s doubling to 15 s), honoring
`Retry-After`; no retry starts more than 2 minutes after the first attempt. Inside a
wait-mode deploy or agent update that is not `quiet`, each retry logs one
`WARN  Control plane unavailable, retrying  method=… path=… cause=… attempt=… retryInMs=… elapsed=…`
line; other calls retry silently unless the client sets `retry: {quiet: false}`.

- **`GET` and `PUT`** are repeated on `502`, `503`, `504` and a dropped or refused
  connection. A `PUT` is a whole-state overlay, so a repeat writes the same state.
- **`POST` and `DELETE`** (initialize, update, create, destroy) are repeated only when
  the failure proves nothing was started: the control plane's drain refusal (`503`,
  `reasonCode: ServiceDraining`, sent by fractal-environments while it shuts down,
  before it does anything), the ingress's own plain-text `503` for a request that
  never reached a pod (the whole body is `no healthy upstream` or `upstream connect
  error ... reset reason: connection failure` / `overflow`), or a refused
  connection. Never on `502`, `504`, a reset connection or a timeout: `POST
  .../initialize` is not idempotent, and a second accepted initialize starts a
  second run.
- `4xx`, `500` and an unknown host are never repeated.

Configure with `createFractalCloudClient({..., retry: {maxElapsedMs, initialDelayMs,
maxDelayMs, quiet}})` (a missing, non-finite or non-positive value takes the default;
no delay is shorter than 25 ms), or turn it off with `retry: false`. Every `send()` call
site now passes a request factory, which a source-level test enforces. No control-plane version
is required; the `ServiceDraining` refusal comes with the fractal-environments release
that drains on shutdown, and against an older one the other rules still apply.

## 2.9.1

**Deploy fractal-environments v3.32.0 or later first.** AWS long-lived keys and AWS
web identity exchanged by the control plane (now the `credentialsFromCi` default)
need it. An older control plane may refuse them (the SDK's error then names the
version) or **ignore them and use AWS credentials it already holds** for the
environment, which no error reveals. Against an older one, use session credentials
or `exchange: 'sdk'`.

### Changed — **AWS long-lived keys are sent as they are**

`{accessKeyId, secretAccessKey}` without a `sessionToken` is no longer refused, and
`credentialsFromCi` no longer exchanges long-lived keys with `sts:GetSessionToken`:
such a session cannot call IAM without MFA, and initializing creates IAM roles. The
two keys are sent as `X-AWS-Access-Key-ID` / `X-AWS-Secret-Access-Key`, and the
control plane holds them for the run only. A set missing a key, or with an empty
`sessionToken`, is still refused. `AwsStaticCiCredentials.sessionDurationSeconds`
is deprecated and ignored.

### Changed — **AWS web identity is exchanged by the control plane by default**

`credentialsFromCi`'s AWS OIDC entries default to `exchange: 'control-plane'`: the
token is sent as `X-AWS-Role-Arn` / `X-AWS-Web-Identity-Token` on initialize and
update, and the control plane calls `sts:AssumeRoleWithWebIdentity` itself (audience
`sts.amazonaws.com`, role in the target account). `exchange: 'sdk'` keeps the
exchange in the job. The `WARN` for web-identity credentials is gone.

## 2.9.0

### Added — **`environments.updateAgents()`: update cloud agents without re-initializing them**

An agent initialized before a permission was added to its role kept running without that
permission. A deploy sends nothing for an agent whose initialization is `Completed`, and
`reinitializeAgents` re-runs the whole initialization. `cloud.environments.updateAgents(tree,
{only, agentUpdate, providerCredentials})` calls the control plane's
`POST .../initializer/{aws|azure|gcp}/update` for each selected agent of the tree, management
environment first. That re-runs the agent's role/permission steps and redeploys it on the latest
published version. `only` selects agents by `{environment, tier, provider, accountId, region}`
(the new `CloudAgentTarget`). `agentUpdate: 'wait'` polls each update through
`.../status` and ignores the run as it was before the update. It logs in the wait-mode format and
throws with the failing step's message. OCI and Hetzner agents, a selection matching nothing, a
partial static AWS set and mixed static/federated static credentials are refused before any
request is sent. `providerCredentials` is optional, per provider too, and is sent as the
`initialize` headers, AWS web identity included. **Until the control plane's update endpoint reads them**, it
updates with the credentials it already holds, so an environment initialized with short-lived
inline credentials (a CI job's assumed role or OIDC token) fails its update at the first step that
needs them, until the endpoint accepts credentials. Writes no environment, and changes nothing about
`deploy`.

`updateAgents` takes the same `reporter` as `deploy` and resolves to `{started, skipped}`: an
agent whose resolver throws `ProviderCredentialsNotConfigured` (as `credentialsFromCi` does for
every cloud but the job's own) is skipped with a notice, so one job per cloud updates its own
cloud's agents.

### Added — **the CI kit: deploy environments from CI without writing the plumbing**

- Ports `CiIdentity` (`idToken(audience)`, optional `fixedAudience`) and
  `CiReporter` (`notice`, `warning`, `error`, `mask`, `appendSummary`), composed
  as a `Ci` with `variable(name)`.
- Adapters: `githubActionsIdentity` / `githubActionsReporter`
  (`ACTIONS_ID_TOKEN_REQUEST_URL` / `_TOKEN`, `::notice::`, `::add-mask::`,
  `GITHUB_STEP_SUMMARY`), `azureDevOpsIdentity` / `azureDevOpsReporter`
  (`POST $(System.OidcRequestUri)?api-version=7.1&serviceConnectionId=` with
  `System.AccessToken`, `##vso[task.logissue]`, `##vso[task.setsecret]`,
  `##vso[task.uploadsummary]`), and the local `consoleReporter` / `noCiIdentity`.
  `detectCi()` picks them from the environment. Messages are escaped so they
  cannot end or forge a CI command.
- `credentialsFromCi(ci, {cloud, aws, gcp, azure, environments?})` returns a
  `providerCredentials` resolver for **one job holding one cloud's
  credentials**. OIDC is the default per cloud (AWS `{roleArn}` exchanged with
  `sts:AssumeRoleWithWebIdentity`, or handed to the control plane with
  `exchange: 'control-plane'`; GCP workload identity federation; Azure
  federated credential), with the audience each cloud expects (or the CI's
  fixed one). CI secrets are the alternative, read with `ciSecret('NAME')`:
  AWS keys (long-lived ones become a session through a signed
  `sts:GetSessionToken` first), an Azure client secret, a GCP key JSON. Tokens
  are minted per request, everything secret is masked through the reporter,
  and an account, project, subscription or environment the configuration does
  not name is refused.
- README: "Deploy from CI", with GitHub Actions and Azure DevOps per-cloud job
  layouts.

### Added — **`environments.plan(trees)`**

A read-only preview of what `deploy` would create (`+`), update (`~`, with the
changed fields), leave unchanged (`=`) or refuse (`!`: an operational
`networkTier` the stored management tier would override). The order of an
environment's agents is not a change. `formatEnvironmentPlan` and
`environmentPlanMarkdown` render it as lines and as a step-summary section.

### Changed — **a deploy skips the agents it cannot initialize, and says so**

**What you may need to change.** A fire-and-forget deploy of a new tree used to
fail before its operational agents; it now succeeds, skipping them with a notice
(a `WARN` deploy-log line, or the `reporter`'s notice; nothing under `quiet`
without a reporter). A caller that relied on that failure reads
`result.skipped`, or passes `pendingManagement: 'fail'`.

- A `providerCredentials` resolver that throws the new
  `ProviderCredentialsNotConfigured` skips that agent with a notice and the
  deploy continues with the other agents, so one job per cloud can each deploy
  the whole tree. An operational agent of a cloud whose management agent was
  skipped this way is skipped the same way, whatever `pendingManagement` says.
  A skip notice is redacted like an error. Any other resolver error still fails the deploy, and so does a
  resolver returning nothing.
- Under `fire-and-forget`, an operational agent whose management agent has not
  completed on that cloud is now **skipped with a notice** instead of throwing
  (the operational environment itself is still written). `pendingManagement:
  'fail'` restores the throw.
- Notices go to the new `reporter` option (a `CiReporter`), or to the deploy log.
- `environments.deploy` resolves to `{started, completed, inProgress, skipped}`
  instead of `void`.
- An environment whose stored agents differ from the declared ones only in order
  is no longer rewritten; the stored order is kept, so it never flips between
  runs.

### Added — **environment DNS zones are hosted by the environment's agents; `DnsZone.agents` optionally narrows them**

`withDnsZones([{name}])` needs no selection: every agent of the environment that hosts DNS zones
hosts its own copy of the zone, with the same records, in the account / project / subscription of
the environment that declares it (an operational environment's zone no longer lives in the
management account). Which agents host DNS zones is what each agent declares to the control plane
(fractal-environments 3.32), so a new kind of agent is used without an SDK change.

To narrow a zone, `agents` lists some of the environment's agents: the declared agent (or cloud
account) itself, or its id — `agentIdOf(agent)`, i.e. `aws`, `gcp`, `azure`, or `{type}:{shortName}`
for an agent bound by name such as `aria:caas-k8s`. Resolving the tree refuses an empty `agents`,
an entry that is not an agent id, an agent object the environment does not declare, and
`dnssec: 'required'` on several selected agents (multi-signer DNSSEC is not supported; `'optional'`
on several hosts is served unsigned). `dnsZoneType` is deprecated. New `withCloudAgent(agent)` /
`withCloudAccount(account)` add a declared agent or account value, so a zone can reference it.

`environments.dnsZones()` results carry the reporting `agent` and are one per agent (two agents of
one type each get theirs); `provider` stays, as the agent's type. `DnsZoneProviderResult.agent` is
a new required field (code that builds results, such as test doubles, must set it), and `problems`
name the agent (`zone (aws): ...`).

Needs fractal-environments 3.32.0 or later: an older control plane ignores `agents`, so a narrowed
zone would be hosted by every agent.

### Added — **`environments.dnsZones()`: read an environment's DNS zone results**

`cloud.environments.dnsZones(id)` reads
`GET /environments/{type}/{ownerId}/{shortName}/dns-zones` and returns
`EnvironmentDnsZones | null`: per zone its `name`, whether it is still `declared`, an
`unassignedReason`, and `results` — one `DnsZoneProviderResult` per provider with
`provider`, `assigned`, `status`, `message`, `zoneId`, `nameServers`, `dsRecords`, the raw
`outputs` and `updatedAt`. These are the NS and DS values needed to delegate the domain at a
registrar. A provider assigned to a zone that has not reported yet appears as `Pending`, so
`results` is the list to watch whether a zone is hosted on one provider or several. `null` means
the environment does not exist. An output field an agent reported malformed is left empty on its
result and named in `problems`, so one bad report does not hide the other zones.

### Added — **`DnsZoneComponent` and the `AwsRoute53HostedZone` offer**

`DnsZoneComponent` (`NetworkAndCompute.DnsZone`) carries the shared DNS zone guardrails every DNS
zone offer enforces: `withDomainName`, `withRecords`, `withVisibility`, `withDnssec`,
`withRecordManagement`, `withAllowedRecordTypes`, `withTtlBounds`, `withCaaIssuers` and
`withSubdomainDelegation`. The agent refuses a declared record outside them rather than adjusting
it. `AwsRoute53HostedZone` emits `NetworkAndCompute.PaaS.AwsRoute53HostedZone` with
`adoptExisting` / `comment` as its vendor plumbing. The types `DnsZoneGuardrails`, `DnsRecord` and
`DnsZoneOutputs` describe the parameters and the published outputs (`zoneId`, `nameServers`,
`dsRecords`).

DNS zones are normally declared on the environment (`withDnsZones`); using the component directly
in a Live System is advanced and unsupported. The environment's `DnsZone` entry now accepts the same
guardrails and `records` (its domain stays under `name`), so both paths share one shape.

### Added — **per-environment provider credentials**

`environments.deploy(mgmt, {providerCredentials})` used one credential set for the
management environment and every operational environment, so a tree spanning
several cloud accounts could not be initialized in one deploy. `providerCredentials`
now also accepts a function:

```ts
providerCredentials: ({environment, tier, provider, accountId, region}) =>
  byShortName[environment.shortName], // or Promise<ProviderCredentials>
```

It is called once per cloud agent, right before that agent's `initialize` request
and only when one is sent, so an already-initialized environment never has its
credentials requested, and short-lived credentials can be minted just in time.
Returning nothing for the agent's provider fails with an error naming the
environment. The credentials it returns join the deployment's redaction set before
the request that carries them. The single-object form is unchanged.

### Added — **`withNetworkTier` and `withParameter` on both environment tiers**

`.withNetworkTier('prod' | 'nonprod')` declares the `networkTier` parameter the AWS
initializer reads; `.withParameter(key, value)` declares any other key, and
`withParameter(key, null)` declares it absent. `agents`, `tags` and `dnsZones` stay
owned by their typed builders (`withParameter` accepts them only as `null`).

The control plane resolves an operational environment's tier from its management
environment first, so a management tier silently overrides every operational one.
A tree declaring two different tiers is therefore refused at resolve time, and a
`networkTier` other than `prod`/`nonprod` is refused too — the server would fail
the initialization on it minutes later. At deploy time the same refusal covers a
tier the management environment only STORES (set in the web UI, say): the
operational environment is not written, and the error names
`withParameter('networkTier', null)` on the management environment as the fix.
Parameter keys are matched case-insensitively throughout, as the server matches
them.

### Added — **`environments.list({type, ownerId})` and `environments.get(id)`**

`list` calls `GET /environments/{type}/{ownerId}` and returns
`{id, name, status, resourceGroups, initializedClouds}` per environment
(`initializedClouds` spelled as the server spells providers: `Aws`, `Azure`, ...).
`get` returns one environment with all of its stored parameters, or `null`.

### Changed — **updating an environment merges its parameters instead of replacing them**

The API's `PUT` replaces `parameters` wholesale, and the SDK sent only the keys it
declared — so any re-deploy that updated an environment wiped every other key: a
`networkTier` set in the web UI, entries the server records itself. A deploy now
starts from the server's current parameters and overlays only the declared keys
(a declared key also replaces a differently-cased spelling of it, since the server
matches keys case-insensitively). The default-CI/CD-profile `PUT` carries the same
merged set.

Drift detection follows the same rule: an environment is updated only when
applying the declared keys would change what is stored.

One consequence to know: a key you stop declaring is no longer removed by the next
update that happens to run. Removing a `withTags` call leaves the stored tags in
place (an `INFO` line names the kept keys); `withParameter('tags', null)` clears
them. `mergeEnvironmentParameters` is
exported so a caller can predict exactly what a deploy writes.

### Changed — **an operational initialization that cannot succeed is refused before it is sent**

The control plane rejects an operational environment's agent initialization until
its management environment's initialization for that provider has Completed
(`ManagementEnvironmentNotInitialized`). Under `agentInit: 'fire-and-forget'`, a
deploy that has just started the management initialization now throws before the
first operational one, naming `agentInit: 'wait'`, instead of sending a request
the server refuses. Re-running once management is initialized proceeds as before;
with `wait` nothing changes.

### Documented — **GitHub Actions + OIDC as the recommended environments-as-code setup**

`guides/github-actions/` covers the recommended setup:

- a `FractalLandingZoneDeployer` role per AWS account, trusting GitHub OIDC on the
  repository's real subject prefix (read from `gh api .../oidc/customization/sub`,
  because immutable-subject repositories send `repo:<owner>@<id>/<name>@<id>`), with
  2-hour sessions and `AdministratorAccess`;
- a deploy workflow with one `configure-aws-credentials` step per account and
  per-environment `providerCredentials` under `agentInit: 'wait'`;
- a pull-request workflow that holds no AWS credentials;
- security notes.

### Documented — **which AWS credentials the control plane honors**

Only three-part session credentials (`accessKeyId` + `secretAccessKey` +
`sessionToken`) are used as inline credentials by the AWS initializer today.

- A partial static set, such as keys without a `sessionToken`, is now **refused**
  before any request: static credentials when the deploy starts, and a resolver's
  credentials when it returns them. The server would not use a partial set. It
  would silently fall back to a credential it already holds, which means acting as
  a different identity than the one supplied.
- `{roleArn, webIdentityToken}` is still sent (as `X-AWS-Role-Arn` /
  `X-AWS-Web-Identity-Token`) but is ignored by the server. The SDK logs a `WARN`
  line for it.

### Changed — **stricter edges of the environment surface**

- In `mergeEnvironmentParameters`, and so in every deploy, a key whose declared
  value is `undefined` is **not declared**. It neither replaces nor removes the
  stored value. Only `null` removes a key.
- `environments.list` and `environments.get` validate the response shape. A body
  they cannot map fails with `Unexpected response from GET ...: <path> ...`
  instead of returning half-mapped data.
- The check that refuses an operational `networkTier` overridden by the
  management environment's stored tier now runs right after the management
  environment is read and **before any environment is written**. Previously,
  environments earlier in the tree could already have been written when it fired.

### Added — **`AzureContainerAppsEnvironment`, the platform a Container App needs**

`AzureContainerApp` cannot run on its own: the agent resolves an
`AzureContainerAppsEnvironment` dependency by type and reads the provisioned
`environmentId` off that peer's output fields. The catalogue and the agent have both
carried that offer all along; this SDK exported no symbol for it, so the dependency was
unexpressible and every Container App authored here failed mid-deployment with
`Component [x] has no AzureContainerAppsEnvironment dependency`.

It satisfies `NetworkAndCompute.ContainerPlatform` — where the catalogue files it —
and emits `NetworkAndCompute.PaaS.AzureContainerAppsEnvironment`.

`location` is required, and spelled `location` rather than `region`. The agent reads
only `location` for this component, and hands it to ARM unguarded — unlike its sibling
`AzureContainerApp`, which falls back to the resolved component region — so an omitted
one is an empty region and a failed deployment, not a default. `region` is a parameter
every Azure offer declares, but this component never consults it.

There is no `resourceGroup` knob: the agent resolves the group from the
`azureResourceGroup` map parameter, falling back to the LiveSystem's group, and a flat
`resourceGroup` string would have read back to the author while provisioning elsewhere.
`logAnalyticsWorkspaceId` and `logAnalyticsSharedKey` are optional and take effect only
together.

```ts
const platform = bp.add(ContainerPlatform({id: 'app-platform'}));
const api = bp.add(Workload({id: 'api-workload'}).dependsOn(platform));
// ...
select: {
  'app-platform': AzureContainerAppsEnvironment({location: 'westeurope'}),
  'api-workload': AzureContainerApp({resourceGroup: 'rg-cp'}),
}
```

### Changed — **a Container App without an environment is refused at author time**

`AzureContainerApp` now throws from `toLiveSystem` when the component declares no
dependency emitted as `NetworkAndCompute.PaaS.AzureContainerAppsEnvironment`, naming
the fix. Previously such a Live System deployed and the agent failed it minutes later.
A blueprint that was already deploying Container Apps successfully has that dependency
and is unaffected; one that was failing in the agent now fails immediately instead.

### Changed — **`GcpMySqlDbms.network` is optional, because the agent now derives it**

`network` was the one key this offer required. It is now optional, and omitting it
selects the environment's spoke network.

Both halves of the original justification stopped being true in
`fractal-cloud-agents#751`:

- the runtime no longer demands the value. `GcpDatabaseInstance.getFromComponent`
  reads the component parameter first and, when it is blank, falls back to
  `CloudSqlNetworkFallback` — the environment's spoke network, already resolved for
  every GCP component before any parameter of this Offer is read;
- the published parameter contract no longer marks it required.
  `GcpMySqlInstantiatorStrategy` declares
  `ParamSpec.derived(NETWORK_PARAM_KEY, "string", "defaults to the environment's spoke
  network when absent")`.

**Nothing you have written breaks.** A supplied `network` still typechecks and still
WINS over the derivation. Keep supplying it when the component's `projectId`
overrides the environment's: `CloudSqlNetworkFallback.forComponent` refuses to derive
across projects, because the spoke name is environment-scoped while the create path is
composed from the overridden project, and it fails telling you to name a VPC in that
project. Supplying it is the only route for that case.

The offer still declares the key, rather than dropping it the way `GcpPostgreSqlDbms`
does — that offer omits `network` entirely and so leaves a cross-project author no way
to supply one at all.

## 2.7.2

Patch. A bug fix; no API change. One narrow authoring combination does change: a
locked `withImage()` together with an explicit `containerImage` on the same workload
now throws at instantiation instead of letting the unlocked key silently override the
lock. That combination previously built and deployed — `image` was pruned by the
contract and `containerImage` reached the agent — so a blueprint doing both must drop
one of them. Setting `containerImage` alone, which is how the existing workarounds are
written, is unaffected.

### Fixed — **a `KubernetesWorkload` never received the image it was given**

`Workload().withImage(v)` wrote the parameter key `image`. The caas-k8s
`KubernetesWorkload` contract declares only `containerImage`, so the value was pruned
before it reached the agent, and the agent then correctly refused a workload with
neither `containerImage` nor `manifestUri`. The sample and the agent were both right;
the SDK was dropping the field.

`image` is not universally wrong — it is the key OpenShift *requires* and the key the
Azure Container App offer reads — so the translation lives at the offers that emit
`CustomWorkloads.CaaS.KubernetesWorkload`, and `withImage` keeps its name and signature.
No caller changes.

There are two such paths, and the second is where the defect actually lived: a top-level
`Workload` selecting the `K8sWorkload` offer, and a workload added as a **child** of a
container platform, which is never offer-selected. The child's component is emitted by
the container platform offer, which spread `child.parameters` verbatim. That is the path
`app_with_identity` takes. Both now translate, so all three container platform offers
carry it.

Where a workload sets `containerImage` explicitly, that value wins and is neither
clobbered nor duplicated. Because `withImage` is a locked guardrail while `containerImage`
is not, an application-authored override of an architect's locked image is now detected
through the instantiation context's locked set and reported rather than silently winning;
a blank override no longer suppresses the guardrail image.

## 2.7.1

Additive. Nothing existing changes behavior; no caller has to change anything. It added
an optional field to a public type, which is a minor under semver, and it shipped as
2.7.1 — a patch. That is the same mismatch this file calls out for 2.4.5 and 2.5.1.

### Added — **`reinitializeAgents`, because a finished initialization is not a live agent**

`environments.deploy` skipped `POST .../initializer/{provider}/initialize` whenever the
stored initialization run read `Completed`, and there was no way to ask for it anyway.
That treats a run that once finished as proof the agent still exists. It is not.

When a management plane is destroyed out of band, the stored run stays `Completed`
forever: no initialize is ever sent again, the `agentInit: 'wait'` poll re-reads that
same run and logs *"Cloud-agent initialization completed"*, and the environment record
itself is intact so create/update logs *"Environment up-to-date"*. The deploy returns
green over an agent that no longer exists, permanently. This is not hypothetical — the
`basic_environment` sample's plane was deleted by an unrelated cleanup job on
2026-08-24 and the sample then failed identically for 16 days, every component
`Unknown`, while every deploy reported success.

There is no agent-liveness endpoint to consult, so the SDK cannot detect this on its
own and does not try. The decision belongs to the caller:

```ts
await cloud.environments.deploy(management, {
  agentInit: 'wait',
  reinitializeAgents: true, // send initialize even if the stored run says Completed
  providerCredentials: {...},
});
```

Set it when the plane is disposable and you would rather re-initialize than trust a
stored status — a CI harness that rebuilds its own environments. Leave it unset when
deploying into a long-lived environment, which is the default: unset, every request,
log line and short-circuit is exactly as before.

Forcing also clears a second short-circuit that would otherwise swallow it. The status
endpoint keeps serving the OLD run until the server picks the new one up, so
`agentInit: 'wait'` could read the pre-existing `Completed` and return success with
nothing having happened. A forced deploy therefore refuses a verdict from the run it
forced over, and waits for a status that differs from it.

## 2.7.0

Minor, for the reason set out under *Choosing the version* at the end of this entry.

### What you may need to change

**One thing, and only if you deploy `AwsDatabricks`:** its config gained two required
keys, `credentialsId` and `storageConfigurationId`. `AwsDatabricks({pricingTier: 'X'})`
stops compiling until you add them. Nothing else in this entry can fail to compile.

### Fixed — **`AwsDatabricks` could never have deployed from this SDK**

`AwsDatabricks` declared `{region?, pricingTier}`. The AWS cloud agent's config for
that offer (`AwsDatabricksConfig.fromParams`) reads two more keys with
`requireStringFromMap`:

```java
ParamSpec.required(CREDENTIALS_ID_PARAM_KEY, "string"),        // "credentialsId"
ParamSpec.required(STORAGE_CONFIGURATION_ID_PARAM_KEY, "string"), // "storageConfigurationId"
```

`requireStringFromMap` throws `REQUIRED_PARAMETER_MISSING` when a key is absent or
blank, and this SDK had no way to put either on the wire. Every `AwsDatabricks`
component authored with this SDK failed on its first reconcile, always — the offer
was unusable, not merely misconfigurable. The `basic_big_data` sample could not have
passed on AWS.

Both keys are now required config on the offer. They are **not** defaulted and cannot
be: unlike a bucket name, they identify a Databricks *account-level* credential
configuration and storage configuration created in the Databricks account console, so
neither the agent nor this SDK can derive or invent them. They are environment inputs
and the caller supplies them.

The sibling `accountId` needs no config key: the agent declares it
`ParamSpec.conditional` and falls back to the workspace's published `accountId` output
field after the first reconcile.

`AzureDatabricks` and `GcpDatabricks` are unaffected — their agents require no
equivalent account-level artifacts.

### Choosing the version

Two required config properties are added to one offer, so
`AwsDatabricks({pricingTier: …})` stops compiling. That is source-breaking on strict
semver. Weighed against what the offer was before — a call that type-checked and then
failed every deployment it was used in — no working caller exists to break: the change
turns a guaranteed runtime failure into a compile error that names the two values the
platform was always going to demand. A caller who never touches `AwsDatabricks` is
unaffected. The tag decides, as it always does here.

## 2.6.0

Minor, for the reason set out under *Choosing the version* at the end of this entry.

### What you may need to change

**One thing, and only if you deploy `AzureBlob`:** its config key `accountTier` is
gone, replaced by `sku` and `accessTier`. Rename `AzureBlob({accountTier: 'X'})` to
`AzureBlob({sku: 'X'})` — see *Fixed* below for what the old key did (nothing) and
what the new ones do. Nothing else in this entry can fail to compile.

### Fixed — **`AzureBlob`'s only knob reached no agent**

`AzureBlob` declared a **required** config key `accountTier: string`. The Azure cloud
agent's published parameter contract for the storage-account offer
(`AzureStorageAccountParameters.paramSpecs()`) declares `sku` and `accessTier` and
has no `accountTier` at all, and `fromComponent` never reads that key. Every value
callers passed was serialized onto the component, accepted by the platform and read
by nobody.

It stayed invisible because both samples that use the offer pass `'Standard_LRS'` —
which is a SKU *name*, not an account tier, and which is what `sku` defaults to on
every path this offer can reach (the agent defaults `sku` to `Premium_LRS` only for
`kind: BlockBlobStorage`, and this offer exposes no `kind`). The account came out
right for the wrong reason. `'Premium_LRS'`, or a literal `'Premium'`, would have been
dropped without a word and produced a Standard_LRS account.

`accountTier` is removed. `sku` (a `SkuName`, e.g. `Standard_LRS`, `Premium_LRS`) and
`accessTier` (`Hot` / `Cool` / `Cold` / `Premium`) take its place, both optional,
matching the agent's contract — which marks every storage-account parameter optional,
about half of them with a non-null default.

Found while investigating a `basic_environment` sweep failure, where it was ruled out
as the cause: because every storage-account parameter is optional, the dropped key
could not have wedged the component. It is a silent-no-op bug on its own.

**`region` on this offer is a separate, still-open no-op.** The agent's storage-account
offer resolves its location from the legacy `azureRegion` key, not the canonical
`region` the SDK emits, so `AzureBlob({region: 'northeurope'})` still produces a
`westeurope` account. That fix belongs agent-side and is not in this release.

### Choosing the version

One offer is retyped: a required config key is removed and two optional ones are
added, so `AzureBlob({accountTier: …})` stops compiling. Strict semver reads a removed
required property as a major. Weighed against what the key actually was — inert, read
by no agent, with a one-word migration and no runtime behavior to preserve — this
argues for a **minor**. A caller who never touches `AzureBlob` is unaffected, and a
JavaScript caller or an already-submitted blueprint still passing `accountTier` is
unaffected at runtime: the key rides through as an inert parameter and does not become
`sku`, which the test suite pins.

Nothing else here is source-breaking. The tag decides, as it always does here.

## 2.5.1

Shipped in 2.5.1; the `dependsOn` widening described below completed in 2.5.3. **This
entry sat under *Unreleased* through 2.5.1, 2.5.2, 2.5.3 and 2.5.4** — it was not
rolled over when those releases were cut, so the version headings below are
reconstructed from the published packages rather than recorded at release time.

The version reasoning kept at the end of this entry is the reasoning as written before
the release, left as-is — and it argued for a minor. It shipped as **2.5.1, a patch**,
which is the same mismatch this file calls out for 2.4.5 below: a release that changes
what an unchanged caller deploys should not hide in a patch number.

### What you may need to change

**Nothing in your code.** No exported identifier was added, removed, renamed or
retyped. `K8sWorkload`, `MinIO`, `CaaSSparkCluster`, `CaaSSparkJob` and
`CaaSMlflow` are imported, called and typed exactly as before.

**What changed is the string those five offers put on the wire** — the `type` of the
component the SDK sends to the platform:

| Offer (exported symbol) | Emitted before (≤ 2.5.0) | Emits now |
|---|---|---|
| `K8sWorkload`, and the workload child `withStatefulService` adds to a ContainerPlatform | `CustomWorkloads.CaaS.K8sWorkload` | `CustomWorkloads.CaaS.KubernetesWorkload` |
| `MinIO` | `Storage.CaaS.MinIO` | `Storage.CaaS.MinioTenant` |
| `CaaSSparkCluster` | `BigData.CaaS.CaaSSparkCluster` | `BigData.CaaS.SparkCluster` |
| `CaaSSparkJob` | `BigData.CaaS.CaaSSparkJob` | `BigData.CaaS.SparkJob` |
| `CaaSMlflow` | `BigData.CaaS.CaaSMlflow` | `BigData.CaaS.SparkMlExperiment` |

Act only if one of these applies:

- **You read `offerType` at runtime.** `SomeOffer({}).offerType` is a live field on
  the exported `Offer` type and now returns the new string. It cannot break a build;
  it will break a hand-written string comparison.
- **You have a Live System stuck in `Mutating`** with a component of one of these
  kinds. That is this bug. Redeploy with this version and the component becomes
  claimable. Nothing needs deleting first — see below for why.
- **You pinned an old version to work around a stuck deployment.** Unpin.

**If you deploy a Databricks or Spark workspace, wire the workspace edge.**
`ComputeCluster`, `MlExperiment` and `DistributedDataProcessing` gained a
`dependsOn` method (see *Added*). A cluster, a job and an MLflow experiment each
need an explicit dependency on the workspace component they live in — the agent
resolves the workspace from that edge and fails the component with
`REQUIRED_PARAMETER_MISSING` when it is absent. A workspace merely present in the
same Live System, or attached with `bp.link`, does not satisfy it. Until now the
edge could not be authored at all for the cluster and the experiment, so any Live
System with a Databricks cluster failed; add `.dependsOn(workspace)` to each
tenant.

Three shapes this can break. Anything that goes through the factories and does none
of them is unaffected.

- **You construct one of those node values yourself** — a hand-rolled
  `ComputeClusterNode`, `MlExperimentNode` or `DistributedDataProcessingNode`
  literal, or a test double — instead of calling the `ComputeCluster()` /
  `MlExperiment()` / `DistributedDataProcessing()` factory. Such a literal is now
  missing `dependsOn` and fails to compile (`TS2322`).

- **You key an exhaustive mapped type off one of those node types**, e.g.
  `Record<keyof ComputeClusterNode<'c'>, string>`. The new method adds a key the
  object literal does not supply, so it fails to compile — with `TS2741`, not
  `TS2322`, and at the lookup table rather than at a node.

- **You duck-type on `dependsOn` to tell these nodes apart.** This one keeps
  compiling and silently changes its answer. `dependsOn` used to be the only
  structural difference between a `DataProcessingJobNode` and a `ComputeClusterNode`,
  which made `'dependsOn' in node` a working discriminator:

  | Node | `'dependsOn' in node` before | now |
  |---|---|---|
  | `DataProcessingJob` | `true` | `true` |
  | `ComputeCluster` | `false` | **`true`** |
  | `MlExperiment` | `false` | **`true`** |
  | `DistributedDataProcessing` | `false` | **`true`** |
  | `Datalake` | `false` | `false` |

  A branch that used it to identify a job now takes the job path for all four. The
  probe typechecks identically before and after, so neither the compiler nor a type
  test flags it. Discriminate on `node.state.type` instead.

### Fixed — **five offer types were unroutable; those components never deployed**

- **The SDK emitted five offer type strings that no agent in the estate registers, so
  those components were silently skipped and never deployed.** This is a fix for a
  silent non-deployment, not a cosmetic rename.

  **What went wrong.** An agent keys its handler registry on the offer type with a
  plain exact map lookup and skips any component it finds no handler for — in the
  Kubernetes agent, `if !registry.CanHandle(component.Type) { continue }`, with no
  normalization, no alias, and no error. The five strings above matched no handler
  key anywhere, so:

  1. the component was skipped by every agent that saw it;
  2. no cloud resource was ever created for it;
  3. the component never left its initial state, so the **Live System stayed in
     `Mutating` indefinitely** and the deploy eventually timed out at the poll cap;
  4. nothing said why. The HTTP calls all returned 200 and the agent logged its
     "components handled" count at debug level, so the failure presented as a hang,
     not as an error.

  Any Live System containing `MinIO`, `CaaSSparkCluster`, `CaaSSparkJob` or
  `CaaSMlflow` could not deploy that component at all. `K8sWorkload` is the same
  defect and is the wider one, because `withStatefulService` emits a Kubernetes
  workload child on a ContainerPlatform without the caller naming the offer — so a
  Live System could hit this without importing `K8sWorkload` at all.

  **Where the new strings come from.** Each is the offer id the platform catalogue
  publishes *and* the exact key the handling agent registers — the two already agreed
  with each other on all five; the SDK was the only side out of step. Two of the old
  values were not arbitrary typos but the wrong *kind* of identifier:
  `Storage.CaaS.MinIO` is the catalogue's **service type** (the slot), while
  `Storage.CaaS.MinioTenant` is the **offer** that fills it — only the offer id is
  ever a component type.

  **Upgrading is safe, and no cleanup is required.** Because these components were
  never claimed by an agent, no provider resource was ever created for them. There is
  no live resource to replace, recreate or orphan when the type string changes — the
  situation is the opposite of 2.4.5's Service Bus SKU change below. A component that
  previously did nothing starts working; nothing that previously worked changes.

### Fixed — **a Databricks cluster or MLflow experiment could not be authored at all**

- **Three abstract BigData components could not express the dependency the agent
  requires, so the components they model always failed.** A Databricks cluster, job
  and MLflow experiment are tenants of a workspace, and the agent resolves that
  workspace from the tenant's own dependency list —
  `getDependenciesByTypes(component, DATABRICKS_TYPE, <Provider>DatabricksOfferType)`
  — throwing `REQUIRED_PARAMETER_MISSING` on an empty result. Only
  `DataProcessingJob` exposed `dependsOn`; `ComputeCluster` and `MlExperiment` did
  not, and no other route reaches `dependencies[]`: `bp` offers `add` and `link`
  only, `link` writes `links[]` which this check never reads, `SlotOps` offers
  `set`/`append`/`addChild`, and the workspace offers emit no children so `addChild`
  throws. A cluster and an experiment were therefore unauthorable through this SDK
  on every provider, and the failure surfaced only at deploy time as
  `"DatabricksCluster requires a Databricks workspace dependency"`.

  `DistributedDataProcessing` — the workspace itself — gained `dependsOn` for the
  same reason one level up: on Azure the workspace reads an optional subnet
  dependency to decide VNet injection, which was likewise unauthorable.

### Changed

- The five offers now emit the ids above. Vendor-neutral CaaS offers continue to emit
  no `provider` — correct, and now asserted by tests.

- `AzureBlob`'s config is now `{region?, sku?, accessTier?}` — see *Fixed* above.

### Added

- Tests pinning `AzureBlob`'s emitted parameters as literals — that `sku` and
  `accessTier` land in `parameters`, and that a caller who reaches past the types and
  passes `accountTier` anyway gets a component that does not carry `sku`. The type
  system stops a TypeScript caller; that test is what would fail if `accountTier` were
  ever quietly re-added as a real key.

- Tests pinning all five emitted strings as literals. There were none before: the
  suite covered each component's PaaS/cloud offers and never instantiated the
  vendor-neutral CaaS ones, which is why every one of the five wrong values passed CI.

- `dependsOn(other)` on `ComputeCluster`, `MlExperiment` and
  `DistributedDataProcessing`, with the same signature and semantics as the existing
  `DataProcessingJob.dependsOn` — append-only, one id per call, order preserved.

- Tests building a Databricks platform end to end and asserting that the cluster, the
  job and the experiment each carry the workspace id in their Live System
  `dependencies`, and that the far end of the edge emits a workspace offer type —
  the two halves the agent's check actually tests.

### Choosing the version

No exported identifier was removed, renamed or retyped. The offer-type fix leaves the
declarations byte-identical; the `dependsOn` additions
widen three exported node types, which is source-breaking for the three shapes listed
under *What you may need to change* — constructing such a node value, keying an
exhaustive mapped type off one, or duck-typing on `dependsOn`, that last one
compiling cleanly while changing behavior. No sample and no known consumer does any
of them.

Between patch and minor, this release argues squarely for a **minor**: it adds
public API surface (three methods) and it changes what an unchanged caller deploys
for five offers — and 2.4.5 below is this file's own precedent that such a release
should not hide in a patch number. The tag decides, as it always does here.

## 2.5.0

### What you may need to change

**The thrown error has a different shape.** Every API operation now throws
`FractalApiError` — exported from the package root — instead of the underlying
superagent error:

| Read this before | Read this now |
|---|---|
| `err.response.body.reasonCode` | `err.reasonCode` |
| `err.response.body` | `err.responseBody` (redacted, length-bounded preview) |
| `err.status` | `err.status` — unchanged |

```ts
import {FractalApiError} from '@fractal_cloud/sdk';
```

**`toLiveSystem()` has two new throws.** It now rejects an offer config that
contradicts an exact locked SKU, and a Basic Service Bus namespace that a topic in
the same Live System depends on. Both are detailed under *Added* below; each
replaces a call that previously either discarded one of two stated intents or
shipped a request the cloud was certain to reject.

### Security — **the client secret no longer reaches a log**

- **Every API operation now throws `FractalApiError` instead of the underlying
  superagent error.** Credentials travel as request headers, and a rejected
  superagent request carries the raw request header block at
  `response.res.req._header`. Node's inspection of that object walks it, so the
  ordinary consumer idiom
  `main().catch(err => { console.error(err); process.exit(1); })` **printed the
  client secret**. Measured through this SDK's public API against a local 403
  listener: 84,937 bytes of output with the secret appearing 18 times; after the
  fix, 856 bytes and zero occurrences.

  The most likely first-run failure — a mistyped credential returning 401/403 — was
  exactly the path that printed the credential, and CI logs are long-lived and
  widely readable.

  The same request objects also held **provider** credentials on the environment
  initializer call (`initHeaders`: Azure service-principal secret, GCP service
  account key, AWS keys), plus environment-secret and CI/CD private-key request
  bodies. All are covered by the same change.

  `FractalApiError` carries `status`, `method`, `url`, `reasonCode` and
  `responseBody` (redacted, length-bounded). The field-by-field mapping from the old
  error is in *What you may need to change* at the top of this entry.

  **Why the error is replaced rather than scrubbed.** Two string-based approaches
  were tried in the sibling samples repository and both failed review: literal-byte
  redaction was defeated by JSON escaping (a full private key printed with zero
  redaction markers, because the compared value held a real newline while the
  printed text held the escape `\n`), and truncation was mistaken for redaction (the
  clip ran before redaction, so a secret straddling the boundary printed 25 of its
  35 characters). Dropping the objects removes the representation entirely, so there
  is nothing left for an encoding to hide in. The residual string redaction that
  does exist — for a response body the server produced — applies both lessons: it
  matches the raw value AND its JSON-escaped spelling, and it always redacts before
  clipping. Both are pinned by regression tests.

  A source-level test additionally fails the build if any `superagent` reference in
  `src/` is not routed through the boundary, because one unwrapped entrypoint
  restores the whole leak. It matches the identifier, so the callable form
  (`superagent('GET', url)`), an alias and a destructure are all caught.

  **The redaction set is every secret the operation sends, not just the client
  pair.** Provider credentials, `Secret.value` and CI/CD SSH private keys are
  collected once per `environments.deploy` and attached to the config
  (`ApiConfig.extraSecrets`), so they are covered on **every** request that operation
  makes — not only the one that carried them. Scoping per call site was measurably
  insufficient: probing the flow against a listener that echoed an Azure SP secret,
  the leak surfaced on the initialization-STATUS poll, a request that sends no
  credential of its own but is a natural place for a server to report "the credentials
  you provided are invalid: `<value>`". `clientId` is covered too.

  **Escaping is handled to arbitrary depth.** A gateway that wraps an upstream payload
  as a JSON string of JSON escapes a secret twice; a one-level spelling set matched
  neither the raw nor the doubly-escaped form, so such a body leaked the value AND
  emitted no redaction marker — nothing signalled the miss. Spellings now iterate to a
  fixed point, and string leaves that are themselves JSON are parsed and redacted from
  the inside out. Verified to four levels of nesting for a PEM key and a
  service-account JSON key.

  **Every string the error stores or prints is redacted, with no field exempt.**
  `reasonCode` was copied out of the response body verbatim while `message` and
  `responseBody` either side of it were both covered — a leak on the one field
  treated as "just a code", when a server appending context to it lands a value we
  sent onto a field `console.error(err)` prints. `method` and `url` were passing
  through untouched as well. All stored strings now go through one `scrub` step
  (redact, then clip), so a field added later is covered by construction rather than
  by remembering. `status` is a number and `name` is a literal; `stack` inherits the
  scrubbed message.

  Identifiers get a length floor (8) where secrets get none: an unbounded `clientId`
  of two characters turned "Forbidden" into "Forb***X-ClientID REDACTED***den".
  Secrets keep no floor, because for a secret over-redaction costs detail while
  under-redaction prints a credential.

  Not covered, and documented as such in the README: a credential echoed back
  percent-encoded or base64'd. No redactor can enumerate every encoding, which is why
  the request path is protected structurally rather than by matching bytes.

### Fixed

- **An exact SKU spelling in a locked `tier` guardrail now decides the Service Bus
  namespace SKU.** `Broker({id}).withTier(v)` sets the neutral parameter `tier` as a
  *locked* guardrail — "locked; devs cannot override". Since 2.4.5 `AzureServiceBus`
  appended `skuTier: 'Standard'` unconditionally, so a broker an architect had
  deliberately locked to `'Basic'` shipped `tier: 'Basic'` **and**
  `skuTier: 'Standard'` in the same component: whichever key the agent read, one of
  the two stated intents was discarded with no error and no warning.

  Only two things may now claim the SKU: a locked `tier` holding an **exact** ARM
  SKU spelling (`'Basic' | 'Standard' | 'Premium'`), then the offer's own `skuTier`;
  otherwise the `Standard` default applies.

  **Matching is exact on purpose — no case folding, no trimming.** `withTier` takes
  a free-form string on a vendor-agnostic Component, and `'premium'` / `'basic'` are
  ordinary words for a service tier or an environment class. An earlier draft of
  this fix matched case-insensitively, which made `withTier('premium')` provision a
  **Premium** namespace (a base charge roughly two orders of magnitude above
  Standard) and, per the destroy-and-recreate behavior below, delete the live
  namespace on the way. An architect who means the SKU writes the SKU.

  An **unlocked** `tier` claims nothing at all. It is dev-open, so letting it select
  the SKU would attach a recurring charge and a destroy-and-recreate to an ordinary
  `.set('tier', …)` call.

### Added

- **`toLiveSystem()` now throws when an offer config contradicts an exact locked
  SKU.** A caller with `withTier('Basic')` plus `skuTier: 'Premium'` deploys today
  and fails fast after upgrading. Failing loud is the point: previously one of the
  two intents was silently discarded.
- **`toLiveSystem()` now refuses a Basic namespace that a topic in the same Live
  System depends on.** ARM rejects a topic create against a Basic namespace with
  400 SubCode=40000, and `AzureServiceBusTopic` is the only Azure `MessagingEntity`
  in this catalogue, so the combination cannot deploy. The SDK knows this before the
  request is sent and now says so instead of shipping a guaranteed failure. Basic
  remains valid for a namespace with no topics — the "entities created at runtime by
  the application" shape.
- `Offer` gained an optional `validate(self, all)` hook, run by `toLiveSystem` once
  every component exists. `instantiate` sees only its own component, so an offer
  could not previously detect that the Live System as a whole is unbuildable. This
  is what implements the refusal above.

### Changed

- `InstantiationContext` gained **optional** `locked?: readonly string[]` — the
  names of the component's locked guardrails, read as `ctx.locked ?? []`. Optional
  so that adding it is strictly additive for a caller who *constructs* a context,
  e.g. a unit test exercising a custom offer's `instantiate`; a required property on
  an exported type would be a compile break for such producers.

### Documentation

- The destructive-upgrade behavior of `skuTier` and the cost implication of the
  `Standard` default are documented on the type, at the default, in the README
  Installation section (which ships to npm) and in the Messaging catalogue section.

## 2.4.5

Published as a **patch**. It should have been a **minor at minimum**, with a
defensible case for a major:

- it added public API surface — the exported type `AzureServiceBusSkuTier` and the
  `skuTier` field on `AzureServiceBus`'s config — which is a minor by semver; and
- it changed what an unchanged caller deploys: a namespace that previously took the
  agent's default (Basic) now gets Standard. A behavior change that alters deployed
  infrastructure, adds a recurring charge, and can delete a live resource is the
  kind of thing a major exists to signal.

None of it was signalled: no release note, no changelog (this file did not exist),
no deprecation window.

### Added

- `AzureServiceBus` accepts `skuTier?: 'Basic' | 'Standard' | 'Premium'`.

### Changed — **breaking in effect, despite the patch version**

- `AzureServiceBus` now sends `skuTier: 'Standard'` when the caller does not specify
  one, instead of leaving the SKU to the agent (whose default is Basic).

  **Two consequences an upgrading caller must know about:**

  1. **A Basic namespace that is already deployed is DELETED on the next deploy.**
     The Azure agent treats any difference between the requested tier and the live
     namespace's tier as an unrecoverable state: it issues an ARM delete of the
     namespace and defers the create to the next reconcile pass. Every queue, topic,
     subscription and enqueued message in that namespace is destroyed. There is no
     in-place SKU update path. Pin `skuTier: 'Basic'` to avoid this.
  2. **Standard carries a monthly per-namespace base fee that Basic does not.** Any
     caller relying on the Basic default picks that charge up silently.

  Why the change is nonetheless right: a Basic namespace cannot host a topic (ARM
  400 SubCode=40000) and `AzureServiceBusTopic` is the only Azure `MessagingEntity`
  in this catalogue. Basic does support queues, but the platform's own queue
  implementation always sets `autoDeleteOnIdle`, which Basic does not support — so
  no entity the platform creates can live on a Basic namespace. Basic is correct
  only for a namespace whose entities are created at runtime by the application,
  which is exactly the case that must now pass `skuTier: 'Basic'` explicitly.

### Remediation for 2.4.5, which cannot be rewritten

2.4.5 is published and immutable, and unpublishing would break every consumer that
has already pinned it. Two of these three steps are done in-repo; the middle one is
the only channel that reaches someone who has **already** installed 2.4.5, and it
requires npm publish rights.

1. **Done.** This file now ships in the npm tarball, and the README's Installation
   section — the page npm renders — carries the upgrade warning. Both reach anyone
   who installs or inspects the package from here on.
2. **NOT DONE — needs a human with npm publish rights.** Nothing in a repo can warn
   an installer of an already-published version; only npm's deprecation channel can:

   ```
   npm deprecate "@fractal_cloud/sdk@2.4.5" \
     "Changes the Azure Service Bus namespace default SKU to Standard. Deploying an existing Basic namespace with this version DELETES it (the agent has no in-place SKU update path). Pass skuTier:'Basic' to keep it. See CHANGELOG.md."
   ```

   Until this is run, 2.4.5 remains `latest` and undeprecated, and today's consumers
   of it receive no warning through any channel.
3. **Ship the pending fix as 2.5.0.** Tag shape is not enforced anywhere:
   `release.yml` runs `npm version ${{ github.event.release.tag_name }}
   --allow-same-version` on `release: created`, with no version-shape check and no
   test gate, so a human tagging `2.4.6` publishes a patch again. Treat the tag as
   the decision it is.
