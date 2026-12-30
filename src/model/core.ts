/**
 * core.ts — the LOCKED Fractal model engine (see docs/fractal-model.md).
 *
 * Shared by every Component factory (src/model/components/*) and Offer catalogue
 * (src/model/offers/*). This is the canonical engine; the catalogue and the
 * model specs (src/model/*.test.ts) build on it.
 *
 * Decisions encoded here:
 *   - Fractal is vendor-agnostic: blueprints reference abstract Components only;
 *     offers come from the open Catalogue at LiveSystem time.
 *   - Offers carry their own vendor config and declare which Component they satisfy.
 *   - Agnostic params are typed `.withXxx()` setters on Component factories;
 *     called at design time they are GUARDRAILS (locked; devs cannot override).
 *   - Specialization is pure transforms with an immutable fluent `.specialize()`.
 *   - A LiveSystem is built EXCLUSIVELY by per-component offer selection
 *     (`select`), with no global provider; mixed vendors are normal.
 */

import {contractConfigProblem} from './offers/contract/contract_config_problem';
import {sameValue, withoutUndefined} from './parameter_value';
import type {ComponentReference} from './component_reference';
import type {OfferContract} from './offers/contract/offer_contract';
import type {NeutralRule} from './neutral_rule';
import type {IncomingLinkRule} from './incoming_link_rule';
import {applyNeutralRules} from './apply_neutral_rules';
import {
  DELIVERY_MODEL_EXEMPT_OFFERS,
  assertDeliveryModelAvailable,
  catalogueComponentOf,
  deliveryModelsOf,
  effectiveDeliveryModel,
} from './catalogue_component_types';
import type {OfferTypeName} from './offer_type_name';
import {registerOfferType} from './offer_type_registry';
import {
  deliveryModelOfOfferType,
  offerTypeProblem,
} from './offer_type_problems';
import {liveSystemProblems} from './live_system_problems';
import {
  catalogueTypeForNode,
  dependencyProblem,
  linkProblem,
} from './catalogue_constraints';
import {LiveSystemStructureError} from './validation/live_system_structure_error';
import {isRouteSettings, mergeRouteSettings} from './route_link_merge';
import type {EnvironmentSecretsSelection} from './offers/environment_secrets_selection';
import {
  ENVIRONMENT_SECRET_SHORT_NAMES_KEY,
  environmentSecretShortNames,
} from './offers/environment_secret_short_names';

// ── Catalogue value types ────────────────────────────────────────────────────
// Vendors only. `CaaS`/`SaaS` are NOT vendors — they are delivery models below.
// `provider` is optional on an Offer: cloud/platform offers name their vendor;
// vendor-neutral self-hosted offers (e.g. generic Kafka/Prometheus on any
// cluster) omit it and are identified by `deliveryModel` + `offerType`.
export type Provider =
  | 'AWS'
  | 'Azure'
  | 'GCP'
  | 'OCI'
  | 'Hetzner'
  | 'Aruba'
  | 'RedHat'
  | 'VMware'
  | 'FractalCloud'
  | 'WIIT';
export type DeliveryModel = 'IaaS' | 'PaaS' | 'CaaS' | 'SaaS' | 'FaaS';

// ── Offers (Catalogue, Level 3) ──────────────────────────────────────────────
/**
 * A runtime relationship to another component, on the agent wire contract:
 * `{componentId, settings}`. The agent resolves the target by `componentId` and
 * reads `settings` (e.g. fromPort/protocol for traffic rules; empty for security
 * group / network-policy membership).
 */
export type ComponentLink = {
  componentId: string;
  settings: Record<string, unknown>;
};
/** A child component added under a parent via an application operation (e.g. a
 *  database under a DBMS). The parent offer's `instantiate` emits a live
 *  component for each child IN ITS OWN VENDOR FAMILY — children are not
 *  independently offer-selected; swapping the parent offer swaps the family. */
export type ChildContext = {
  id: string;
  displayName: string;
  parameters: Record<string, unknown>;
  /**
   * Names of this child's LOCKED guardrail parameters, carried for the same
   * reason `InstantiationContext.locked` is: an offer emitting a child cannot
   * otherwise tell an architect's design-time guardrail from a dev-open value,
   * so it cannot detect that a vendor key it is about to emit contradicts one.
   * `ContainerPlatform` offers use it to refuse a workload whose locked image
   * is being overridden by a dev-open `containerImage`.
   *
   * OPTIONAL for the same additive reason — read it as `child.locked ?? []`.
   */
  locked?: readonly string[];
  dependencies: readonly string[];
  /**
   * Offer type selected for each dependency id in `dependencies`, when
   * instantiated through `toLiveSystem`. Allows an offer emitting sub-components
   * (such as `EcsService` emitting `<id>-task`) to wire a parent dependency of
   * a specific offer type without leaking unrelated blueprint parents.
   *
   * OPTIONAL so callers constructing a context directly (e.g. unit tests)
   * need not supply it. Read as `ctx.dependencyOfferTypes?.[depId]`.
   */
  dependencyOfferTypes?: Readonly<Record<string, string>>;
  links: readonly ComponentLink[];
};
export type InstantiationContext = {
  id: string;
  displayName: string;
  parameters: Record<string, unknown>;
  /**
   * Names of the neutral parameters that are LOCKED guardrails on this component
   * (set at design time via `guardrail()` / a `withXxx()` setter). `parameters`
   * alone cannot tell a guardrail from a dev-open value, so an offer that would
   * otherwise emit a vendor key contradicting a locked neutral one has no way to
   * detect the conflict. `AzureServiceBus` uses this to let a locked `tier`
   * decide the namespace SKU instead of silently shipping both.
   *
   * OPTIONAL so that adding it is strictly additive for a caller who CONSTRUCTS a
   * context — e.g. a unit test exercising a custom offer's `instantiate`. Read it
   * as `ctx.locked ?? []`.
   */
  locked?: readonly string[];
  dependencies: readonly string[];
  /**
   * Offer type selected for each dependency id in `dependencies`, when
   * instantiated through `toLiveSystem`. Allows an offer emitting sub-components
   * (such as `EcsService` emitting `<id>-task`) to wire a parent dependency of
   * a specific offer type without leaking unrelated blueprint parents.
   *
   * OPTIONAL so callers constructing a context directly (e.g. unit tests)
   * need not supply it. Read as `ctx.dependencyOfferTypes?.[depId]`.
   */
  dependencyOfferTypes?: Readonly<Record<string, string>>;
  links: readonly ComponentLink[];
  /** Child components the application added under this component. */
  children: readonly ChildContext[];
};
export type LiveSystemComponent = {
  id: string;
  displayName: string; // human-readable name; required by the control plane
  type: string; // 3-part offer type
  provider?: Provider; // absent for vendor-neutral self-hosted offers
  deliveryModel: DeliveryModel;
  /**
   * Present only on a slot filled with `referenceTo(...)`: the component of
   * another Live System this one stands in for. Such a component carries no
   * parameters, dependencies or links of its own.
   */
  reference?: ComponentReference;
  parameters: Record<string, unknown>;
  dependencies: readonly string[];
  links: readonly ComponentLink[];
};
export type Offer<C extends string = string, Cfg = unknown> = {
  readonly satisfies: C; // the Component (Level 1) it satisfies
  readonly offerType: string;
  readonly provider?: Provider; // absent for vendor-neutral self-hosted offers
  readonly deliveryModel: DeliveryModel;
  readonly config: Cfg; // VENDOR KNOBS live here, and only here
  /**
   * The parameter contract the offer's agent publishes, when one is published:
   * the source of the offer type, its config keys and every vendor key it emits
   * (see docs/offer-contracts.md). Absent only for offers whose agent publishes
   * no contract yet.
   */
  readonly contract?: OfferContract;
  readonly instantiate: (ctx: InstantiationContext) => LiveSystemComponent[];
  /**
   * Optional cross-component invariant, run by `toLiveSystem` once EVERY component
   * has been emitted. `instantiate` sees only its own component, so an offer cannot
   * otherwise detect that the Live System it is part of is unbuildable — e.g. a
   * Service Bus namespace on a SKU that cannot host the topics depending on it.
   * Throw to refuse the Live System; the message reaches the caller unchanged.
   */
  readonly validate?: (
    self: LiveSystemComponent,
    all: readonly LiveSystemComponent[],
  ) => void;
  /**
   * Optional: what this offer's agent reads from the links other components
   * make to its component (see `IncomingLinkRule`). Absent, incoming links reach
   * the agent as the blueprint wrote them.
   */
  readonly incomingLinks?: IncomingLinkRule;
};

/**
 * Build an offer constructor (pure). Default instantiate merges neutral params +
 * vendor config.
 *
 * An offer whose agent publishes a parameter contract names it as `contract`
 * (a generated constant from `offers/generated/`) instead of spelling
 * `offerType`: the type then comes from the contract, as do the config keys
 * (`ContractConfig`). The constructor carries `offerType` and `contract`, so
 * both can be read without choosing a config.
 *
 * `neutral` gives every neutral parameter of the satisfied component that the
 * contract does not declare a rule: translate it to the contract keys the
 * agent reads, or refuse it (`offers/neutral_rules.ts`). The rules run before
 * `instantiate`, on the component's own parameters.
 *
 * An offer whose contract can access environment secrets also gets
 * `withEnvironmentSecrets` (see `EnvironmentSecretsSelection`).
 */
export const defineOffer = <C extends string, Cfg>(
  spec: {
    satisfies: C;
    provider?: Provider;
    deliveryModel: DeliveryModel;
    neutral?: Readonly<Record<string, NeutralRule>>;
    instantiate?: (
      ctx: InstantiationContext,
      config: Cfg,
    ) => LiveSystemComponent[];
    validate?: (
      self: LiveSystemComponent,
      all: readonly LiveSystemComponent[],
      config: Cfg,
    ) => void;
    /**
     * The settings this offer's agent reads from each link made to its
     * component, or a refusal (see `IncomingLinkRule`).
     */
    incomingLinks?: (
      settings: Readonly<Record<string, unknown>>,
      link: {from: LiveSystemComponent; target: LiveSystemComponent},
      config: Cfg,
    ) => Record<string, unknown>;
  } & (
    | {offerType: OfferTypeName; contract?: undefined}
    | {contract: OfferContract; offerType?: undefined}
  ),
) => {
  const offerType: string = spec.contract
    ? spec.contract.offerType
    : (spec.offerType as string);
  assertDefinableOfferType(offerType, spec.deliveryModel);
  registerOfferType(offerType, spec.satisfies, spec.provider);
  // The selection is checked however it arrives, through
  // withEnvironmentSecrets or as the raw config key.
  const selectionFor = (shortNames: unknown): string[] => {
    if (spec.contract?.canAccessSecrets !== true) {
      throw new Error(
        `${offerType} cannot access environment secrets: its contract ` +
          `publishes no canAccessSecrets, so ${ENVIRONMENT_SECRET_SHORT_NAMES_KEY} ` +
          'cannot be set.',
      );
    }
    return environmentSecretShortNames(offerType, shortNames);
  };
  const construct = (
    config: Cfg,
  ): Offer<C, Cfg> & EnvironmentSecretsSelection<C, Cfg> => {
    const selected = (config as Record<string, unknown> | undefined)?.[
      ENVIRONMENT_SECRET_SHORT_NAMES_KEY
    ];
    if (selected !== undefined) {
      selectionFor(selected);
    }
    // Only on an offer whose contract can access secrets, as its type says.
    if (spec.contract?.canAccessSecrets !== true) {
      return constructOffer(config) as Offer<C, Cfg> &
        EnvironmentSecretsSelection<C, Cfg>;
    }
    return {
      ...constructOffer(config),
      withEnvironmentSecrets: (shortNames: readonly string[]) =>
        construct({
          ...(config as Record<string, unknown>),
          [ENVIRONMENT_SECRET_SHORT_NAMES_KEY]: selectionFor(shortNames),
        } as Cfg),
    } as Offer<C, Cfg> & EnvironmentSecretsSelection<C, Cfg>;
  };
  const constructOffer = (config: Cfg): Offer<C, Cfg> => ({
    satisfies: spec.satisfies,
    offerType,
    provider: spec.provider,
    deliveryModel: spec.deliveryModel,
    config,
    contract: spec.contract,
    // Only on an offer that declares one, so every other offer keeps its shape.
    ...(spec.incomingLinks === undefined
      ? {}
      : {incomingLinks: bindIncomingLinks(spec.incomingLinks, config)}),
    // Value constraints come from the agent's published contract: every
    // parameter emitted for the offer's own type is checked against it, then
    // the offer's own structural rules run.
    validate:
      spec.contract !== undefined || spec.validate !== undefined
        ? (self, all) => {
            const contract = spec.contract;
            if (
              contract !== undefined &&
              self.type === contract.offerType &&
              self.reference === undefined
            ) {
              const problem = contractConfigProblem(contract, self.parameters);
              if (problem !== undefined) {
                throw new Error(`Live component '${self.id}': ${problem}.`);
              }
            }
            // The config as written, not instantiate's cleaned view: an
            // offer's refusals judge what the caller passed.
            spec.validate?.(self, all, config);
          }
        : undefined,
    instantiate: raw => {
      // A config key that sets nothing (undefined, or `{cpu: undefined}`) is not
      // set: spread as an own property it would replace the parameter, locked or
      // open, without a word. A literal `{}` is a value and is sent.
      const cfg = withoutUndefined(config);
      const ctx: InstantiationContext = spec.neutral
        ? {
            ...raw,
            parameters: applyNeutralRules({
              offerType,
              componentId: raw.id,
              parameters: raw.parameters,
              locked: raw.locked ?? [],
              config: cfg,
              rules: spec.neutral,
            }),
          }
        : raw;
      refuseConfigOverLockedGuardrail(offerType, ctx, cfg);
      const emitted = spec.instantiate
        ? spec.instantiate(ctx, cfg)
        : [
            {
              id: ctx.id,
              displayName: ctx.displayName,
              type: offerType,
              provider: spec.provider,
              deliveryModel: spec.deliveryModel,
              parameters: {
                ...ctx.parameters,
                ...(cfg as Record<string, unknown>),
              },
              dependencies: ctx.dependencies,
              links: ctx.links,
            },
          ];
      // A secret selection a custom `instantiate` drops would deploy a
      // component without the access it was given, silently.
      const selected = (cfg as Record<string, unknown> | undefined)?.[
        ENVIRONMENT_SECRET_SHORT_NAMES_KEY
      ];
      if (
        selected !== undefined &&
        !emitted.some(c =>
          Object.hasOwn(c.parameters, ENVIRONMENT_SECRET_SHORT_NAMES_KEY),
        )
      ) {
        throw new Error(
          `Offer '${offerType}' selected for '${raw.id}' emits no component ` +
            `carrying its ${ENVIRONMENT_SECRET_SHORT_NAMES_KEY}.`,
        );
      }
      return emitted;
    },
  });
  return Object.assign(construct, {
    offerType,
    contract: spec.contract,
    satisfies: spec.satisfies,
    neutral: spec.neutral,
  });
};

/**
 * Refuse, when an offer is defined, an offer type no agent could dispatch on:
 * a catalogue component type in its place (an offer of its own would be
 * stored, and never claimed), a type that is not
 * `<Domain>.<DeliveryModel>.<Name>`, or one whose middle segment is not the
 * offer's own delivery model. A type the SDK knows nothing else about is the
 * documented extension and is accepted.
 */
const assertDefinableOfferType = (
  offerType: string,
  deliveryModel: DeliveryModel,
): void => {
  const named = deliveryModelOfOfferType(offerType);
  if (named === undefined || catalogueComponentOf(offerType) !== undefined) {
    throw new Error(`Cannot define an offer on ${offerTypeProblem(offerType)}`);
  }
  if (named !== deliveryModel) {
    throw new Error(
      `Cannot define an offer on '${offerType}' with deliveryModel ` +
        `'${deliveryModel}': its type names ${named} as its delivery model, and ` +
        'the agent dispatches on that segment. Make the two agree.',
    );
  }
};

/** An offer's incoming-link rule, bound to the config the offer was built with. */
const bindIncomingLinks =
  <Cfg>(
    rule: (
      settings: Readonly<Record<string, unknown>>,
      link: {from: LiveSystemComponent; target: LiveSystemComponent},
      config: Cfg,
    ) => Record<string, unknown>,
    config: Cfg,
  ): IncomingLinkRule =>
  (settings, from, target) =>
    rule(settings, {from, target}, config);

/**
 * Offer config is spread over the component's parameters, so a config key named
 * like a locked guardrail would replace the locked value without the lock
 * noticing. Refused, unless it sets the locked value itself. Checked after the
 * neutral rules: a locked neutral key they consumed is no longer a parameter,
 * and a vendor key of the same name (`encryption`) does not replace it.
 */
const refuseConfigOverLockedGuardrail = (
  offerType: string,
  raw: InstantiationContext,
  config: unknown,
): void => {
  const cfg = (config ?? {}) as Record<string, unknown>;
  for (const key of raw.locked ?? []) {
    if (
      Object.hasOwn(raw.parameters, key) &&
      Object.hasOwn(cfg, key) &&
      !sameValue(cfg[key], raw.parameters[key])
    ) {
      throw new Error(
        `Parameter '${key}' on '${raw.id}' is a locked guardrail, and the ` +
          `${offerType} offer config sets '${key}' to another value. Setting it ` +
          'would override the locked value without the lock noticing. Remove ' +
          `the '${key}' config override, or drop the guardrail if the value is ` +
          'meant to be dev-open.',
      );
    }
  }
};

// ── Component node (immutable) ───────────────────────────────────────────────
export type NodeState = {
  readonly id: string;
  readonly component: string; // Level-1 Component tag, e.g. 'Storage.ObjectStorage'
  readonly displayName?: string; // human-readable name; defaults to id when unset
  /** The service delivery model the author chose; unset = the component's
   *  default (see catalogue_component_types.ts). An offer of another model is
   *  refused for this component. */
  readonly deliveryModel?: DeliveryModel;
  readonly parameters: Readonly<Record<string, unknown>>;
  readonly locked: ReadonlySet<string>;
  readonly dependencies: readonly string[];
};
/**
 * A blueprint component node. `Id` and `Component` literals are phantom types
 * (never present at runtime) so `toLiveSystem({select})` is type-checked: each
 * component id maps to the Component it requires, and the selected offer must
 * satisfy that Component.
 */
export type ComponentNode<
  Id extends string = string,
  Component extends string = string,
> = {
  readonly state: NodeState;
  readonly __id?: Id;
  readonly __component?: Component;
};
export type AnyNode = ComponentNode;

/** Authoring primitive: create a fresh node for a Component factory. */
export const newNode = (
  id: string,
  component: string,
  displayName?: string,
  deliveryModel?: DeliveryModel,
): NodeState => {
  if (deliveryModel !== undefined) {
    assertDeliveryModelAvailable(component, deliveryModel);
  }
  return {
    id,
    component,
    displayName,
    deliveryModel,
    parameters: {},
    locked: new Set(),
    dependencies: [],
  };
};
/** Authoring primitive: set a neutral param AND lock it (guardrail, design time). */
export const guardrail = (
  s: NodeState,
  key: string,
  value: unknown,
): NodeState => ({
  ...s,
  parameters: {...s.parameters, [key]: value},
  locked: new Set([...s.locked, key]),
});
/**
 * Authoring primitive: set a neutral param WITHOUT locking it — a design-time
 * default an operation may still change (`slot.set`). For values that depend
 * on where a Live System runs rather than on the design, such as the
 * environment DNS zones a component asks access to.
 */
export const openDefault = (
  s: NodeState,
  key: string,
  value: unknown,
): NodeState => ({
  ...s,
  parameters: {...s.parameters, [key]: value},
});
/**
 * Authoring primitive: declare a structural dependency on another node.
 *
 * A dependency means "I cannot exist without this component": it orders
 * reconciliation and carries no settings. Declaring the same dependency again
 * is a no-op (the first position is kept), and a dependency on the node itself
 * is rejected, since it is meaningless.
 */
export const addDependency = (s: NodeState, depId: string): NodeState => {
  if (depId === s.id) {
    throw new Error(
      `Component '${s.id}' cannot depend on itself: a dependency names another ` +
        'component this one cannot exist without.',
    );
  }
  if (s.dependencies.includes(depId)) {
    return s;
  }
  return {...s, dependencies: [...s.dependencies, depId]};
};

// ── Fractal state + transforms ───────────────────────────────────────────────
/** A link authored in the blueprint: source component → target component + settings. */
type LinkRecord = {
  sourceId: string;
  targetId: string;
  settings: Record<string, unknown>;
};
type FractalState = {
  readonly fractalId: string;
  readonly fractalName: string;
  readonly version: Version;
  readonly boundedContext: OwnerRef;
  readonly nodes: Readonly<Record<string, NodeState>>;
  readonly order: readonly string[];
  readonly links: readonly LinkRecord[];
  /** Child component nodes added via operations, keyed by parent component id. */
  readonly children: Readonly<Record<string, readonly NodeState[]>>;
};
/** Collect the links a component is the source of, in wire shape. */
const linksFor = (st: FractalState, sourceId: string): ComponentLink[] =>
  st.links
    .filter(l => l.sourceId === sourceId)
    .map(l => ({componentId: l.targetId, settings: l.settings}));
type Transform = (st: FractalState) => FractalState;

const ensureUnlocked = (node: NodeState, key: string) => {
  if (node.locked.has(key)) {
    throw new Error(
      `Parameter '${key}' on '${node.id}' is a locked guardrail and cannot be changed.`,
    );
  }
};
const setOpen = (
  st: FractalState,
  id: string,
  key: string,
  value: unknown,
): FractalState => {
  const node = st.nodes[id];
  ensureUnlocked(node, key);
  return {
    ...st,
    nodes: {
      ...st.nodes,
      [id]: {...node, parameters: {...node.parameters, [key]: value}},
    },
  };
};
const appendOpen = (
  st: FractalState,
  id: string,
  key: string,
  value: unknown,
): FractalState => {
  const node = st.nodes[id];
  ensureUnlocked(node, key);
  const prev = (node.parameters[key] as unknown[] | undefined) ?? [];
  return {
    ...st,
    nodes: {
      ...st.nodes,
      [id]: {
        ...node,
        parameters: {...node.parameters, [key]: [...prev, value]},
      },
    },
  };
};

/** Dev-facing handle exposed to the `operations` author; produces pure transforms. */
export type SlotOps = {
  /** The blueprint component id this handle drives (usable as a link endpoint). */
  readonly id: string;
  set: (key: string, value: unknown) => Transform;
  append: (key: string, value: unknown) => Transform;
  /**
   * Add a child component under this component (e.g. a database under a DBMS).
   * The child is emitted by the PARENT's selected offer, in the parent's vendor
   * family — no separate offer selection. Swapping the parent offer swaps the
   * child's family too. The child depends on this parent.
   */
  addChild: (child: AnyNode) => Transform;
};
/**
 * A link endpoint an operation may reference: either a node it just created
 * (e.g. a child component) or an existing blueprint slot handle.
 */
export type LinkEndpoint = AnyNode | SlotOps;
const endpointId = (e: LinkEndpoint): string =>
  'state' in e ? e.state.id : e.id;
/**
 * The second argument passed to the `operations` author. Exposes link authoring
 * to the Fractal Interface: an operation may declare a runtime link between two
 * components (e.g. a workload it added → the database it added). Links stay a
 * Fractal-level concern — only the architect-authored operation can create them —
 * which is why link authoring lives here and not on the consuming dev's surface.
 */
export type OperationContext = {
  link: (
    source: LinkEndpoint,
    target: LinkEndpoint,
    settings?: Record<string, unknown>,
  ) => Transform;
};
const findNodeInState = (st: FractalState, id: string): NodeState | undefined =>
  st.nodes[id] ??
  Object.values(st.children)
    .flat()
    .find(c => c.id === id);

const assertLinkAllowed = (source: NodeState, target: NodeState): void => {
  const problem = linkProblem({
    sourceId: source.id,
    sourceType: catalogueTypeForNode(source.component, source.deliveryModel),
    targetId: target.id,
    targetType: catalogueTypeForNode(target.component, target.deliveryModel),
  });
  if (problem !== undefined) {
    throw new Error(problem);
  }
};

const addChild = (
  st: FractalState,
  parentId: string,
  child: NodeState,
): FractalState => ({
  ...st,
  children: {
    ...st.children,
    [parentId]: [...(st.children[parentId] ?? []), child],
  },
});
const slotOps = (id: string): SlotOps => ({
  id,
  set: (k, v) => st => setOpen(st, id, k, v),
  append: (k, v) => st => appendOpen(st, id, k, v),
  addChild: child => st => addChild(st, id, child.state),
});
/**
 * Append a runtime link record (used by both bp.link and operation-authored
 * links). Gateway route declarations from one source to one target merge into
 * the existing link instead (see route_link_merge.ts): the control plane keeps
 * one link per source and target.
 */
const withLink = (
  links: readonly LinkRecord[],
  sourceId: string,
  targetId: string,
  settings: Record<string, unknown>,
): LinkRecord[] => {
  const i = isRouteSettings(settings)
    ? links.findIndex(
        l =>
          l.sourceId === sourceId &&
          l.targetId === targetId &&
          isRouteSettings(l.settings),
      )
    : -1;
  if (i < 0) {
    return [...links, {sourceId, targetId, settings}];
  }
  const merged = mergeRouteSettings(
    sourceId,
    targetId,
    links[i].settings,
    settings,
  );
  return links.map((l, j) => (j === i ? {...l, settings: merged} : l));
};
const addLink = (
  st: FractalState,
  sourceId: string,
  targetId: string,
  settings: Record<string, unknown>,
): FractalState => {
  const source = findNodeInState(st, sourceId);
  const target = findNodeInState(st, targetId);
  if (source !== undefined && target !== undefined) {
    assertLinkAllowed(source, target);
  }
  return {
    ...st,
    links: withLink(st.links, sourceId, targetId, settings),
  };
};
/** Collect a parent's child components in instantiation-context shape. */
const childrenFor = (st: FractalState, parentId: string): ChildContext[] =>
  (st.children[parentId] ?? []).map(c => ({
    id: c.id,
    displayName: c.displayName ?? c.id,
    parameters: {...c.parameters},
    locked: [...c.locked],
    dependencies: [...c.dependencies, parentId],
    links: linksFor(st, c.id),
  }));

// ── Serialization + LiveSystem ───────────────────────────────────────────────
export type SerializedComponent = {
  id: string;
  displayName: string;
  component: string;
  /** The delivery model the author chose; absent = the component's default. */
  deliveryModel?: DeliveryModel;
  parameters: Record<string, unknown>;
  locked: string[];
  dependencies: string[];
  links: ComponentLink[];
};
export type Blueprint = {fractalId: string; components: SerializedComponent[]};
/** Owner-scoped reference (Bounded Context / Environment). Fields optional so
 *  non-deploying tests can omit owner identity; deploy validates them. */
export type OwnerRef = {ownerType?: string; ownerId?: string; name?: string};
export type Version = {major: number; minor: number; patch: number};
export type LiveSystem = {
  name: string;
  fractalId: string;
  fractalName: string;
  version: Version;
  boundedContext: OwnerRef;
  environment: OwnerRef;
  components: LiveSystemComponent[];
};
export type ToLiveSystemArgs = {
  name: string;
  environment: OwnerRef;
  /** Per-component offer selection. Key = component id. */
  select: Record<string, Offer>;
};

const serialize = (st: FractalState): Blueprint => ({
  fractalId: st.fractalId,
  components: st.order.map(id => {
    const n = st.nodes[id];
    return {
      id,
      displayName: n.displayName ?? id,
      component: n.component,
      ...(n.deliveryModel === undefined
        ? {}
        : {deliveryModel: n.deliveryModel}),
      parameters: {...n.parameters},
      locked: [...n.locked],
      dependencies: [...n.dependencies],
      links: linksFor(st, id),
    };
  }),
});

/**
 * The components with every link's settings as its target's offer receives
 * them (`Offer.incomingLinks`). A link whose target has no rule, or is not in
 * this Live System, keeps its settings; a component none of whose links
 * changed is returned as it was.
 */
/**
 * Why `offer` cannot be selected for `node`, or `undefined` when it can. An
 * offer's delivery model must be the component's: the catalogue keeps one
 * component per model, each with its own offers, so a CaaS offer on a PaaS
 * component would never be listed under it. A component the catalogue does not
 * know (`Unmanaged`) and the exempt offers are not checked.
 */
const deliveryModelMismatch = (
  node: NodeState,
  offer: Offer<string, unknown>,
): string | undefined => {
  const expected = effectiveDeliveryModel(node.component, node.deliveryModel);
  if (expected === undefined) {
    return undefined;
  }
  if (DELIVERY_MODEL_EXEMPT_OFFERS.has(offer.offerType)) {
    // An exempt offer is filed by the catalogue under the component's default
    // model, whatever its own model is. Any other model on the component would
    // publish it where the offer is not listed, even when the two models agree.
    const home = effectiveDeliveryModel(node.component);
    return expected === home
      ? undefined
      : `Offer '${offer.offerType}' belongs under the ${home} ${node.component} ` +
          `component in the catalogue, but component '${node.id}' is authored as ` +
          `${expected}. Leave deliveryModel unset`;
  }
  if (offer.deliveryModel === expected) {
    return undefined;
  }
  const stated =
    node.deliveryModel === undefined
      ? `${expected} by default`
      : `${expected} as authored`;
  const fix = deliveryModelsOf(node.component).includes(offer.deliveryModel)
    ? `Author the component with deliveryModel: '${offer.deliveryModel}', or select a ${expected} offer.`
    : `Select a ${expected} offer.`;
  return (
    `Offer '${offer.offerType}' is ${offer.deliveryModel} but component ` +
    `'${node.id}' (${node.component}) is ${stated}. ${fix}`
  );
};

const withIncomingLinkRules = (
  components: readonly LiveSystemComponent[],
  emittedBy: ReadonlyMap<string, Offer<string, unknown>>,
): LiveSystemComponent[] => {
  const byId = new Map(components.map(c => [c.id, c]));
  return components.map(from => {
    let changed = false;
    const links = from.links.map(link => {
      const rule = emittedBy.get(link.componentId)?.incomingLinks;
      const target = byId.get(link.componentId);
      if (rule === undefined || target === undefined) {
        return link;
      }
      changed = true;
      return {...link, settings: rule(link.settings, from, target)};
    });
    return changed ? {...from, links} : from;
  });
};

const toLiveSystem = (st: FractalState, args: ToLiveSystemArgs): LiveSystem => {
  // Reject unknown selection keys (e.g. a typo'd component id) — selection must
  // map exactly to the blueprint's top-level components. Child components are
  // emitted by their parent's offer and are NOT selected here.
  const validIds = new Set(st.order);
  for (const key of Object.keys(args.select)) {
    if (!validIds.has(key)) {
      throw new Error(
        `Selection key '${key}' does not match any component in the fractal. ` +
          `Valid components: ${st.order.join(', ')}.`,
      );
    }
  }

  const emittedComponents: LiveSystemComponent[] = [];
  // The offer that emitted each component (a child is its parent's offer's).
  const emittedBy = new Map<string, Offer<string, unknown>>();
  for (const id of st.order) {
    const node = st.nodes[id];
    const offer = args.select[id];
    if (!offer) {
      throw new Error(`Missing offer selection for component '${id}'.`);
    }
    if (offer.satisfies !== node.component) {
      throw new Error(
        `Offer '${offer.offerType}' does not satisfy component '${node.component}' (selected for '${id}').`,
      );
    }
    const modelMismatch = deliveryModelMismatch(node, offer);
    if (modelMismatch) {
      throw new Error(`${modelMismatch} (selected for '${id}').`);
    }
    // The selected offer emits the component plus a live component for each
    // app-added child (in the offer's own vendor family).
    const children = childrenFor(st, id);
    const dependencyOfferTypes: Record<string, string> = {};
    for (const depId of node.dependencies) {
      const selected = args.select[depId];
      if (selected !== undefined) {
        dependencyOfferTypes[depId] = selected.offerType;
      }
    }
    const emitted = offer.instantiate({
      id,
      displayName: node.displayName ?? id,
      parameters: {...node.parameters},
      locked: [...node.locked],
      dependencies: node.dependencies,
      dependencyOfferTypes,
      links: linksFor(st, id),
      children,
    });
    // Guard against silent child-drop: if the application added children under
    // this component, the selected offer MUST emit a live component for each.
    if (children.length > 0) {
      const emittedIds = new Set(emitted.map(c => c.id));
      const dropped = children.filter(c => !emittedIds.has(c.id));
      if (dropped.length > 0) {
        throw new Error(
          `Offer '${offer.offerType}' selected for '${id}' does not emit its child ` +
            `component(s) [${dropped.map(c => c.id).join(', ')}]. The selected offer ` +
            'must support child components (e.g. databases added via an operation).',
        );
      }
    }
    emittedComponents.push(...emitted);
    for (const component of emitted) {
      emittedBy.set(component.id, offer);
    }
  }
  // Each link reaches its target's agent in the settings that agent reads: the
  // target's offer translates (or refuses) what the blueprint wrote.
  const components = withIncomingLinkRules(emittedComponents, emittedBy);
  // Cross-component invariants run only once every component exists, so an offer
  // can refuse a Live System that is unbuildable as a whole even though its own
  // component is well-formed in isolation.
  for (const component of components) {
    emittedBy.get(component.id)?.validate?.(component, components);
  }
  const liveSystem: LiveSystem = {
    name: args.name,
    fractalId: st.fractalId,
    fractalName: st.fractalName,
    version: st.version,
    boundedContext: st.boundedContext,
    environment: args.environment,
    components,
  };
  // An offer's own `instantiate` decides the components it emits, so a typed
  // selection alone does not guarantee each names a type an agent claims.
  const problems = liveSystemProblems(liveSystem);
  if (problems.length > 0) {
    throw new LiveSystemStructureError(args.name, problems);
  }
  return liveSystem;
};

// ── Type-safe per-component offer selection ──────────────────────────────────
type UnionToIntersection<U> = (
  U extends unknown ? (k: U) => void : never
) extends (k: infer I) => void
  ? I
  : never;
/** From the blueprint slots, derive `{ [componentId]: ComponentTag }`. */
type IdToComponent<Slots> = UnionToIntersection<
  {
    [K in keyof Slots]: Slots[K] extends ComponentNode<
      infer Id,
      infer Component
    >
      ? {[P in Id]: Component}
      : never;
  }[keyof Slots]
>;
/** Each component id requires an offer that satisfies that id's Component. */
export type Selection<Slots> = {
  [Id in keyof IdToComponent<Slots>]: Offer<IdToComponent<Slots>[Id] & string>;
};
export type TypedToLiveSystemArgs<Slots> = {
  name: string;
  environment: OwnerRef;
  select: Selection<Slots>;
};

// ── Fluent specialization (immutable sugar over pure transforms) ─────────────
type OpFactories = Record<string, (...args: never[]) => Transform>;
type Specialized<Slots, Ops extends OpFactories> = {
  [K in keyof Ops]: (...args: Parameters<Ops[K]>) => Specialized<Slots, Ops>;
} & {
  readonly value: FractalState;
  readonly blueprint: Blueprint;
  toLiveSystem: (args: TypedToLiveSystemArgs<Slots>) => LiveSystem;
};

const fluent = <Slots, Ops extends OpFactories>(
  ops: Ops,
  st: FractalState,
): Specialized<Slots, Ops> => {
  const api = {
    value: st,
    blueprint: serialize(st),
    toLiveSystem: (args: TypedToLiveSystemArgs<Slots>) =>
      toLiveSystem(st, args as unknown as ToLiveSystemArgs),
  } as Record<string, unknown>;
  for (const k of Object.keys(ops)) {
    api[k] = (...args: never[]) => fluent<Slots, Ops>(ops, ops[k](...args)(st));
  }
  return api as Specialized<Slots, Ops>;
};

// ── createFractal ────────────────────────────────────────────────────────────
/**
 * The registrable identity of a Fractal: its owner-scoped coordinates plus the
 * ABSTRACT component contracts of its blueprint.
 *
 * A specialized fractal deliberately does NOT satisfy this shape. Specialization
 * is application-level intent — operation-added child components and dev-set
 * parameters — while a blueprint is the architect's reusable artifact. Registering
 * a specialization would bake one application's choices into every future reuse,
 * so only a base Fractal can be published.
 */
export type PublishableFractal = {
  readonly fractalName: string;
  readonly version: Version;
  readonly boundedContext: OwnerRef;
  readonly description: string;
  readonly blueprint: Blueprint;
};

export type Fractal<Slots, Ops extends OpFactories> = PublishableFractal & {
  readonly fractalId: string;
  readonly ops: Ops;
  specialize: () => Specialized<Slots, Ops>;
  toLiveSystem: (args: TypedToLiveSystemArgs<Slots>) => LiveSystem;
};

export function createFractal<
  Slots extends Record<string, AnyNode>,
  Ops extends OpFactories,
>(def: {
  id: string;
  version: Version;
  boundedContextId: OwnerRef;
  description?: string;
  blueprint: (bp: {
    add: <N extends AnyNode>(n: N) => N;
    /**
     * Declare a runtime link: `source` links to `target` with optional settings
     * (e.g. {fromPort, protocol} for a traffic rule; empty for security-group /
     * network-policy membership). Blueprint owns all links — see docs/fractal-model.md.
     */
    link: (
      source: AnyNode,
      target: AnyNode,
      settings?: Record<string, unknown>,
    ) => void;
  }) => Slots;
  operations?: (
    slots: {[K in keyof Slots]: SlotOps},
    ctx: OperationContext,
  ) => Ops;
}): Fractal<Slots, Ops> {
  const order: string[] = [];
  const addedNodes: Record<string, NodeState> = {};
  let linkRecords: LinkRecord[] = [];
  const bp = {
    add: <N extends AnyNode>(n: N): N => {
      order.push(n.state.id);
      addedNodes[n.state.id] = n.state;
      return n;
    },
    link: (
      source: AnyNode,
      target: AnyNode,
      settings: Record<string, unknown> = {},
    ): void => {
      assertLinkAllowed(source.state, target.state);
      linkRecords = withLink(
        linkRecords,
        source.state.id,
        target.state.id,
        settings,
      );
    },
  };
  const slots = def.blueprint(bp);

  const nodes: Record<string, NodeState> = {};
  const slotToId: Record<string, string> = {};
  for (const key of Object.keys(slots)) {
    const node = (slots as Record<string, AnyNode>)[key];
    nodes[node.state.id] = node.state;
    slotToId[key] = node.state.id;
  }

  const allNodes = {...addedNodes, ...nodes};
  for (const node of Object.values(allNodes)) {
    const sourceType = catalogueTypeForNode(node.component, node.deliveryModel);
    for (const depId of node.dependencies) {
      const parent = allNodes[depId];
      if (parent === undefined) {
        continue;
      }
      const problem = dependencyProblem({
        sourceId: node.id,
        sourceType,
        targetId: depId,
        targetType: catalogueTypeForNode(
          parent.component,
          parent.deliveryModel,
        ),
        modelUnstated: node.deliveryModel === undefined,
        abstractComponent: node.component,
      });
      if (problem !== undefined) {
        throw new Error(problem);
      }
    }
  }

  const fractalId = `${def.id}:${def.version.major}.${def.version.minor}.${def.version.patch}`;
  const state: FractalState = {
    fractalId,
    fractalName: def.id,
    version: def.version,
    boundedContext: def.boundedContextId,
    nodes,
    order,
    links: linkRecords,
    children: {},
  };

  const slotOpsMap: Record<string, SlotOps> = {};
  for (const key of Object.keys(slotToId)) {
    slotOpsMap[key] = slotOps(slotToId[key]);
  }
  const operationContext: OperationContext = {
    link:
      (source, target, settings = {}) =>
      st =>
        addLink(st, endpointId(source), endpointId(target), settings),
  };
  const ops = (
    def.operations
      ? def.operations(
          slotOpsMap as {[K in keyof Slots]: SlotOps},
          operationContext,
        )
      : {}
  ) as Ops;

  return {
    fractalId,
    fractalName: def.id,
    version: def.version,
    boundedContext: def.boundedContextId,
    description: def.description ?? '',
    blueprint: serialize(state),
    ops,
    specialize: () => fluent<Slots, Ops>(ops, state),
    toLiveSystem: (args: TypedToLiveSystemArgs<Slots>) =>
      toLiveSystem(state, args as unknown as ToLiveSystemArgs),
  };
}
