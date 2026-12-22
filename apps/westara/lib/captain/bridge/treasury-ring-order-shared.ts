/**
 * Header mini-ring and the Konten net-worth ring.
 * Slices run equities, then cash, then Bitcoin, then XBT, clockwise from 9 o'clock.
 * A zero XBT weight draws no slice.
 */

export const TREASURY_RING_SLICE_ORDER = [
  "equities",
  "cash",
  "btc",
  "xbt",
] as const;

export type TreasuryRingSlice = (typeof TREASURY_RING_SLICE_ORDER)[number];

/** Header donut degrees. -90 is 9 o'clock. Larger angles run clockwise. */
export const TREASURY_RING_START_DEG = -90;

/**
 * Konten arcs use a circle share. 0 is 12 o'clock and the share grows clockwise.
 * That is the same clock as the header degrees.
 */
export function treasuryRingShareFromDeg(angleDeg: number): number {
  const turns = angleDeg / 360;
  return ((turns % 1) + 1) % 1;
}

export function treasuryRingStartShare(): number {
  return treasuryRingShareFromDeg(TREASURY_RING_START_DEG);
}
