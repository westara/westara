/**
 * Holdings display name (Anzeigename) vs logbook event names.
 *
 * Rebuild must keep a captain-set nickname. Transaction names stay import
 * provenance and are only used when the holding has no display name yet.
 */

export function resolveRebuiltHoldingName(input: {
  metadataNameProvided?: boolean;
  metadataName?: string | null;
  existingName?: string | null;
  latestTransactionName?: string | null;
  instrumentName?: string | null;
}): string | null {
  if (input.metadataNameProvided) {
    return input.metadataName?.trim() || null;
  }
  return (
    input.existingName?.trim() ||
    input.latestTransactionName?.trim() ||
    input.instrumentName?.trim() ||
    null
  );
}
