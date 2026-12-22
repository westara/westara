import { inferAggregationKindFromProductName } from "../apps/westara/lib/captain/account-aggregation/account-aggregation-shared";

export type ReclassifyRow = {
  id: string;
  userId: string;
  householdId: string | null;
  name: string;
  ibanLast4: string | null;
  aisRemoteKind: string | null;
  isWalletCandidate: boolean;
};

/** bank_cash row that is really a credit card. */
export function looksLikeCreditCard(
  row: Pick<ReclassifyRow, "name" | "aisRemoteKind">,
): boolean {
  if (row.aisRemoteKind?.trim().toLowerCase() === "card") return true;
  return inferAggregationKindFromProductName(row.name) === "card";
}

/** Last 4 digits: iban_last4 first, else the last 4-digit run in the name. */
export function cardLast4(
  row: Pick<ReclassifyRow, "name" | "ibanLast4">,
): string | null {
  const own = row.ibanLast4?.replace(/\D/g, "") ?? "";
  if (own.length >= 4) return own.slice(-4);
  const runs = row.name.match(/\d{4}/g);
  return runs ? runs[runs.length - 1] : null;
}

export type ReclassifyPlan = {
  toCreditCard: string[];
  duplicateCardPairs: number;
  membersWithWallets: { zero: number; one: number; many: number };
  flagPortemonnaie: string[];
};

export function planReclassify(rows: readonly ReclassifyRow[]): ReclassifyPlan {
  const cards = rows.filter(looksLikeCreditCard);
  const byKey = new Map<string, number>();
  for (const c of cards) {
    const last4 = cardLast4(c);
    if (!last4) continue;
    const key = `${c.householdId ?? c.userId}|${last4}`;
    byKey.set(key, (byKey.get(key) ?? 0) + 1);
  }
  let duplicateCardPairs = 0;
  for (const n of byKey.values()) if (n > 1) duplicateCardPairs += n - 1;

  const cardIds = new Set(cards.map((c) => c.id));
  const walletsByMember = new Map<string, string[]>();
  for (const r of rows) {
    const list = walletsByMember.get(r.userId) ?? [];
    if (r.isWalletCandidate && !cardIds.has(r.id)) list.push(r.id);
    walletsByMember.set(r.userId, list);
  }
  const membersWithWallets = { zero: 0, one: 0, many: 0 };
  const flagPortemonnaie: string[] = [];
  for (const list of walletsByMember.values()) {
    if (list.length === 0) membersWithWallets.zero += 1;
    else if (list.length === 1) {
      membersWithWallets.one += 1;
      flagPortemonnaie.push(list[0]);
    } else membersWithWallets.many += 1;
  }
  return {
    toCreditCard: [...cardIds],
    duplicateCardPairs,
    membersWithWallets,
    flagPortemonnaie,
  };
}
