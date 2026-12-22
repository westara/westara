/** Client-safe miner flip detection. */

export const MINER_SYMBOLS = new Set([
  "RIOT",
  "MARA",
  "CLSK",
  "HUT",
  "BITF",
  "CIFR",
  "IREN",
  "WULF",
  "CORZ",
  "BTBT",
  "HIVE",
  "ARBK",
]);

export function isMinerSymbol(symbol: string): boolean {
  return MINER_SYMBOLS.has(symbol.toUpperCase());
}

/**
 * Flag miners diverging from BTC momentum — strong BTC with weak miner,
 * or miner score lagging BTC by 15+ points.
 */
export function detectMinerFlip(
  symbol: string,
  minerScore: number | null,
  btcScore: number | null,
): boolean {
  if (!isMinerSymbol(symbol)) return false;
  if (minerScore == null || btcScore == null) return false;

  if (btcScore >= 70 && minerScore < 50) return true;
  if (btcScore - minerScore >= 15) return true;
  return false;
}
