import { describe, expect, it } from "vitest";

import { invoiceReceiptCopy } from "@/lib/billing/invoice-receipt-email-shared";
import { welcomeE0Copy } from "@/lib/captain/comms/welcome-email-shared";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";

function placeholders(value: unknown): string[] {
  return (JSON.stringify(value).match(/\{[a-z]+\}/g) ?? []).sort();
}

function keyShape(value: unknown): string {
  return JSON.stringify(value, (_k, v) => (typeof v === "string" ? "" : v));
}

describe("welcome + invoice copy parity", () => {
  it("covers all 11 locales", () => {
    expect(APP_REQUEST_LOCALES).toHaveLength(11);
  });

  for (const locale of APP_REQUEST_LOCALES) {
    it(`${locale}: own copy, same keys and placeholders as EN`, () => {
      for (const pick of [welcomeE0Copy, invoiceReceiptCopy]) {
        const en = pick("en");
        const copy = pick(locale);
        expect(keyShape(copy)).toBe(keyShape(en));
        expect(placeholders(copy)).toEqual(placeholders(en));
        for (const v of Object.values(copy)) {
          if (typeof v === "string") expect(v.trim().length).toBeGreaterThan(0);
        }
        if (locale !== "en") expect(copy.subject).not.toBe(en.subject);
      }
    });
  }

  it("ES and IT use the formal register", () => {
    const es = JSON.stringify([welcomeE0Copy("es"), invoiceReceiptCopy("es")]);
    const it_ = JSON.stringify([welcomeE0Copy("it"), invoiceReceiptCopy("it")]);
    expect(es).not.toMatch(/\b(tú|tu|tus|te|ti)\b/i);
    expect(es).toMatch(/\b(su|le)\b/);
    expect(it_).not.toMatch(/\b(tuo|tua|tuoi|tue|ti)\b/i);
    expect(it_).toMatch(/\b(Sua|Suo|Lei|La|Le)\b/);
  });
});
