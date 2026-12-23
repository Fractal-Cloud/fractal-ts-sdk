/**
 * offers/external_source_ranges.ts — the client address ranges (CIDRs) of an
 * endpoint published outside its cluster: which the agent can enforce, and
 * whether a list of them admits every address of a family.
 *
 * A range is written in canonical form, as the agent requires: no host bits,
 * IPv4 in plain decimal, IPv6 in lower case with its longest run of zero groups
 * shortened to `::`. An IPv4-mapped IPv6 range is not accepted by the agent in
 * any spelling; write the IPv4 range.
 */
import type {AddressRange} from './address_range';

const BITS: Readonly<Record<AddressRange['family'], number>> = {
  IPv4: 32,
  IPv6: 128,
};

const IPV4 =
  /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

const toBigInt = (groups: readonly number[], width: bigint): bigint =>
  groups.reduce((all, group) => (all << width) | BigInt(group), 0n);

const parseIpv4 = (text: string): bigint | undefined =>
  IPV4.test(text) ? toBigInt(text.split('.').map(Number), 8n) : undefined;

/** The groups of one side of `::`, a trailing dotted quad as two of them. */
const parseGroups = (text: string): number[] | undefined => {
  if (text === '') {
    return [];
  }
  const parts = text.split(':');
  const groups: number[] = [];
  for (const [i, part] of parts.entries()) {
    const quad = i === parts.length - 1 ? parseIpv4(part) : undefined;
    if (quad !== undefined) {
      groups.push(Number(quad >> 16n), Number(quad & 0xffffn));
    } else if (/^[0-9a-fA-F]{1,4}$/.test(part)) {
      groups.push(parseInt(part, 16));
    } else {
      return undefined;
    }
  }
  return groups;
};

const parseIpv6 = (text: string): bigint | undefined => {
  const sides = text.split('::');
  if (sides.length > 2) {
    return undefined;
  }
  const head = parseGroups(sides[0]);
  const tail = sides.length === 2 ? parseGroups(sides[1]) : [];
  if (head === undefined || tail === undefined) {
    return undefined;
  }
  const zeros = 8 - head.length - tail.length;
  if (sides.length === 2 ? zeros < 1 : zeros !== 0) {
    return undefined;
  }
  return toBigInt([...head, ...new Array<number>(zeros).fill(0), ...tail], 16n);
};

/** RFC 5952: the longest run of two or more zero groups, the first of equals. */
const formatIpv6 = (address: bigint): string => {
  const groups = Array.from({length: 8}, (_, i) =>
    Number((address >> BigInt(16 * (7 - i))) & 0xffffn),
  );
  let best = {at: 0, length: 0};
  for (let i = 0; i < 8; i++) {
    let length = 0;
    while (groups[i + length] === 0) {
      length++;
    }
    if (length > best.length) {
      best = {at: i, length};
    }
  }
  const hex = (part: number[]) => part.map(g => g.toString(16)).join(':');
  return best.length < 2
    ? hex(groups)
    : `${hex(groups.slice(0, best.at))}::${hex(groups.slice(best.at + best.length))}`;
};

const formatIpv4 = (address: bigint): string =>
  [24n, 16n, 8n, 0n].map(shift => (address >> shift) & 255n).join('.');

/** `text` as a range, or why it is not one the agent accepts. */
const parseRange = (text: string): AddressRange | string => {
  const match = /^([^/]+)\/(\d{1,3})$/.exec(text);
  const host = match?.[1] ?? '';
  const family: AddressRange['family'] = host.includes(':') ? 'IPv6' : 'IPv4';
  const address = family === 'IPv6' ? parseIpv6(host) : parseIpv4(host);
  const length = Number(match?.[2]);
  if (match === null || address === undefined || length > BITS[family]) {
    return `'${text}' is not a CIDR range, such as 203.0.113.0/24`;
  }
  const size = 1n << BigInt(BITS[family] - length);
  const start = address - (address % size);
  // ::ffff:0:0/96 and everything inside it.
  if (family === 'IPv6' && length >= 96 && start >> 32n === 0xffffn) {
    return `'${text}' is an IPv4-mapped IPv6 range, which the agent does not accept: write the IPv4 range`;
  }
  if (length === 0) {
    return `'${text}' admits every address: name the client ranges`;
  }
  const format = family === 'IPv6' ? formatIpv6 : formatIpv4;
  const canonical = `${format(start)}/${length}`;
  if (canonical !== text) {
    return `'${text}' is not in canonical form: write '${canonical}'`;
  }
  return {family, start, end: start + size};
};

/**
 * The shortest prefix of a single range, so that no one range is wider than a
 * /8 of IPv4 or a /16 of IPv6. This limit is the SDK's own for now:
 * aria-agent-fractalcloud v0.2.1 does not enforce it.
 */
const SHORTEST_PREFIX: Readonly<Record<AddressRange['family'], number>> = {
  IPv4: 8,
  IPv6: 16,
};

/** Why `text` is refused as a source range, or undefined when it is taken. */
export const sourceRangeProblem = (text: string): string | undefined => {
  const range = parseRange(text);
  if (typeof range === 'string') {
    return range;
  }
  const limit = SHORTEST_PREFIX[range.family];
  return Number(text.slice(text.indexOf('/') + 1)) < limit
    ? `'${text}' is wider than /${limit}, the widest ${range.family} range the SDK accepts`
    : undefined;
};

/**
 * The family whose every address the ranges admit between them, or undefined
 * when each family keeps at least one address out. Ranges may overlap and come
 * in any order; one that is not well formed counts for nothing. The width
 * limit of a single range plays no part here.
 */
export const coveredFamily = (
  ranges: readonly string[],
): AddressRange['family'] | undefined => {
  const parsed = ranges
    .map(parseRange)
    .filter((r): r is AddressRange => typeof r !== 'string')
    .sort((a, b) => (a.start < b.start ? -1 : a.start > b.start ? 1 : 0));
  return (['IPv4', 'IPv6'] as const).find(family => {
    // The first address not yet admitted.
    let next = 0n;
    for (const range of parsed) {
      if (range.family !== family) {
        continue;
      }
      if (range.start > next) {
        return false;
      }
      next = range.end > next ? range.end : next;
    }
    return next === 1n << BigInt(BITS[family]);
  });
};
