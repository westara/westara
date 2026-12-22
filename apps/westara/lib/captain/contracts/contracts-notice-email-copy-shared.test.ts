import { describe, expect, it } from "vitest";

import { CONTRACT_NOTICE_EMAIL_COPY } from "@/lib/captain/contracts/contracts-notice-email-copy-shared";
import {
  expectCopyParity,
  expectFormalEsIt,
} from "@/lib/email/email-copy-parity-test-helpers";

describe("contract notice email copy", () => {
  it("has every key in every locale with matching placeholders", () => {
    expectCopyParity(CONTRACT_NOTICE_EMAIL_COPY);
  });

  it("uses formal address in ES and IT", () => {
    expectFormalEsIt(CONTRACT_NOTICE_EMAIL_COPY);
  });

  it("never pitches a cancel service and keeps Westara untranslated", () => {
    for (const pack of Object.values(CONTRACT_NOTICE_EMAIL_COPY)) {
      expect(pack.whisper).toContain("Westara");
      expect(JSON.stringify(pack)).not.toMatch(/Kündigungsservice/);
    }
  });
});
