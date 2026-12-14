/**
 * offers/fractal_cloud_links.ts — the link settings the FractalCloud offers'
 * agent (aria-agent-fractalcloud v0.1.0) reads from the links made to its
 * components, as each offer's incoming-link rule (`IncomingLinkRule`).
 *
 * The agent grants nothing to a link it cannot read, and says so only in the
 * component's status after deploy. These rules refuse such a link while the
 * Live System is built instead, naming the link and what to set. Settings in
 * the catalog's (aria-spec) vocabulary reach the agent as written; the older
 * SDK spellings are translated where the agent reads only the catalog's.
 *
 * A link to a component of another Live System (a `referenceTo` target) is
 * refused by every rule here (`ownLiveSystemOnly`): the agent grants nothing
 * to a consumer outside the service's own Live System.
 *
 * Links are granted only when the agent runs with access control on
 * (`FRACTALCLOUD_ACCESS_ENABLED`, off by default in v0.1.0); until then each
 * service keeps its engine's own access. These rules still refuse what the
 * agent refuses once access control is on.
 */
import type {LiveSystemComponent} from '../core';
import type {IncomingLinkRule} from '../incoming_link_rule';
import {searchLinkRefusal} from '../components/search_link_refusal';
import {BigData_PaaS_FractalSparkJob} from './generated/big_data';

const DATA_ACCESS = ['read', 'write', 'readWrite'];
const MESSAGING_ACCESS = ['publish', 'subscribe', 'publish-subscribe'];
const BUCKET_ACCESS = ['read', 'write', 'read-write'];

const refuse = (
  from: LiveSystemComponent,
  target: LiveSystemComponent,
  why: string,
): never => {
  throw new Error(
    `Live component '${target.id}': the link from '${from.id}' is refused: ${why}.`,
  );
};

/**
 * Refuse a link to a component of another Live System (a `referenceTo`
 * target), then apply `rule`. The agent grants nothing to a consumer outside
 * the service's own Live System, and Valkey and FerretDB admit no client from
 * one even with access control off (aria-agent-fractalcloud v0.1.0, README
 * "Access"), so such a link would build and deploy while granting nothing.
 */
const ownLiveSystemOnly =
  (rule: IncomingLinkRule): IncomingLinkRule =>
  (settings, from, target) => {
    if (target.reference !== undefined) {
      refuse(
        from,
        target,
        'it is a component of another Live System, and its agent grants nothing to, ' +
          'and admits no client from, a consumer outside that Live System: run the consumer there',
      );
    }
    return rule(settings, from, target);
  };

/** Refuse a link whose `accessMode` is not one of `allowed`. */
const requireAccessMode =
  (allowed: readonly string[]): IncomingLinkRule =>
  (settings, from, target) => {
    const mode = settings.accessMode;
    if (typeof mode !== 'string' || !allowed.includes(mode)) {
      refuse(
        from,
        target,
        `accessMode '${String(mode)}' is not one of ${allowed.join(', ')}, and its agent grants nothing for it`,
      );
    }
    return {...settings};
  };

/** A link to a Valkey (`KeyValueDbmsLink`): `accessMode` on the keys of `keyPattern`. */
export const valkeyLink: IncomingLinkRule = ownLiveSystemOnly(
  (settings, from, target) => {
    const keyPattern = settings.keyPattern;
    if (
      keyPattern !== undefined &&
      (typeof keyPattern !== 'string' || keyPattern.trim() === '')
    ) {
      refuse(from, target, 'keyPattern is blank: omit it for every key');
    }
    return requireAccessMode(DATA_ACCESS)(settings, from, target);
  },
);

/**
 * A link to a FerretDB (`DocumentDbmsLink`): FerretDB authorizes nothing
 * narrower than every database, so its agent grants `readWrite` or nothing.
 */
export const ferretDbLink: IncomingLinkRule = ownLiveSystemOnly(
  requireAccessMode(['readWrite']),
);

/** A link to a Unity Catalog server (`DataCatalogLink`): `accessMode` on `resource`. */
export const unityCatalogLink: IncomingLinkRule = ownLiveSystemOnly(
  (settings, from, target) => {
    const resource = settings.resource;
    if (typeof resource !== 'string' || resource.trim() === '') {
      refuse(
        from,
        target,
        'it names no resource (a catalog, catalog.schema or catalog.schema.table), and its agent grants nothing without one',
      );
    }
    return requireAccessMode(DATA_ACCESS)(settings, from, target);
  },
);

/** A link to a Unity Catalog table (`DataCatalogTableLink`). */
export const unityCatalogTableLink: IncomingLinkRule = ownLiveSystemOnly(
  requireAccessMode(DATA_ACCESS),
);

/** A link to an Artemis broker grants nothing: its queues and topics carry the access. */
export const artemisBrokerLink: IncomingLinkRule = (_settings, from, target) =>
  refuse(
    from,
    target,
    'a link to the broker grants nothing; link to one of its queues or topics',
  );

/**
 * A link to an Artemis queue or topic (`MessagingEntityLink`). Its agent reads
 * `accessMode`, else `access`.
 */
export const artemisDestinationLink: IncomingLinkRule = ownLiveSystemOnly(
  (settings, from, target) => {
    const access = settings.accessMode ?? settings.access;
    if (typeof access !== 'string' || !MESSAGING_ACCESS.includes(access)) {
      refuse(
        from,
        target,
        `access '${String(access)}' is not one of ${MESSAGING_ACCESS.join(', ')}, and its agent grants nothing for it`,
      );
    }
    return {...settings};
  },
);

/**
 * A link to a bucket (`ObjectStorageLink`). The agent serves bucket
 * credentials only to its managed Spark jobs (`FractalSparkJob`) of the
 * bucket's own Live System, so a link from any other component is refused.
 * Its engine reads only `access` (`read`, `write`, `read-write`) and refuses
 * `accessMode`, so a link in the catalog's vocabulary is translated
 * (`readWrite` is `read-write`).
 */
export const bucketLink: IncomingLinkRule = ownLiveSystemOnly(
  (settings, from, target) => {
    if (from.type !== BigData_PaaS_FractalSparkJob.offerType) {
      refuse(
        from,
        target,
        `its agent gives bucket credentials only to its managed Spark jobs (${BigData_PaaS_FractalSparkJob.offerType}), and '${from.id}' is a ${from.type}`,
      );
    }
    const {accessMode, ...rest} = settings;
    const out: Record<string, unknown> = {...rest};
    if (out.access === undefined && accessMode !== undefined) {
      requireAccessMode(DATA_ACCESS)(settings, from, target);
      out.access = accessMode === 'readWrite' ? 'read-write' : accessMode;
    } else if (accessMode !== undefined) {
      refuse(from, target, 'it sets both access and accessMode: set one');
    }
    if (typeof out.access !== 'string' || !BUCKET_ACCESS.includes(out.access)) {
      refuse(
        from,
        target,
        `access '${String(out.access)}' is not one of ${BUCKET_ACCESS.join(', ')}, and its engine grants nothing for it`,
      );
    }
    return out;
  },
);

const ACCESS_MODE_OF: Readonly<Record<string, string>> = {
  read: 'read',
  write: 'write',
  'read-write': 'readWrite',
};

/**
 * A link to an OpenSearch (`CatalogSearchLink`, or the older `SearchLink`):
 * its agent reads `accessMode` and `indexPattern` (default `<consumerId>-*`),
 * so `{access, indexPrefix}` is translated to them. A link that sets both
 * `access` and `accessMode` to different grants is refused: the agent reads
 * only `accessMode`, and the translation would silently replace it.
 */
export const openSearchLink: IncomingLinkRule = ownLiveSystemOnly(
  (settings, from, target) => {
    const refusal = searchLinkRefusal(settings);
    if (refusal !== undefined) {
      refuse(from, target, refusal);
    }
    const {access, indexPrefix, ...rest} = settings;
    if (
      access !== undefined &&
      settings.accessMode !== undefined &&
      ACCESS_MODE_OF[access as string] !== settings.accessMode
    ) {
      refuse(
        from,
        target,
        `access '${String(access)}' and accessMode '${String(settings.accessMode)}' disagree: set one`,
      );
    }
    const out: Record<string, unknown> = {...rest};
    if (access !== undefined) {
      out.accessMode = ACCESS_MODE_OF[access as string];
    }
    if (indexPrefix !== undefined) {
      out.indexPattern = `${indexPrefix as string}*`;
    }
    return out;
  },
);

/** The index pattern a consumer of an OpenSearch is granted, as its agent reads it. */
export const indexPatternOf = (
  consumerId: string,
  settings: Readonly<Record<string, unknown>>,
): string =>
  typeof settings.indexPattern === 'string' && settings.indexPattern !== ''
    ? settings.indexPattern
    : `${consumerId.toLowerCase()}-*`;

/** What precedes the first `*` of an index pattern. */
const literalPrefix = (pattern: string): string => pattern.split('*')[0];

/**
 * Whether one index may match both patterns, judged by their literal prefixes
 * as the agent judges it: it may answer yes for patterns apart after an inner
 * wildcard, never no for two that overlap.
 */
export const indexPatternsOverlap = (a: string, b: string): boolean => {
  const litA = literalPrefix(a);
  const litB = literalPrefix(b);
  const wildA = a.includes('*');
  const wildB = b.includes('*');
  if (wildA && wildB) {
    return litA.startsWith(litB) || litB.startsWith(litA);
  }
  if (wildB) {
    return a.startsWith(litB);
  }
  if (wildA) {
    return b.startsWith(litA);
  }
  return a === b;
};
