/**
 * Which bank an account belongs to, read from what people call it.
 * Only the banks whose export files Westara recognises.
 */

const BANK_WORDS = {
  dkb: /\bdkb\b/i,
  ing: /\bing(-?diba)?\b/i,
  n26: /\bn26\b/i,
  wise: /\bwise\b/i,
  revolut: /revolut/i,
  commerzbank: /commerzbank/i,
  comdirect: /comdirect/i,
  sparkasse: /sparkasse|\bspk\b/i,
  volksbank: /volksbank|raiffeisen|\bvr[- ]?bank\b/i,
} as const satisfies Record<string, RegExp>;

export type KnownBank = keyof typeof BANK_WORDS;

type NamedAccount = {
  name?: string | null;
  institutionName?: string | null;
};

/** Null when no bank is named, or more than one. */
export function accountKnownBank(account: NamedAccount): KnownBank | null {
  const text = `${account.institutionName ?? ""} ${account.name ?? ""}`;
  const banks = (Object.keys(BANK_WORDS) as KnownBank[]).filter((bank) =>
    BANK_WORDS[bank].test(text),
  );
  return banks.length === 1 ? (banks[0] ?? null) : null;
}

/** A file layout is a bank's own, or one that many banks share (CSV, CAMT). */
export function knownBankOfFileFormat(
  format: string | null | undefined,
): KnownBank | null {
  return format && Object.hasOwn(BANK_WORDS, format)
    ? (format as KnownBank)
    : null;
}
