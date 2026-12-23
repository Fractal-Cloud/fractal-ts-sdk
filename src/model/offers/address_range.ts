/** A block of consecutive addresses of one family, such as a CIDR range. */
export type AddressRange = {
  readonly family: 'IPv4' | 'IPv6';
  /** The first address of the block. */
  readonly start: bigint;
  /** The first address after the block. */
  readonly end: bigint;
};
