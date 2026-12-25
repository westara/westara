/**
 * Fictional German IBANs. Check digits use the same mod-97 the app stores by.
 * The full IBAN is for validation only. Showcase persistence keeps last4 only
 * (it reads `ibanLast4` from parseIbanForStorage and drops the full IBAN).
 */

import {
  isValidIbanFormat,
  parseIbanForStorage,
} from "@/lib/captain/accounts/account-iban-shared";

/** ISO 13616: 98 − (BBAN + DE00) mod 97. */
export function germanIban(blz: string, account10: string): string {
  if (!/^\d{8}$/.test(blz)) {
    throw new Error("Showcase BLZ must be 8 digits");
  }
  if (!/^\d{10}$/.test(account10)) {
    throw new Error("Showcase account number must be 10 digits");
  }
  const expanded = `${blz}${account10}131400`;
  let remainder = 0;
  for (const digit of expanded) {
    remainder = (remainder * 10 + Number(digit)) % 97;
  }
  const check = String(98 - remainder).padStart(2, "0");
  return `DE${check}${blz}${account10}`;
}

export function showcaseIbanForStorage(
  blz: string,
  account10: string,
): { iban: null; ibanLast4: string; full: string } {
  const full = germanIban(blz, account10);
  if (!isValidIbanFormat(full)) {
    throw new Error("Showcase IBAN failed the app check");
  }
  // Showcase rows keep last4 only: read just `ibanLast4`, never `stored.iban`.
  const { ibanLast4 } = parseIbanForStorage(full);
  if (!ibanLast4) {
    throw new Error("Showcase IBAN storage must keep last4");
  }
  return { iban: null, ibanLast4, full };
}
