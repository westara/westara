/** Six-digit code in the sign-in letter. The link beside it stays the main way in. */
export const EMAIL_CODE_LENGTH = 6;

/** Only the digits: people paste "482 913" or type a dash. */
export function emailCodeDigits(raw: string): string {
  return raw.replace(/\D/g, "").slice(0, EMAIL_CODE_LENGTH);
}

export function isEmailCode(value: unknown): value is string {
  return typeof value === "string" && /^\d{6}$/.test(value);
}
