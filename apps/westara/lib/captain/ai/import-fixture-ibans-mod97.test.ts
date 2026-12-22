/**
 * #360 S3-16 / S3-20: the import-hardening fixture accounts carry synthetic
 * IBANs that pass mod97 (bank code 00000000), so the create-from-file path
 * keeps them like a real statement IBAN. Synthetic only.
 */
import { describe, expect, it } from "vitest";
import {
  ibanMod97Valid,
  isValidIbanFormat,
  normalizeIban,
} from "@/lib/captain/accounts/account-iban-shared";
import { SYNTH_ACCOUNTS } from "@/lib/captain/ai/__fixtures__/import-hardening/gen-import-fixtures";

describe("fixture account IBANs are mod97-valid synthetic", () => {
  for (const [key, account] of Object.entries(SYNTH_ACCOUNTS)) {
    it(key, () => {
      const iban = normalizeIban(account.iban) ?? "";
      expect(ibanMod97Valid(iban)).toBe(true);
      expect(isValidIbanFormat(account.iban)).toBe(true);
      // Obviously fake: German, bank code and account all zeros but the tail.
      expect(iban).toMatch(/^DE\d{2}0{16}\d{2}$/);
    });
  }

  it("each fixture account has its own IBAN", () => {
    const ibans = Object.values(SYNTH_ACCOUNTS).map((a) => a.iban);
    expect(new Set(ibans).size).toBe(ibans.length);
  });
});
