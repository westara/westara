/**
 * Ops synthetic QA seed allowlist (Portemonnaie S5 and marketplace QA).
 *
 * The frozen code set is the gate. `PORTEMONNAIE_QA_HOUSEHOLD_IDS` is an
 * optional comma/whitespace separated list of extra household UUIDs, unioned
 * in while the env is still set. Only well-formed UUIDs count; anything else
 * is ignored, so a typo or a wildcard can never widen who may receive the
 * seed. An empty or missing env leaves only the code set. It does not gate
 * the product Portemonnaie feature.
 *
 * The prod QA household is the one used for qa1 seeds. It is not a secret.
 */
const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** Households that may receive Ops QA seeds when the env var is unset. */
export const OPS_QA_SEED_HOUSEHOLD_IDS = [
  "bea64585-02ef-421e-b709-14b1c2fd0d1e",
] as const;

export function parsePortemonnaieQaHouseholdIds(
  raw: string | null | undefined,
): ReadonlySet<string> {
  if (!raw) return new Set();
  return new Set(
    raw
      .split(/[\s,;]+/)
      .map((part) => part.trim().toLowerCase())
      .filter((part) => UUID_RE.test(part)),
  );
}

/**
 * Code allowlist, plus any UUIDs still listed in
 * `PORTEMONNAIE_QA_HOUSEHOLD_IDS`. Omitted or undefined reads that env.
 * An empty value adds nothing.
 */
export function opsQaSeedHouseholdAllowlist(
  rawEnv: string | null | undefined = process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS,
): ReadonlySet<string> {
  const allow = new Set<string>();
  for (const id of OPS_QA_SEED_HOUSEHOLD_IDS) {
    const normalized = id.trim().toLowerCase();
    if (UUID_RE.test(normalized)) allow.add(normalized);
  }
  for (const id of parsePortemonnaieQaHouseholdIds(rawEnv)) allow.add(id);
  return allow;
}
