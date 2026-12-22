/**
 * Split a catalog price line into Apple/xAI hierarchy:
 * hero amount + quiet period caption.
 *
 * Accepts marketing copy and live GTM strings:
 *   "€12.99/mo · €99/yr"
 *   "12,99 €/Mon. · 99 €/Jahr"
 *   "0 €"
 */

export type SplitPlanPriceLine = {
  hero: string;
  caption: string | null;
};

export function splitPlanPriceLine(
  price: string | null | undefined,
): SplitPlanPriceLine {
  const t = price?.trim() ?? "";
  if (!t) return { hero: "", caption: null };

  const parts = t.split(/\s*·\s*/);
  const monthly = parts[0]?.trim() || t;
  const rest = parts.slice(1).join(" · ").trim();

  const slash = monthly.lastIndexOf("/");
  if (slash > 0 && slash < monthly.length - 1) {
    const amount = monthly.slice(0, slash).trim();
    const period = monthly.slice(slash).trim();
    if (amount && /\d/.test(amount)) {
      const caption = rest ? `${period} · ${rest}` : period;
      return { hero: amount, caption };
    }
  }

  return { hero: monthly, caption: rest || null };
}
