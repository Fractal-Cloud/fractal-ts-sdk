/**
 * offers/fractal_cloud_messaging.ts — the managed Messaging services of the
 * FractalCloud provider (aria-agent-fractalcloud v0.1.0): Kafka and ActiveMQ
 * Artemis, with their topics and queues.
 *
 * Each broker runs on a `NetworkAndCompute.PaaS.Kubernetes` cluster of its own
 * Live System when it depends on one, and otherwise on its family's designated
 * cluster, placed by the platform (aria-agent-fractalcloud v0.2.x,
 * `FRACTALCLOUD_SERVICE_CLUSTERS`) in a namespace of its own, invisible to the
 * customer (see `refuseUnusableCluster`); each topic or queue depends on
 * exactly one broker of its own Live System and runs in its broker's namespace.
 * Both families are designated: standalone is accepted. Both brokers are
 * highly available over zones,
 * and **neither is backed up**; Artemis is upgraded in a maintenance window,
 * Kafka is not (aria-agent-fractalcloud v0.1.0, README "Managed profile").
 *
 * Links are granted only when the agent runs with access control on
 * (`FRACTALCLOUD_ACCESS_ENABLED`, off by default in v0.1.0); until then each
 * broker keeps its engine's own access.
 */
import {defineOffer} from '../core';
import type {ContractConfig} from './contract/contract_config';
import {
  Messaging_PaaS_FractalArtemis,
  Messaging_PaaS_FractalArtemisQueue,
  Messaging_PaaS_FractalArtemisTopic,
  Messaging_PaaS_FractalKafka,
  Messaging_PaaS_FractalKafkaTopic,
} from './generated/messaging';
import {toContractKey, unsupported, unsupportedUnless} from './neutral_rules';
import {
  managedProfile,
  refuseUnlessOneParent,
  refuseUnusableCluster,
} from './fractal_cloud_rules';
import {artemisBrokerLink, artemisDestinationLink} from './fractal_cloud_links';

/** The Broker settings both brokers share, whatever their managed profile. */
const BROKER_RULES = {
  encryption: unsupported('the agent publishes no encryption setting'),
  tier: unsupported('the agent has no tiers'),
};

// ── Messaging.Broker ─────────────────────────────────────────────────────────
/**
 * Managed Kafka (Strimzi, KRaft): three brokers over zones. Topics are
 * `FractalKafkaTopic` components depending on it.
 *
 * aria-agent-fractalcloud v0.1.0 has no access control for its Kafka, with
 * access control on or off: a link to the cluster or a topic grants nothing,
 * and nothing here limits which workloads reach the brokers. Links are kept as
 * written.
 */
export const FractalKafka = defineOffer<
  'Messaging.Broker',
  ContractConfig<typeof Messaging_PaaS_FractalKafka>
>({
  satisfies: 'Messaging.Broker',
  contract: Messaging_PaaS_FractalKafka,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    ...managedProfile({ha: true, backups: false, maintenance: false}),
    ...BROKER_RULES,
  },
  validate: refuseUnusableCluster,
});

/**
 * Managed ActiveMQ Artemis: three primary/backup pairs. Access is granted per
 * queue and topic (`FractalArtemisQueue`, `FractalArtemisTopic`); a link to
 * the broker grants nothing, so it is refused.
 */
export const FractalArtemis = defineOffer<
  'Messaging.Broker',
  ContractConfig<typeof Messaging_PaaS_FractalArtemis>
>({
  satisfies: 'Messaging.Broker',
  contract: Messaging_PaaS_FractalArtemis,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    ...managedProfile({ha: true, backups: false, maintenance: true}),
    ...BROKER_RULES,
  },
  incomingLinks: (settings, {from, target}) =>
    artemisBrokerLink(settings, from, target),
  validate: refuseUnusableCluster,
});

// ── Messaging.MessagingEntity ────────────────────────────────────────────────
/** A topic of a `FractalKafka`, which it depends on. See `FractalKafka` on access. */
export const FractalKafkaTopic = defineOffer<
  'Messaging.MessagingEntity',
  ContractConfig<typeof Messaging_PaaS_FractalKafkaTopic>
>({
  satisfies: 'Messaging.MessagingEntity',
  contract: Messaging_PaaS_FractalKafkaTopic,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: {
    partitionCount: toContractKey(
      Messaging_PaaS_FractalKafkaTopic,
      'partitions',
    ),
    deadLetterEnabled: unsupportedUnless(
      v => v === false,
      'Kafka has no dead-letter queue',
    ),
    maxDeliveryAttempts: unsupported('Kafka has no delivery-attempt limit'),
    messageRetentionHours: unsupported(
      'the agent sets no retention on a topic',
    ),
  },
  validate: (self, all) => {
    refuseUnlessOneParent('topic', 'Kafka cluster', [
      Messaging_PaaS_FractalKafka.offerType,
    ])(self, all);
    refuseUnusableCluster(self, all);
  },
});

const ARTEMIS_DESTINATION_RULES = {
  partitionCount: unsupported('an Artemis address has no partitions'),
  deadLetterEnabled: unsupported('the agent configures no dead-letter address'),
  maxDeliveryAttempts: unsupported('the agent sets no delivery-attempt limit'),
  messageRetentionHours: unsupported('the agent sets no message expiry'),
};

/**
 * A queue (anycast address) of a `FractalArtemis`, which it depends on.
 * Consumers link with `MessagingEntityLink` (`access: 'publish' | 'subscribe'
 * | 'publish-subscribe'`).
 */
export const FractalArtemisQueue = defineOffer<
  'Messaging.MessagingEntity',
  ContractConfig<typeof Messaging_PaaS_FractalArtemisQueue>
>({
  satisfies: 'Messaging.MessagingEntity',
  contract: Messaging_PaaS_FractalArtemisQueue,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: ARTEMIS_DESTINATION_RULES,
  incomingLinks: (settings, {from, target}) =>
    artemisDestinationLink(settings, from, target),
  validate: (self, all) => {
    refuseUnlessOneParent('queue', 'Artemis broker', [
      Messaging_PaaS_FractalArtemis.offerType,
    ])(self, all);
    refuseUnusableCluster(self, all);
  },
});

/**
 * A topic (multicast address) of a `FractalArtemis`, which it depends on.
 * Consumers link with `MessagingEntityLink`.
 */
export const FractalArtemisTopic = defineOffer<
  'Messaging.MessagingEntity',
  ContractConfig<typeof Messaging_PaaS_FractalArtemisTopic>
>({
  satisfies: 'Messaging.MessagingEntity',
  contract: Messaging_PaaS_FractalArtemisTopic,
  provider: 'FractalCloud',
  deliveryModel: 'PaaS',
  neutral: ARTEMIS_DESTINATION_RULES,
  incomingLinks: (settings, {from, target}) =>
    artemisDestinationLink(settings, from, target),
  validate: (self, all) => {
    refuseUnlessOneParent('topic', 'Artemis broker', [
      Messaging_PaaS_FractalArtemis.offerType,
    ])(self, all);
    refuseUnusableCluster(self, all);
  },
});
