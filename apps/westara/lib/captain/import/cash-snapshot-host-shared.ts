/**
 * Which account types may take a cash balance snapshot. Credit cards sync
 * their (negative) balance like Giro; the cardAccountNotPositive guard in
 * cash-snapshot.ts still refuses a positive card balance.
 */
export function cashSnapshotHostOk(
  balanceHost: "cash" | "membership",
  accountType: string | null | undefined,
): boolean {
  if (balanceHost === "membership") {
    return accountType === "membership" || accountType === "other";
  }
  return accountType === "bank_cash" || accountType === "credit_card";
}
