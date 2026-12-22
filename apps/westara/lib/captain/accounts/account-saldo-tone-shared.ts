/** Stock saldo: crimson when overdrawn, muted empty, otherwise foreground. */

export const ACCOUNT_SALDO_NEGATIVE_CLASS = "text-[var(--captain-crimson)]";
export const ACCOUNT_SALDO_ZERO_CLASS = "text-muted-foreground";
export const ACCOUNT_SALDO_POSITIVE_CLASS = "text-foreground";

export function accountSaldoToneClass(value: number): string {
  if (!Number.isFinite(value) || value === 0) return ACCOUNT_SALDO_ZERO_CLASS;
  return value < 0
    ? ACCOUNT_SALDO_NEGATIVE_CLASS
    : ACCOUNT_SALDO_POSITIVE_CLASS;
}
