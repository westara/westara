/**
 * Merge AIS catalogs from more than one adapter.
 * First catalog row wins (finAPI before BANKSapi). Pure — no HTTP.
 */

export type AggregationMergeableInstitution = {
  id: string;
  name: string;
  bic: string | null;
  blz: string | null;
  provider?: string | null;
};

/** German BLZ is 8 digits; BIC is 8 or 11. Never collapse unknown names. */
export function aggregationInstitutionDedupeKey(
  inst: AggregationMergeableInstitution,
): string {
  const blz = inst.blz?.replace(/\D/g, "") ?? "";
  if (blz.length >= 8) return `blz:${blz}`;
  const bic = inst.bic?.replace(/\s+/g, "").toUpperCase() ?? "";
  if (bic.length >= 8) return `bic:${bic}`;
  const provider = inst.provider?.trim() || "_";
  return `id:${provider}:${inst.id}`;
}

/**
 * Concatenate adapter batches in catalog order, drop later duplicates.
 * Each batch is already stamped with that adapter's provider.
 */
export function mergeAggregationInstitutionLists<
  T extends AggregationMergeableInstitution,
>(batches: readonly (readonly T[])[]): T[] {
  const out: T[] = [];
  const seen = new Set<string>();
  for (const batch of batches) {
    for (const inst of batch) {
      const key = aggregationInstitutionDedupeKey(inst);
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(inst);
    }
  }
  return out;
}
