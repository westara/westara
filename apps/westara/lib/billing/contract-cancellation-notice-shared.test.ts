import { describe, expect, it } from "vitest";

import {
  cancellationAccountLinkNotice,
  cancellationAccountRecordedNotice,
  cancellationCallerReceipt,
} from "@/lib/billing/contract-cancellation-notice-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const URL = "https://app.example.test/kuendigen/bestaetigen?token=abc";

describe("cancellation caller receipt", () => {
  it("is the same text for every address and names no plan, date, or refund", () => {
    for (const locale of CAPTAIN_LOCALES) {
      const first = cancellationCallerReceipt(locale);
      const second = cancellationCallerReceipt(locale);
      expect(second).toEqual(first);
      expect(first.text).toBe(first.text.trim());
      expect(first.text.length).toBeGreaterThan(10);
      expect(`${first.subject}\n${first.text}`).not.toMatch(/\d/);
      expect(`${first.subject}\n${first.text}`).not.toMatch(
        /solo|family|refund|erstatt|€|\$/i,
      );
      const recorded = cancellationAccountRecordedNotice(locale);
      expect(recorded.text).not.toContain("http");
      expect(recorded.text).not.toMatch(/@/);
      const linked = cancellationAccountLinkNotice(locale, URL);
      expect(linked.text).toContain(URL);
      expect(linked.text).not.toMatch(/@/);
    }
  });
});
