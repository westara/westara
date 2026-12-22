/** How the Übersicht loading crane may move. */
export type BridgeCraneMotion = "still" | "follow" | "pass";

/**
 * A fine pointer always follows the cursor, including reduced motion.
 * A phone gets one pass, then a finger. Reduced motion on a phone skips the pass.
 */
export function bridgeCraneMotion(input: {
  reduce: boolean;
  finePointer: boolean;
}): BridgeCraneMotion {
  if (input.finePointer) return "follow";
  if (input.reduce) return "still";
  return "pass";
}

/** Pointer position as a percentage of the crane box. Outside the box is allowed. */
export function bridgeCraneLightPercent(
  origin: number,
  size: number,
  client: number,
): number {
  if (size <= 0) return 50;
  return ((client - origin) / size) * 100;
}
