/**
 * index.ts — public barrel for the LOCKED Fractal model (see docs/fractal-model.md).
 *
 * Re-exports the engine plus the full Component catalogue (abstract components,
 * one factory per Component with typed agnostic `.withXxx()` setters) and the
 * Offer catalogue (vendor + vendor-neutral offers declaring what they satisfy).
 */

// Engine
export * from './core';

// Environment-secret references (usable in component params + link settings)
export * from './secret';

// Cross-Live-System references: fill a slot with another Live System's component
export type {ComponentReference} from './component_reference';
export * from './reference';

// Shared HTTP contract (credentials type surfaced publicly)
export type {Credentials, ApiConfig} from './http';
export type {RetryOptions} from './retry';

// The error every API operation throws. Exported so a caller can branch on it
// (`err instanceof FractalApiError`, `err.status`, `err.reasonCode`) — necessary
// because it deliberately does NOT carry the superagent request/response objects,
// which is what used to print the client secret when an error was logged.
export {FractalApiError, redactSecrets, REDACTED} from './api-error';

// The API client — holds credentials + base URL once, and groups operations by
// the entity they act on (blueprints / liveSystems / environments). Registering a
// blueprint and deploying a LiveSystem are separate operations on separate
// entities; deploying never publishes a blueprint as a side effect.
export * from './client';

// Bounded Contexts (the operations live on the client: cloud.boundedContexts).
export type {BoundedContext} from './bounded_context/bounded_context';
export type {BoundedContextId} from './bounded_context/bounded_context_id';
export type {BoundedContextOwner} from './bounded_context/bounded_context_owner';
export type {BoundedContextDefinition} from './bounded_context/bounded_context_definition';

// LiveSystem operation options + results (the operations live on the client).
export type {DeployOptions, ComponentState, LiveSystemState} from './service';

// A conditional deploy (`deploy(ls, {ifMatch})`) of a Live System that changed
// since it was read.
export {LiveSystemConflictError} from './live_system_conflict_error';

// A registered blueprint as read back (cloud.blueprints.get).
export type {RegisteredBlueprint} from './blueprint/registered_blueprint';
export type {RegisteredBlueprintComponent} from './blueprint/registered_blueprint_component';

// The SDK's own check, before any request: every component names an offer type
// an agent claims, and refers only to components of its Live System.
export {LiveSystemStructureError} from './validation/live_system_structure_error';
export {liveSystemProblems} from './live_system_problems';
export type {OfferTypeName} from './offer_type_name';

// Parameter validation by the control plane, before a deploy.
export {LiveSystemValidationError} from './validation/live_system_validation_error';
export type {ParameterValidationResult} from './validation/parameter_validation_result';
export type {ComponentValidationResult} from './validation/component_validation_result';
export type {ValidationFieldIssues} from './validation/validation_field_issues';
export type {ValidationIssue} from './validation/validation_issue';
export type {ValidationFix} from './validation/validation_fix';
export type {ValidationSummary} from './validation/validation_summary';
export type {ValidationContractRef} from './validation/validation_contract_ref';

// Environment authoring (management + operational envs, cloud agents, secrets,
// CI/CD profiles). Deploying them is `cloud.environments.deploy`.
export * from './environment';

// The CI kit: OIDC identity + reporter ports, GitHub Actions / Azure DevOps
// adapters, and credentialsFromCi for one CI job's cloud.
export * from './ci';

// Component catalogue (abstract — vendor-agnostic)
export * from './components/network_and_compute';
export * from './components/storage';
export type {SearchLink} from './components/search_link';
export type {CatalogSearchLink} from './components/catalog_search_link';
export type {IncomingLinkRule} from './incoming_link_rule';
export * from './components/search_link_settings';
export * from './components/key_value_dbms';
export type {KeyValueDbmsLink} from './components/key_value_dbms_link';
export * from './components/document_dbms';
export type {DocumentDbmsLink} from './components/document_dbms_link';
export * from './components/block_volume';
export * from './components/big_data';
export * from './components/data_catalog';
export type {DataCatalogLink} from './components/data_catalog_link';
export * from './components/data_catalog_table';
export type {DataCatalogTableLink} from './components/data_catalog_table_link';
export type {ManagedServiceSetters} from './components/managed/managed_service_setters';
export type {HaLayout} from './components/managed/ha_layout';
export type {BackupPolicy} from './components/managed/backup_policy';
export type {MaintenanceWindow} from './components/managed/maintenance_window';
export * from './components/messaging';
export type {MessagingEntityLink} from './components/messaging_entity_link';
export type {DatalakeLink} from './components/datalake_link';
export * from './components/api_management';
export type {GatewayRoute} from './components/gateway_route';
export type {GatewayRouteOptions} from './components/gateway_route_options';
export * from './components/gateway_route_settings';
export * from './components/observability';
export * from './components/security';
export * from './components/custom_workloads';
export type {ResourceQuantities} from './components/workload/resource_quantities';
export type {WorkloadResources} from './components/workload/workload_resources';
export type {WorkloadAutoscaling} from './components/workload/workload_autoscaling';
export type {WorkloadProbe} from './components/workload/workload_probe';
export type {PodDisruptionBudget} from './components/workload/pod_disruption_budget';
export type {WorkloadRollout} from './components/workload/workload_rollout';
export * from './components/unmanaged';
export * from './components/dns';
export * from './components/dns_record_management_mode';
export type {DnsAccessLevel} from './components/dns_access_level';
export type {DnsGrantableRecordType} from './components/dns_grantable_record_type';
export type {DnsZoneAccess} from './components/dns_zone_access';
export type {DnsZoneAccessRequest} from './components/dns_zone_access_request';
export type {DnsZoneComponentAccess} from './components/dns_zone_component_access';

// Offer parameter contracts: every offer config below is derived from the
// contract its agent publishes (docs/offer-contracts.md).
export type {OfferContract} from './offers/contract/offer_contract';
export type {ContractParameter} from './offers/contract/contract_parameter';
export type {ContractDeclaration} from './offers/contract/contract_declaration';
export type {ContractValueType} from './offers/contract/contract_value_type';
export type {ContractValue} from './offers/contract/contract_value';
export type {ContractParameters} from './offers/contract/contract_parameters';
export type {ContractConfig} from './offers/contract/contract_config';
export type {EnvironmentSecretsSelection} from './offers/environment_secrets_selection';

// Offer catalogue (concrete — vendor or vendor-neutral)
export * from './offers/network_and_compute';
export type {EksAutoModeNodePool} from './offers/eks_auto_mode_node_pool';
export type {EksControlPlaneLogType} from './offers/eks_control_plane_log_type';
export type {LoadBalancerScheme} from './components/load_balancer_scheme';
export type {VmSize} from './components/vm_size';
export * from './offers/storage';
export type {AwsRdsStorageType} from './offers/aws_rds_storage_type';
export type {AwsRdsDbmsConfig} from './offers/aws_rds_dbms_config';
export type {OpenSearchConfig} from './offers/open_search_config';
export * from './offers/big_data';
export * from './offers/messaging';
export * from './offers/api_management';
export type {TraefikGatewayConfig} from './offers/traefik_gateway_config';
export * from './offers/observability';
export type {KubePrometheusStackConfig} from './offers/kube_prometheus_stack_config';
export type {GrafanaConfig} from './offers/grafana_config';
export type {GrafanaObjectStorageBackendConfig} from './offers/grafana_object_storage_backend_config';
export type {GrafanaAlloyConfig} from './offers/grafana_alloy_config';
export type {SqsExporterConfig} from './offers/sqs_exporter_config';
export * from './offers/security';
export * from './offers/custom_workloads';
export type {WorkloadSsmParameters} from './offers/workload_ssm_parameters';
export * from './offers/unmanaged';
export * from './offers/dns';
