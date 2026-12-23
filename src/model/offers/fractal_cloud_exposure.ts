/**
 * offers/fractal_cloud_exposure.ts — publishing a managed service of the
 * FractalCloud provider outside its cluster: `externalAccess`,
 * `externalNames` and `externalSourceRanges` (aria-agent-fractalcloud v0.2.1,
 * README "External access").
 *
 * These are security settings. Nothing here adds, widens, narrows or drops a
 * value: what the caller wrote reaches the agent as written, or the Live System
 * is refused. The agent refuses, after deploy, most of what is refused here;
 * the SDK says it while the Live System is built.
 *
 * Not checked here, because it is the operator's setting of the agent: external
 * access needs native access control, and the agent refuses it without.
 */
import type {LiveSystemComponent} from '../core';
import {isSecretRef} from '../secret';
import {coveredFamily, sourceRangeProblem} from './external_source_ranges';
import {runsOnOwnCluster} from './fractal_cloud_rules';

const ACCESS = 'externalAccess';
const NAMES = 'externalNames';
const RANGES = 'externalSourceRanges';

/** The most first-label characters a Kafka bootstrap name may have. */
const KAFKA_MAX_FIRST_LABEL = 52;

const refuse = (self: LiveSystemComponent, why: string): never => {
  throw new Error(`Live component '${self.id}': ${why}.`);
};

const LABEL = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;

/** A dotted quad is an address, not a name. */
const IPV4_ADDRESS =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

const isDnsName = (name: string): boolean =>
  name.length <= 253 &&
  !IPV4_ADDRESS.test(name) &&
  name.split('.').every(label => LABEL.test(label));

/** The list `key` holds, refused unless it is a non-empty list of strings. */
const listOf = (self: LiveSystemComponent, key: string): string[] => {
  const value = self.parameters[key];
  if (!Array.isArray(value) || value.length === 0) {
    return refuse(
      self,
      `${ACCESS} is true, so ${key} must list at least one entry`,
    );
  }
  if (!value.every((v): v is string => typeof v === 'string')) {
    return refuse(self, `every entry of ${key} must be a string`);
  }
  return value;
};

const refuseBadNames = (
  self: LiveSystemComponent,
  names: readonly string[],
): void => {
  const bad = names.find(name => !isDnsName(name));
  if (bad !== undefined) {
    refuse(
      self,
      `${NAMES} holds '${bad}', which is not a DNS name a certificate can carry: ` +
        'lower-case letters, digits, hyphens and dots, no address and no wildcard',
    );
  }
  const twice = names.find((name, i) => names.indexOf(name) !== i);
  if (twice !== undefined) {
    refuse(self, `${NAMES} lists '${twice}' twice`);
  }
};

const refuseBadRanges = (
  self: LiveSystemComponent,
  ranges: readonly string[],
): void => {
  for (const range of ranges) {
    const problem = sourceRangeProblem(range);
    if (problem !== undefined) {
      refuse(self, `${RANGES}: ${problem}`);
    }
  }
  const family = coveredFamily(ranges);
  if (family !== undefined) {
    refuse(
      self,
      `the ranges of ${RANGES} together admit every ${family} address: name the client ranges`,
    );
  }
};

/**
 * A service that depends on no cluster of its own runs on a cluster the
 * platform designates, and a client credential is only issued to a component of
 * the same Live System that links to the service, which no component can do
 * there. So an outside client cannot get one, and access is refused. Remove this
 * check, and its one call, once such a client can.
 */
const refuseStandaloneExposure = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  if (!runsOnOwnCluster(self, all)) {
    refuse(
      self,
      `${ACCESS} is true on a standalone service, and outside clients cannot get a credential for it yet. ` +
        'Make it depend on a ContainerPlatform of your own Live System selected with ArubaKaas or FractalKaaS, or remove the setting',
    );
  }
};

/**
 * The rule of every offer whose agent publishes the exposure keys. Names or
 * ranges without `externalAccess` are refused, so that leaving the switch out
 * never silently keeps the service private; beside `externalAccess: false`
 * they are kept, which is how access is switched off.
 */
export const refuseUnsafeExposure = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  if (self.reference !== undefined) {
    return;
  }
  const {parameters} = self;
  for (const key of [ACCESS, NAMES, RANGES]) {
    if (isSecretRef(parameters[key])) {
      refuse(
        self,
        `${key} cannot be an environment-secret reference: what an endpoint admits is checked when the Live System is built, so write the value`,
      );
    }
  }
  const access = parameters[ACCESS];
  if (access === undefined) {
    const orphan = [NAMES, RANGES].find(key => parameters[key] !== undefined);
    if (orphan !== undefined) {
      refuse(
        self,
        `${orphan} is set and ${ACCESS} is not set, so nothing would be published: set ${ACCESS} to true, or remove ${orphan}`,
      );
    }
    return;
  }
  if (access === false) {
    return;
  }
  // The open ranges are checked below only for `true`, so no other value may
  // pass, whatever else has checked the type.
  if (access !== true) {
    refuse(
      self,
      `${ACCESS} must be true or false: write one of the two, or remove the setting`,
    );
  }
  refuseStandaloneExposure(self, all);
  refuseBadNames(self, listOf(self, NAMES));
  refuseBadRanges(self, listOf(self, RANGES));
};

/**
 * Kafka names each broker after the first of `externalNames`, the bootstrap
 * name, appending the broker's number to its first label (`kafka.example.net`:
 * `kafka-3.example.net`). Run after `refuseUnsafeExposure`.
 */
export const refuseUnusableKafkaNames = (self: LiveSystemComponent): void => {
  if (self.parameters[ACCESS] !== true) {
    return;
  }
  const [bootstrap, ...others] = self.parameters[NAMES] as string[];
  const [label, ...zone] = bootstrap.split('.');
  if (zone.length === 0) {
    refuse(
      self,
      `the first of ${NAMES}, '${bootstrap}', is a single label: Kafka names each broker beside it, so it needs a domain`,
    );
  }
  if (label.length > KAFKA_MAX_FIRST_LABEL) {
    refuse(
      self,
      `the first label of '${bootstrap}' is ${label.length} characters, and Kafka appends each broker's number to it: at most ${KAFKA_MAX_FIRST_LABEL}`,
    );
  }
  const broker = others.find(name => {
    const [first, ...rest] = name.split('.');
    return (
      rest.join('.') === zone.join('.') &&
      first.startsWith(`${label}-`) &&
      /^\d+$/.test(first.slice(label.length + 1))
    );
  });
  if (broker !== undefined) {
    refuse(
      self,
      `${NAMES} holds '${broker}', the name a broker advertises (derived from '${bootstrap}'): name the endpoint otherwise`,
    );
  }
};
