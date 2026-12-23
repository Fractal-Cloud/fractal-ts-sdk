/**
 * source_ranges.test.ts — the client address ranges of an endpoint published
 * outside its cluster: which are well formed, and which together admit every
 * address of a family.
 */
import {describe, it, expect} from 'vitest';
import {
  coveredFamily,
  sourceRangeProblem,
} from './offers/external_source_ranges';

describe('sourceRangeProblem', () => {
  it.each([
    '203.0.113.0/24',
    '198.51.100.7/32',
    '10.0.0.0/8',
    'fc00::/16',
    '2001:db8::/32',
    '2001:db8::1/128',
    '2001:db8:0:1:1:1:1:1/128',
    '2001:db8::1:0:0:1/128',
  ])('accepts %s', range => {
    expect(sourceRangeProblem(range)).toBeUndefined();
  });

  it.each([
    ['0.0.0.0/0', /admits every address/],
    ['::/0', /admits every address/],
    ['10.0.0.1/0', /admits every address|canonical/],
    ['10.0.0.0/7', /wider than \/8, the widest IPv4 range/],
    ['0.0.0.0/1', /wider than \/8/],
    ['fc00::/15', /wider than \/16, the widest IPv6 range/],
    ['::/1', /wider than \/16/],
    ['10.0.0.1/24', /canonical/],
    ['2001:DB8::/32', /canonical/],
    ['2001:0db8::/32', /canonical/],
    ['2001:db8:0:0:0:0:0:0/32', /canonical/],
    ['2001:db8::0:1:1:1:1:1/128', /canonical|not a CIDR/],
    ['::ffff:10.0.0.0/104', /IPv4-mapped/],
    ['::ffff:0.0.0.0/96', /IPv4-mapped/],
    ['::ffff:a00:0/104', /IPv4-mapped/],
    ['10.0.0.0', /not a CIDR/],
    ['10.0.0.0/33', /not a CIDR/],
    ['10.0.0.0/08', /canonical|not a CIDR/],
    ['010.0.0.0/8', /not a CIDR/],
    ['256.0.0.0/8', /not a CIDR/],
    ['::/129', /not a CIDR/],
    ['1::2::3/128', /not a CIDR/],
    ['1:2:3:4:5:6:7:8:9/128', /not a CIDR/],
    ['fe80::%eth0/64', /not a CIDR/],
    [' 10.0.0.0/8', /not a CIDR/],
    ['example.com/24', /not a CIDR/],
    ['', /not a CIDR/],
  ])('refuses %j', (range, why) => {
    expect(sourceRangeProblem(range)).toMatch(why);
  });
});

/** The 2^(32 - length) block holding every address but those under `length`. */
const allButLastV4 = [
  '0.0.0.0/1',
  '128.0.0.0/2',
  '192.0.0.0/3',
  '224.0.0.0/4',
  '240.0.0.0/5',
  '248.0.0.0/6',
  '252.0.0.0/7',
  '254.0.0.0/8',
];

describe('coveredFamily', () => {
  it.each([
    [['0.0.0.0/1', '128.0.0.0/1'], 'IPv4'],
    [['128.0.0.0/1', '0.0.0.0/1'], 'IPv4'],
    [['192.0.0.0/2', '0.0.0.0/2', '128.0.0.0/2', '64.0.0.0/2'], 'IPv4'],
    // Overlapping pieces, and one inside another.
    [['0.0.0.0/1', '64.0.0.0/2', '128.0.0.0/1', '10.0.0.0/8'], 'IPv4'],
    [[...allButLastV4, '255.0.0.0/8'], 'IPv4'],
    [['::/1', '8000::/1'], 'IPv6'],
    [['c000::/2', '4000::/2', '::/2', '8000::/2'], 'IPv6'],
    // One family covered, beside a narrow range of the other.
    [['203.0.113.0/24', '8000::/1', '::/1'], 'IPv6'],
  ])('says %j covers %s', (ranges, family) => {
    expect(coveredFamily(ranges)).toBe(family);
  });

  it.each([
    [[]],
    [['0.0.0.0/1']],
    [['128.0.0.0/1']],
    // The first address is left out.
    [
      [
        '0.0.0.1/32',
        '0.0.0.2/31',
        '0.0.0.4/30',
        '0.0.0.8/29',
        '0.0.0.16/28',
        '0.0.0.32/27',
        '0.0.0.64/26',
        '0.0.0.128/25',
        '0.0.1.0/24',
        '0.0.2.0/23',
        '0.0.4.0/22',
        '0.0.8.0/21',
        '0.0.16.0/20',
        '0.0.32.0/19',
        '0.0.64.0/18',
        '0.0.128.0/17',
        '0.1.0.0/16',
        '0.2.0.0/15',
        '0.4.0.0/14',
        '0.8.0.0/13',
        '0.16.0.0/12',
        '0.32.0.0/11',
        '0.64.0.0/10',
        '0.128.0.0/9',
        '1.0.0.0/8',
        '2.0.0.0/7',
        '4.0.0.0/6',
        '8.0.0.0/5',
        '16.0.0.0/4',
        '32.0.0.0/3',
        '64.0.0.0/2',
        '128.0.0.0/1',
      ],
    ],
    // The last block is left out.
    [allButLastV4],
    // One address in the middle is left out.
    [['0.0.0.0/1', '128.0.0.0/2', '192.0.0.0/3']],
    [['::/1']],
    [['::/1', 'c000::/2']],
    // Both families half covered do not add up.
    [['0.0.0.0/1', '8000::/1']],
  ])('says %j leaves an address out', ranges => {
    expect(coveredFamily(ranges)).toBeUndefined();
  });

  it('sees a single missing address at the very end', () => {
    // Every IPv4 address but 255.255.255.255.
    const ranges: string[] = [];
    for (let length = 1; length <= 32; length++) {
      const start = (2n ** 32n - 2n ** BigInt(33 - length)) as bigint;
      const octets = [24n, 16n, 8n, 0n].map(s => (start >> s) & 255n);
      ranges.push(`${octets.join('.')}/${length}`);
    }
    expect(coveredFamily(ranges)).toBeUndefined();
    expect(coveredFamily([...ranges, '255.255.255.255/32'])).toBe('IPv4');
  });
});
