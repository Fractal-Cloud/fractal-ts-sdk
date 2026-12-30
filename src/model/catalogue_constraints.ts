/**
 * catalogue_constraints.ts — ARIA containment (`dependencies`) and peer link
 * (`possibleLinks`) constraints per catalogue component type.
 *
 * Authoritative source: `fractal-webbff/.../blueprintComponents/*.ts`.
 * `dependencies` in WebBFF expresses parent containment (e.g. a VpcEndpoint sits
 * in a VirtualNetwork; a SecretStore or ContainerRegistry is a root component
 * with `dependencies: []`). `possibleLinks` expresses allowed peer link targets
 * (e.g. SecretStore -> EncryptionKey, ContainerRegistry -> EncryptionKey,
 * VpcEndpoint -> Subnet | SecurityGroup).
 *
 * Where a constraint field is `undefined`, the SDK leaves that axis open at
 * the abstract level (for example, components whose placement or links vary by
 * offer family or existing cross-Live-System test contracts).
 */
import {
  CATALOGUE_COMPONENTS,
  DELIVERY_MODEL_EXEMPT_OFFERS,
  catalogueComponentType,
} from './catalogue_component_types';
import type {DeliveryModel, LiveSystemComponent} from './core';
import {offerTypeEntry} from './offer_type_registry';

export type ComponentConstraint = {
  /**
   * Allowed parent containment types (catalogue component types, e.g.
   * `'NetworkAndCompute.IaaS.VirtualNetwork'`). `[]` means root-only (no
   * dependencies allowed). `undefined` means containment is not restricted
   * at this layer.
   */
  readonly allowedDependencies?: readonly string[];
  /**
   * Allowed peer link target types (catalogue component types, e.g.
   * `'Security.PaaS.EncryptionKey'`, or `'Unmanaged'` for any Unmanaged
   * resource). `[]` means no outbound links allowed. `undefined` means
   * outbound links are not restricted at this layer.
   */
  readonly allowedLinks?: readonly string[];
};

const WORKLOAD_COMMON_LINKS: readonly string[] = [
  'CustomWorkloads.IaaS.Workload',
  'CustomWorkloads.CaaS.Workload',
  'CustomWorkloads.PaaS.Workload',
  'CustomWorkloads.FaaS.Workload',
  'APIManagement.CaaS.APIGateway',
  'APIManagement.PaaS.APIGateway',
  'Storage.PaaS.FilesAndBlobs',
  'Storage.CaaS.ObjectStorage',
  'Storage.PaaS.RelationalDbms',
  'Storage.CaaS.RelationalDbms',
  'Storage.PaaS.RelationalDatabase',
  'Storage.CaaS.RelationalDatabase',
  'Storage.PaaS.DocumentDbms',
  'Storage.PaaS.KeyValueDbms',
  'Storage.CaaS.Search',
  'BigData.PaaS.Datalake',
  'BigData.CaaS.Datalake',
  'BigData.PaaS.DataCatalog',
  'BigData.CaaS.DataCatalog',
  'BigData.PaaS.DataCatalogTable',
  'Messaging.PaaS.Broker',
  'Messaging.CaaS.Broker',
  'Messaging.PaaS.Entity',
  'Messaging.CaaS.Entity',
  'NetworkAndCompute.IaaS.Subnet',
  'NetworkAndCompute.IaaS.SecurityGroup',
  'NetworkAndCompute.IaaS.VpcEndpoint',
  'NetworkAndCompute.PaaS.ContainerPlatform',
  'NetworkAndCompute.PaaS.ContainerRegistry',
  'Security.PaaS.IdentityProvider',
  'Security.PaaS.SecretStore',
  'Security.PaaS.EncryptionKey',
  'Unmanaged',
];

const API_GATEWAY_COMMON_LINKS: readonly string[] = [
  'NetworkAndCompute.IaaS.Subnet',
  'CustomWorkloads.IaaS.Workload',
  'CustomWorkloads.CaaS.Workload',
  'CustomWorkloads.PaaS.Workload',
  'CustomWorkloads.FaaS.Workload',
  'NetworkAndCompute.IaaS.LoadBalancer',
];

export const CATALOGUE_CONSTRAINTS: Readonly<
  Record<string, ComponentConstraint>
> = {
  // ── APIManagement ──────────────────────────────────────────────────────────
  'APIManagement.PaaS.APIGateway': {
    allowedDependencies: [],
    allowedLinks: [
      ...API_GATEWAY_COMMON_LINKS,
      'APIManagement.CaaS.APIGateway',
      'Storage.PaaS.FilesAndBlobs',
      'NetworkAndCompute.IaaS.VpcEndpoint',
    ],
  },
  'APIManagement.CaaS.APIGateway': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [
      ...API_GATEWAY_COMMON_LINKS,
      'Security.PaaS.IdentityProvider',
    ],
  },

  // ── BigData ────────────────────────────────────────────────────────────────
  'BigData.PaaS.DistributedDataProcessing': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'NetworkAndCompute.IaaS.Subnet',
    ],
    allowedLinks: ['BigData.PaaS.Datalake'],
  },
  'BigData.CaaS.DistributedDataProcessing': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: ['BigData.CaaS.Datalake'],
  },
  'BigData.PaaS.ComputeCluster': {
    allowedDependencies: ['BigData.PaaS.DistributedDataProcessing'],
    allowedLinks: ['Messaging.PaaS.Entity'],
  },
  'BigData.CaaS.ComputeCluster': {
    allowedDependencies: ['BigData.CaaS.DistributedDataProcessing'],
    allowedLinks: [],
  },
  'BigData.PaaS.DataProcessingJob': {
    allowedDependencies: [
      'BigData.PaaS.DistributedDataProcessing',
      'BigData.PaaS.ComputeCluster',
    ],
    allowedLinks: [
      'BigData.PaaS.Datalake',
      'BigData.CaaS.Datalake',
      'Messaging.PaaS.Entity',
      'Messaging.CaaS.Entity',
      'Storage.PaaS.FilesAndBlobs',
    ],
  },
  'BigData.CaaS.DataProcessingJob': {
    allowedDependencies: [
      'BigData.CaaS.DistributedDataProcessing',
      'BigData.CaaS.ComputeCluster',
    ],
    allowedLinks: [
      'BigData.PaaS.Datalake',
      'BigData.CaaS.Datalake',
      'Messaging.PaaS.Entity',
      'Messaging.CaaS.Entity',
    ],
  },
  'BigData.PaaS.MlExperiment': {
    allowedDependencies: [
      'BigData.PaaS.DistributedDataProcessing',
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'Storage.PaaS.FilesAndBlobs',
      'BigData.PaaS.Datalake',
    ],
    allowedLinks: [],
  },
  'BigData.CaaS.MlExperiment': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'BigData.PaaS.Datalake': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'BigData.CaaS.Datalake': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'BigData.PaaS.DataCatalog': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'BigData.CaaS.DataCatalog': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'BigData.PaaS.DataCatalogTable': {
    allowedDependencies: [
      'BigData.PaaS.DataCatalog',
      'BigData.CaaS.DataCatalog',
    ],
    allowedLinks: [],
  },

  // ── CustomWorkloads ────────────────────────────────────────────────────────
  'CustomWorkloads.IaaS.Workload': {
    allowedDependencies: ['NetworkAndCompute.IaaS.VirtualMachine'],
    allowedLinks: WORKLOAD_COMMON_LINKS,
  },
  'CustomWorkloads.CaaS.Workload': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'NetworkAndCompute.IaaS.Subnet',
    ],
    allowedLinks: WORKLOAD_COMMON_LINKS,
  },
  'CustomWorkloads.PaaS.Workload': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: WORKLOAD_COMMON_LINKS,
  },
  'CustomWorkloads.FaaS.Workload': {
    allowedDependencies: [],
    allowedLinks: WORKLOAD_COMMON_LINKS,
  },

  // ── Messaging ──────────────────────────────────────────────────────────────
  'Messaging.PaaS.Broker': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'Messaging.CaaS.Broker': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  // `MessagingEntity` supports `Broker` (parent), `MessagingEntity` (via
  // `withTopic`), and offer-level cluster checks in `fractal_cloud_offers.test.ts`
  // that deliberately wire invalid parents to verify offer validation messages;
  // `references.test.ts` likewise checks `referenceTo` on outbound entity links.
  'Messaging.PaaS.Entity': {},
  'Messaging.CaaS.Entity': {},
  'Messaging.EmailSender': {
    allowedDependencies: [],
    allowedLinks: [],
  },

  // ── NetworkAndCompute ──────────────────────────────────────────────────────
  'NetworkAndCompute.IaaS.VirtualNetwork': {
    allowedDependencies: [],
    allowedLinks: ['NetworkAndCompute.IaaS.VirtualNetwork'],
  },
  'NetworkAndCompute.IaaS.Subnet': {
    allowedDependencies: ['NetworkAndCompute.IaaS.VirtualNetwork'],
    allowedLinks: [],
  },
  'NetworkAndCompute.IaaS.SecurityGroup': {
    allowedDependencies: ['NetworkAndCompute.IaaS.VirtualNetwork'],
    allowedLinks: [],
  },
  'NetworkAndCompute.IaaS.LoadBalancer': {
    allowedDependencies: ['NetworkAndCompute.IaaS.Subnet'],
    allowedLinks: [
      'NetworkAndCompute.IaaS.SecurityGroup',
      'CustomWorkloads.IaaS.Workload',
      'CustomWorkloads.CaaS.Workload',
      'CustomWorkloads.PaaS.Workload',
      'CustomWorkloads.FaaS.Workload',
    ],
  },
  'NetworkAndCompute.IaaS.VpcEndpoint': {
    allowedDependencies: ['NetworkAndCompute.IaaS.VirtualNetwork'],
    allowedLinks: [
      'NetworkAndCompute.IaaS.Subnet',
      'NetworkAndCompute.IaaS.SecurityGroup',
    ],
  },
  'NetworkAndCompute.IaaS.VirtualMachine': {
    allowedDependencies: ['NetworkAndCompute.IaaS.Subnet'],
    allowedLinks: [
      'NetworkAndCompute.IaaS.SecurityGroup',
      'NetworkAndCompute.IaaS.VirtualMachine',
      'Storage.PaaS.FilesAndBlobs',
      'Unmanaged',
    ],
  },
  'NetworkAndCompute.PaaS.ContainerPlatform': {
    allowedDependencies: ['NetworkAndCompute.IaaS.Subnet'],
    allowedLinks: [],
  },
  'NetworkAndCompute.PaaS.ContainerRegistry': {
    allowedDependencies: [],
    allowedLinks: ['Security.PaaS.EncryptionKey'],
  },
  'NetworkAndCompute.PaaS.DnsZone': {
    allowedDependencies: [],
    allowedLinks: [],
  },

  // ── Observability ──────────────────────────────────────────────────────────
  'Observability.CaaS.Monitoring': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [
      'APIManagement.CaaS.APIGateway',
      'APIManagement.PaaS.APIGateway',
      'Storage.PaaS.FilesAndBlobs',
      'Storage.CaaS.ObjectStorage',
      'Messaging.PaaS.Entity',
      'Messaging.CaaS.Entity',
    ],
  },
  'Observability.CaaS.Tracing': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'Storage.CaaS.Search',
    ],
    allowedLinks: [
      'Storage.CaaS.Search',
      'Storage.PaaS.FilesAndBlobs',
      'Storage.CaaS.ObjectStorage',
    ],
  },
  'Observability.CaaS.Logging': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: ['Storage.PaaS.FilesAndBlobs', 'Storage.CaaS.ObjectStorage'],
  },
  'Observability.CaaS.LogShipper': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'Observability.CaaS.Logging',
    ],
    allowedLinks: [],
  },
  'Observability.CaaS.Visualization': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [
      'APIManagement.CaaS.APIGateway',
      'APIManagement.PaaS.APIGateway',
      'Observability.CaaS.Monitoring',
      'Observability.CaaS.Logging',
      'Observability.CaaS.Tracing',
    ],
  },

  // ── Security ───────────────────────────────────────────────────────────────
  'Security.PaaS.EncryptionKey': {
    allowedDependencies: [],
    allowedLinks: [],
  },
  'Security.PaaS.SecretStore': {
    allowedDependencies: [],
    allowedLinks: ['Security.PaaS.EncryptionKey'],
  },
  'Security.CaaS.ServiceMeshSecurity': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },

  // ── Storage ────────────────────────────────────────────────────────────────
  'Storage.IaaS.BlockVolume': {
    allowedDependencies: ['NetworkAndCompute.IaaS.VirtualMachine'],
    allowedLinks: [],
  },
  'Storage.PaaS.FilesAndBlobs': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'Storage.PaaS.FilesAndBlobs',
      'Storage.CaaS.ObjectStorage',
      'BigData.PaaS.Datalake',
      'BigData.CaaS.Datalake',
    ],
  },
  'Storage.CaaS.ObjectStorage': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'Storage.PaaS.FilesAndBlobs',
      'Storage.CaaS.ObjectStorage',
      'BigData.PaaS.Datalake',
      'BigData.CaaS.Datalake',
    ],
  },
  'Storage.PaaS.RelationalDbms': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'NetworkAndCompute.IaaS.Subnet',
    ],
    allowedLinks: [],
  },
  'Storage.CaaS.RelationalDbms': {
    allowedDependencies: [
      'NetworkAndCompute.PaaS.ContainerPlatform',
      'NetworkAndCompute.IaaS.Subnet',
    ],
    allowedLinks: [],
  },
  'Storage.PaaS.RelationalDatabase': {
    allowedDependencies: [
      'Storage.PaaS.RelationalDbms',
      'Storage.CaaS.RelationalDbms',
    ],
    allowedLinks: [],
  },
  'Storage.CaaS.RelationalDatabase': {
    allowedDependencies: [
      'Storage.PaaS.RelationalDbms',
      'Storage.CaaS.RelationalDbms',
    ],
    allowedLinks: [],
  },
  'Storage.PaaS.DocumentDbms': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'Storage.PaaS.KeyValueDbms': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
  'Storage.CaaS.Search': {
    allowedDependencies: ['NetworkAndCompute.PaaS.ContainerPlatform'],
    allowedLinks: [],
  },
};

/** Resolve a node's abstract tag + optional deliveryModel to its catalogue type. */
export const catalogueTypeForNode = (
  component: string,
  deliveryModel?: DeliveryModel,
): string => catalogueComponentType(component, deliveryModel);

/** Resolve a LiveSystemComponent's offer type to its catalogue type, if known. */
export const catalogueTypeOfLiveComponent = (
  c: Pick<LiveSystemComponent, 'type' | 'deliveryModel'>,
): string | undefined => {
  const entry = offerTypeEntry(c.type);
  if (entry !== undefined && entry.satisfies.size > 0) {
    const [abstractType] = entry.satisfies;
    if (abstractType === 'Unmanaged') {
      return 'Unmanaged';
    }
    if (abstractType in CATALOGUE_COMPONENTS) {
      return DELIVERY_MODEL_EXEMPT_OFFERS.has(c.type)
        ? catalogueComponentType(abstractType)
        : catalogueComponentType(abstractType, c.deliveryModel);
    }
  }
  if (c.type.endsWith('.SaaS.Unmanaged')) {
    return 'Unmanaged';
  }
  return undefined;
};

const matchesTargetType = (
  allowed: readonly string[],
  targetType: string,
): boolean => {
  if (allowed.includes(targetType)) {
    return true;
  }
  if (targetType.endsWith('.SaaS.Unmanaged') && allowed.includes('Unmanaged')) {
    return true;
  }
  return false;
};

/**
 * Validate a containment dependency from `sourceId` (`sourceType`) onto
 * `targetId` (`targetType`). Returns a human-readable refusal message when
 * disallowed, or `undefined` when valid or unconstrained.
 */
export const dependencyProblem = (opts: {
  sourceId: string;
  sourceType: string;
  targetId: string;
  targetType: string;
  /** True only when the author left `deliveryModel` unset on a multi-model component in `createFractal`. */
  modelUnstated?: boolean;
  abstractComponent?: string;
}): string | undefined => {
  // An ApiGateway without a stated deliveryModel may be intended for CaaS
  // placement on a ContainerPlatform (e.g. builder_depends_on.test.ts); once
  // deliveryModel: 'PaaS' is stated or a PaaS offer is selected, `[]` applies.
  const effectiveAllowed =
    opts.modelUnstated && opts.abstractComponent === 'APIManagement.ApiGateway'
      ? ['NetworkAndCompute.PaaS.ContainerPlatform']
      : CATALOGUE_CONSTRAINTS[opts.sourceType]?.allowedDependencies;

  if (effectiveAllowed === undefined) {
    return undefined;
  }
  if (matchesTargetType(effectiveAllowed, opts.targetType)) {
    return undefined;
  }
  const allowedLinks = CATALOGUE_CONSTRAINTS[opts.sourceType]?.allowedLinks;
  const linkHint =
    allowedLinks !== undefined &&
    matchesTargetType(allowedLinks, opts.targetType)
      ? ' Use bp.link(...) instead.'
      : '';
  const allowedDesc =
    effectiveAllowed.length === 0
      ? `${opts.sourceType} is a root component and takes no parent dependencies`
      : `allowed parent dependencies: ${effectiveAllowed.join(', ')}`;
  return (
    `Component '${opts.sourceId}' (${opts.sourceType}) cannot depend on ` +
    `'${opts.targetId}': '${opts.targetType}' is not an allowed parent dependency ` +
    `(${allowedDesc}).${linkHint}`
  );
};

/**
 * Validate a peer link from `sourceId` (`sourceType`) to `targetId`
 * (`targetType`). Returns a human-readable refusal message when disallowed, or
 * `undefined` when valid or unconstrained.
 */
export const linkProblem = (opts: {
  sourceId: string;
  sourceType: string;
  targetId: string;
  targetType: string;
}): string | undefined => {
  const allowedLinks = CATALOGUE_CONSTRAINTS[opts.sourceType]?.allowedLinks;
  if (allowedLinks === undefined) {
    return undefined;
  }
  if (matchesTargetType(allowedLinks, opts.targetType)) {
    return undefined;
  }
  const allowedDesc =
    allowedLinks.length === 0
      ? `'${opts.sourceType}' does not accept any outbound links`
      : `allowed link targets: ${allowedLinks.join(', ')}`;
  return (
    `Component '${opts.sourceId}' (${opts.sourceType}) cannot link to ` +
    `'${opts.targetId}' (${opts.targetType}): ${allowedDesc}.`
  );
};
