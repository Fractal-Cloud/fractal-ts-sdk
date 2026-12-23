/**
 * offers/fractal_kaas_rules.ts — what `FractalKaaS` refuses of `serviceProject`
 * (aria-agent-wiit v0.2.0) while the Live System is built.
 */
import type {LiveSystemComponent} from '../core';

const KEY = 'serviceProject';

/** A DNS label of 2 to 22 characters that starts with a letter. */
const SERVICE_NAME = /^[a-z][a-z0-9-]{0,20}[a-z0-9]$/;

/**
 * Refuse a `serviceProject` that is not a service name, an empty one included
 * (the agent reads it as unset), and two clusters of one Live System that name
 * the same service, since a service has one cluster.
 */
export const refuseUnusableServiceProject = (
  self: LiveSystemComponent,
  all: readonly LiveSystemComponent[],
): void => {
  const name = self.parameters[KEY];
  if (name === undefined || self.reference !== undefined) {
    return;
  }
  if (typeof name !== 'string' || !SERVICE_NAME.test(name)) {
    throw new Error(
      `Live component '${self.id}': ${KEY} must be a lower-case DNS label of 2 to 22 characters ` +
        'starting with a letter, written as a string.',
    );
  }
  const other = all.find(
    c =>
      c.id !== self.id &&
      c.reference === undefined &&
      c.type === self.type &&
      c.provider === self.provider &&
      c.parameters[KEY] === name,
  );
  if (other !== undefined) {
    throw new Error(
      `Live component '${self.id}': '${other.id}' also names ${KEY} '${name}', and a service has one cluster: give each cluster its own.`,
    );
  }
};
