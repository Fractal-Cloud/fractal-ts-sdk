/**
 * client.ts — the Fractal Cloud API client.
 *
 * Credentials and the API base URL are held ONCE, here, instead of being threaded
 * through every operation. Operations are grouped by the entity they act on, and
 * a Blueprint and a LiveSystem are different entities:
 *
 *   cloud.blueprints.create(fractal)   — register the reusable, ABSTRACT blueprint
 *   cloud.liveSystems.deploy(ls)       — deploy a vendor-resolved instantiation
 *
 * `cloud.boundedContexts` manages the Bounded Contexts that blueprints, Live
 * Systems and environments belong to.
 *
 * These are segregated on purpose. A blueprint references Level-1 Component
 * contracts (`Storage.ObjectStorage`) so it stays satisfiable by any vendor's
 * Offer; only a LiveSystem carries resolved Offer types (`Storage.PaaS.AwsS3`)
 * plus `provider`/`deliveryModel`. Deploying a LiveSystem never publishes a
 * blueprint as a side effect — callers that want both compose the two calls.
 */
import superagent from 'superagent';
import {catalogueComponentType} from './catalogue_component_types';
import type {LiveSystem, PublishableFractal, SerializedComponent} from './core';
import {apiUrl, authHeaders} from './http';
import type {ApiConfig} from './http';
import {send} from './api-error';
import {
  deployLiveSystem,
  destroyLiveSystem,
  liveSystemComponentParameters,
  liveSystemOutputs,
  validateLiveSystem,
} from './service';
import {
  blueprintPath,
  deleteBlueprint,
  getBlueprint,
} from './blueprint/service';
import type {RegisteredBlueprint} from './blueprint/registered_blueprint';
import type {ParameterValidationResult} from './validation/parameter_validation_result';
import type {DeployOptions, LiveSystemState} from './service';
import {
  deployEnvironment,
  getEnvironment,
  getEnvironmentDnsZones,
  listEnvironments,
} from './environment/service';
import {planEnvironments} from './environment/plan';
import type {DeployEnvironmentOptions} from './environment/service';
import type {EnvironmentDeployResult} from './environment/environment_deploy_result';
import type {EnvironmentPlan} from './environment/environment_plan';
import {updateEnvironmentAgents} from './environment/update_agents';
import type {UpdateEnvironmentAgentsOptions} from './environment/update_environment_agents_options';
import type {EnvironmentUpdateResult} from './environment/environment_update_result';
import type {ManagementEnvironmentNode} from './environment/environment';
import type {
  EnvironmentDetails,
  EnvironmentId,
  EnvironmentSummary,
  EnvironmentType,
} from './environment/types';
import type {EnvironmentDnsZones} from './environment/environment_dns_zones';
import {
  createBoundedContext,
  deleteBoundedContext,
  getBoundedContext,
  listBoundedContexts,
} from './bounded_context/service';
import type {BoundedContext} from './bounded_context/bounded_context';
import type {BoundedContextDefinition} from './bounded_context/bounded_context_definition';
import type {BoundedContextOwner} from './bounded_context/bounded_context_owner';

export type FractalCloudClientConfig = ApiConfig;

// ── blueprint body ───────────────────────────────────────────────────────────
// A blueprint component is a CONTRACT: the catalogue's Level-1 Component type
// plus the architect's guardrail parameters, dependencies and links. It carries
// no vendor identity — no `provider`, no `deliveryModel` field, no Offer type.
// The type is the catalogue's own name for the component
// (`BigData.PaaS.DistributedDataProcessing`), because services and offers are
// attached to exactly that string; see catalogue_component_types.ts.
const DELIVERY_MODEL_SEGMENTS = ['IaaS', 'PaaS', 'CaaS', 'SaaS', 'FaaS'];

/** Reject an Offer type reaching the blueprint. An Offer type is 3-part and its
 *  middle segment names a service delivery model, so it is vendor-locked and can
 *  never be re-satisfied by another vendor. */
const assertAbstractComponent = (c: SerializedComponent): void => {
  if (c.component.split('.').some(s => DELIVERY_MODEL_SEGMENTS.includes(s))) {
    throw new Error(
      `Blueprint component '${c.id}' has type '${c.component}', which names a ` +
        'service delivery model and is therefore an Offer type. A blueprint must ' +
        'reference abstract Component contracts only (e.g. Storage.ObjectStorage) ' +
        'so it remains satisfiable by any vendor.',
    );
  }
};

/** Options for {@link FractalCloudClient.blueprints}`.create`. */
export type CreateBlueprintOptions = {
  /** Register the Fractal as private, so it is not offered in the shared
   *  catalogue. Defaults to `false` (publicly listed). */
  isPrivate?: boolean;
};

const blueprintBody = (
  f: PublishableFractal,
  opts: CreateBlueprintOptions,
) => ({
  description:
    f.description ||
    `${f.fractalName} — authored via the Fractal Cloud TypeScript SDK`,
  isPrivate: opts.isPrivate ?? false,
  components: f.blueprint.components.map(c => {
    assertAbstractComponent(c);
    return {
      type: catalogueComponentType(c.component, c.deliveryModel),
      id: c.id,
      displayName: c.displayName,
      parameters: c.parameters,
      dependencies: [...c.dependencies],
      links: c.links.map(l => ({
        componentId: l.componentId,
        settings: l.settings,
      })),
    };
  }),
});

const blueprintUrl = (
  cfg: FractalCloudClientConfig,
  f: PublishableFractal,
): string => apiUrl(cfg, blueprintPath(f));

/** Upsert the blueprint: create it, or update it in place when that version
 *  already exists. Idempotent so re-running a deployment script is safe. */
const createBlueprint = async (
  cfg: FractalCloudClientConfig,
  f: PublishableFractal,
  opts: CreateBlueprintOptions,
): Promise<void> => {
  // Validate before touching the network: a corrupt blueprint must not reach the
  // control plane even as a probe.
  const body = blueprintBody(f, opts);
  const url = blueprintUrl(cfg, f);
  const existing = await send(cfg, () =>
    superagent
      .get(url)
      .ok(res => res.status === 200 || res.status === 404)
      .set(authHeaders(cfg)),
  );
  if (existing.status === 200) {
    await send(cfg, () => superagent.put(url).set(authHeaders(cfg)).send(body));
  } else {
    await send(cfg, () =>
      superagent.post(url).set(authHeaders(cfg)).send(body),
    );
  }
};

// ── client ───────────────────────────────────────────────────────────────────
export type FractalCloudClient = {
  boundedContexts: {
    /**
     * Create a Bounded Context, or update its display name, description and
     * icon when the owner already has one with this short name. Resolves to it
     * as stored; its `qualifiedId` is what an environment's
     * `withResourceGroup` takes.
     */
    create: (definition: BoundedContextDefinition) => Promise<BoundedContext>;
    /** Read one Bounded Context; `null` when the owner has none by that name. */
    get: (
      owner: BoundedContextOwner,
      shortName: string,
    ) => Promise<BoundedContext | null>;
    /** List the owner's Bounded Contexts the caller may see; `[]` when none. */
    list: (owner: BoundedContextOwner) => Promise<BoundedContext[]>;
    /** Delete a Bounded Context. */
    delete: (owner: BoundedContextOwner, shortName: string) => Promise<void>;
  };
  blueprints: {
    /**
     * Register a Fractal's blueprint — its abstract Component contracts.
     *
     * Accepts a base Fractal only. A specialized fractal does not satisfy
     * {@link PublishableFractal}: specialization is application-level intent, and
     * publishing it would bake one application's components and parameters into an
     * artifact meant to be reused by others.
     */
    create: (
      fractal: PublishableFractal,
      opts?: CreateBlueprintOptions,
    ) => Promise<void>;
    /**
     * Read a registered blueprint, by its Fractal or its id string
     * `<ownerType>/<ownerId>/<boundedContext>/<fractal>:<version>`; `null`
     * when that version is not registered.
     */
    get: (
      target: PublishableFractal | string,
    ) => Promise<RegisteredBlueprint | null>;
    /**
     * Delete a registered blueprint version, by its Fractal or its id string.
     * Destroy the Live Systems that instantiate it first. Deleting one that is
     * not registered changes nothing.
     */
    delete: (target: PublishableFractal | string) => Promise<void>;
  };
  liveSystems: {
    /**
     * Deploy (create or update) a LiveSystem. The blueprint it instantiates must
     * already be registered — the API rejects the deployment otherwise. Compose
     * `blueprints.create` before this when you own both.
     *
     * The control plane validates the components' parameters against the
     * contracts of their offers first (see `validate`); a Live System with a
     * blocking issue is refused with a `LiveSystemValidationError` before
     * anything is submitted, and in `wait` mode warnings are logged.
     */
    deploy: (
      ls: LiveSystem,
      opts?: DeployOptions,
    ) => Promise<LiveSystemState | undefined>;
    /**
     * Ask the control plane what deploying this LiveSystem would answer about
     * its component parameters, without changing anything: every component
     * against the contract of its offer. Undefined when the control plane offers
     * no validation.
     */
    validate: (
      ls: LiveSystem,
    ) => Promise<ParameterValidationResult | undefined>;
    /**
     * Read a deployed LiveSystem: its status, fractal id and entity tag (for
     * `deploy(ls, {ifMatch})`), and each component's status, output fields and
     * provider.
     */
    outputs: (target: LiveSystem | string) => Promise<LiveSystemState>;
    /**
     * Read one component's parameters as the Live System holds them now;
     * `null` when the Live System or the component does not exist.
     */
    componentParameters: (
      target: LiveSystem | string,
      componentId: string,
    ) => Promise<Record<string, unknown> | null>;
    /** Destroy a deployed LiveSystem. Its blueprint stays registered. */
    destroy: (ls: LiveSystem) => Promise<void>;
  };
  environments: {
    /**
     * Deploy a management environment tree: the management env and each
     * operational env, their secrets and CI/CD profiles, then cloud-agent
     * initialization.
     *
     * Updating an existing environment merges parameters: only the keys this
     * tree declares are written, every other key the server holds is kept.
     * Resolves to what happened to each cloud agent, skipped ones included.
     */
    deploy: (
      management: ManagementEnvironmentNode,
      opts?: DeployEnvironmentOptions,
    ) => Promise<EnvironmentDeployResult>;
    /**
     * Preview what deploying these trees would create (+), update (~) or leave
     * unchanged (=), read-only; render it with `formatEnvironmentPlan` or
     * `environmentPlanMarkdown`. The order of an environment's agents is not a
     * change.
     */
    plan: (
      trees: ManagementEnvironmentNode | readonly ManagementEnvironmentNode[],
    ) => Promise<EnvironmentPlan>;
    /**
     * Update the cloud agents a management environment tree declares — all of
     * them, or those `only` selects — without re-initializing them: the
     * control plane re-runs each agent's role/permission steps and redeploys
     * it on the latest published version. That is how an existing agent
     * receives a permission granted after it was initialized. Management
     * environment first, then each operational environment. Writes no
     * environment; AWS, Azure and GCP agents only.
     */
    updateAgents: (
      management: ManagementEnvironmentNode,
      opts?: UpdateEnvironmentAgentsOptions,
    ) => Promise<EnvironmentUpdateResult>;
    /** List an owner's environments (summaries: id, name, status, resource
     *  groups, initialized clouds). */
    list: (owner: {
      type: EnvironmentType;
      ownerId: string;
    }) => Promise<EnvironmentSummary[]>;
    /** Read one environment with all of its parameters; `null` if absent. */
    get: (id: EnvironmentId) => Promise<EnvironmentDetails | null>;
    /**
     * Read an environment's DNS zones as its cloud agents realized them: per
     * zone, one result per provider hosting it, with its status, `zoneId`,
     * `nameServers` (NS) and `dsRecords` (DS) — what a registrar needs to
     * delegate the domain. `null` if the environment is absent.
     */
    dnsZones: (id: EnvironmentId) => Promise<EnvironmentDnsZones | null>;
  };
};

/** Build a client bound to one set of credentials (and optionally one API host). */
export const createFractalCloudClient = (
  cfg: FractalCloudClientConfig,
): FractalCloudClient => ({
  boundedContexts: {
    create: definition => createBoundedContext(definition, cfg),
    get: (owner, shortName) => getBoundedContext(owner, shortName, cfg),
    list: owner => listBoundedContexts(owner, cfg),
    delete: (owner, shortName) => deleteBoundedContext(owner, shortName, cfg),
  },
  blueprints: {
    create: (fractal, opts = {}) => createBlueprint(cfg, fractal, opts),
    get: target => getBlueprint(target, cfg),
    delete: target => deleteBlueprint(target, cfg),
  },
  liveSystems: {
    deploy: (ls, opts) => deployLiveSystem(ls, cfg, opts),
    validate: ls => validateLiveSystem(ls, cfg),
    outputs: target => liveSystemOutputs(target, cfg),
    componentParameters: (target, componentId) =>
      liveSystemComponentParameters(target, componentId, cfg),
    destroy: ls => destroyLiveSystem(ls, cfg),
  },
  environments: {
    deploy: (management, opts) => deployEnvironment(management, cfg, opts),
    plan: trees => planEnvironments(trees, cfg),
    updateAgents: (management, opts) =>
      updateEnvironmentAgents(management, cfg, opts),
    list: owner => listEnvironments(owner, cfg),
    get: id => getEnvironment(id, cfg),
    dnsZones: id => getEnvironmentDnsZones(id, cfg),
  },
});
