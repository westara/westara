import { localBrandCategory } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import {
  payeeContainsSuggestions,
  payeeMatchesRule,
} from "@/lib/captain/budget/budget-rules-shared";

/** Longer ones carry street and town, so they would never match again. */
const LONGEST_NAME = 32;

/** Kinds of shops and bills, not brands: a rule would catch every one. */
const KIND_OF_SHOP =
  /^(?:apotheke|arzt|bäckerei|baeckerei|bar|barber|barbershop|bistro|caf[eé]|drogerie|friseur|frisör|hotel|kiosk|kita|landlord|metzgerei|miete|parfümerie|parfuemerie|pizzeria|praxis|restaurant|tankstelle|wohnung|zahnarzt)$/;

/**
 * Names a rule can look for, from the short one to the exact one, and which
 * one to offer first. The first word leads only when it is a known shop by
 * itself ("rewe"). In "deutsche bahn" or "star tankstelle" it is a common word
 * that would catch others too, so the longer name leads.
 */
export function budgetRowRuleNames(payee: string): {
  names: string[];
  first: string | null;
} {
  const matching = payeeContainsSuggestions(payee).filter((name) =>
    payeeMatchesRule(payee, name),
  );
  const short = matching.filter((name) => name.length <= LONGEST_NAME);
  const names = short.length > 0 ? short : matching.slice(0, 1);
  const [shortest, longer] = names;
  const known =
    localBrandCategory(shortest) != null && !KIND_OF_SHOP.test(shortest ?? "");
  return { names, first: (known ? shortest : (longer ?? shortest)) ?? null };
}
