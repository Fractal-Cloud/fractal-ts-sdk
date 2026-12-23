/**
 * offers/fractal_kafka_brokers.ts — `brokers` of a FractalKafka cluster against
 * `replicas`, its controller quorum (aria-agent-fractalcloud v0.2.1).
 */
import type {LiveSystemComponent} from '../core';
import {isSecretRef} from '../secret';
import {refuseUnlessWholeNumber} from './fractal_cloud_rules';

const BROKERS = 'brokers';
const REPLICAS = 'replicas';

/** The quorum the agent uses when `replicas` is not set. */
const DEFAULT_REPLICAS = 3;

const refuse = (self: LiveSystemComponent, why: string): never => {
  throw new Error(`Live component '${self.id}': ${why}.`);
};

/**
 * `brokers` is left out (or 0, which the agent reads the same) or equal to the
 * quorum.
 *
 * Fewer brokers than the quorum is refused by the engine itself. More is
 * refused because the agent cannot manage the cluster afterwards: it reports
 * the total as `brokers` and then compares `replicas` with it, so every later
 * pass is refused. Remove that second refusal once a released agent compares
 * with the quorum.
 */
export const refuseUnusableBrokers = (self: LiveSystemComponent): void => {
  if (self.reference !== undefined) {
    return;
  }
  for (const key of [BROKERS, REPLICAS]) {
    if (isSecretRef(self.parameters[key])) {
      refuse(
        self,
        `${key} cannot be an environment-secret reference: the brokers are checked against the replicas when the Live System is built, so write the value`,
      );
    }
  }
  for (const key of [BROKERS, REPLICAS]) {
    refuseUnlessWholeNumber(self, key);
  }
  const brokers = (self.parameters[BROKERS] ?? 0) as number;
  if (brokers === 0) {
    return;
  }
  const replicas = (self.parameters[REPLICAS] ?? DEFAULT_REPLICAS) as number;
  if (brokers < replicas) {
    refuse(
      self,
      `${BROKERS} is ${brokers}, below the controller quorum of ${replicas} (${REPLICAS}): raise ${BROKERS} to ${replicas} or remove it`,
    );
  }
  if (brokers > replicas) {
    refuse(
      self,
      `${BROKERS} is ${brokers}, above ${REPLICAS} (${replicas}), and the current agent cannot manage a Kafka cluster after it scales: ` +
        `lower ${BROKERS} to ${replicas} or remove it (on a new cluster, ${REPLICAS} sets the number of brokers)`,
    );
  }
};
