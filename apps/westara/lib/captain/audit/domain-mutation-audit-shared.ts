/**
 * Staff dogfood mutation trail — action names only (client-safe).
 * Payloads stay metadata-only: ids, categories, counts — never amounts.
 */

export const DOMAIN_MUTATION_ACTIONS = [
  "data.budget_tx.create",
  "data.budget_tx.update",
  "data.budget_tx.delete",
  "data.budget_tx.bulk_create",
  "data.budget_tx.bulk_delete",
  "data.budget_tx.bulk_update",
  "data.budget_tx.split",
  "data.budget_tx.unsplit",
  "data.budget_tx.receipt",
  "data.budget_entry.create",
  "data.budget_entry.update",
  "data.budget_entry.delete",
  "data.budget_entry.delete_line",
  "data.budget_entry.clear_year",
  "data.budget_rule.create",
  "data.budget_rule.update",
  "data.budget_rule.delete",
  "data.budget_rule.starter_seed",
  "data.account.create",
  "data.account.update",
  "data.account.delete",
  "data.account.merge",
  "data.account.bulk_create",
  "data.clear.budget",
  "data.clear.portfolio",
  "data.import.workbook",
] as const;

export type DomainMutationAction = (typeof DOMAIN_MUTATION_ACTIONS)[number];

/** Staff dogfood prefix shown under Ops audit → Data (not logbook/holdings). */
export const DATA_AUDIT_ACTION_PREFIX = "data." as const;

export function isDataAuditAction(action: string): boolean {
  return action.startsWith(DATA_AUDIT_ACTION_PREFIX);
}

/**
 * Keys that must never land in data.* audit metadata (money, payee, bank ids).
 * Matching is case-insensitive on key names (and nested keys are dropped entirely
 * when the parent is stripped).
 */
const FORBIDDEN_METADATA_KEY_RE =
  /amount|price|balance|payee|iban|value|eur|usd|cost|quantity|qty|zpub|secret|password|token|fingerprint/i;

/** Drop monetary / PII-ish keys so dogfood stays metadata-safe by construction. */
export function sanitizeDomainMutationMetadata(
  metadata: Record<string, unknown> | undefined,
): Record<string, unknown> {
  if (!metadata) return {};
  const out: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(metadata)) {
    if (FORBIDDEN_METADATA_KEY_RE.test(key)) continue;
    if (value === undefined) continue;
    // Only allow plain JSON-ish scalars + shallow arrays of scalars.
    if (
      value === null ||
      typeof value === "string" ||
      typeof value === "number" ||
      typeof value === "boolean"
    ) {
      out[key] = value;
      continue;
    }
    if (Array.isArray(value)) {
      const scalars = value.filter(
        (item) =>
          item === null ||
          typeof item === "string" ||
          typeof item === "number" ||
          typeof item === "boolean",
      );
      if (scalars.length > 0) out[key] = scalars.slice(0, 50);
    }
  }
  return out;
}
