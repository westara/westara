import { describe, expect, it } from "vitest";

import {
  cancellationAccountLinkNotice,
  cancellationAccountRecordedNotice,
  cancellationCallerReceipt,
} from "@/lib/billing/contract-cancellation-notice-shared";
import {
  buildCancellationMessage,
  cancellationCopy,
} from "@/lib/billing/contract-cancellation-shared";
import { expectFormalEsIt } from "@/lib/email/email-copy-parity-test-helpers";
import { APP_REQUEST_LOCALES } from "@/lib/i18n/app-request-locale-shared";
import { CAPTAIN_LOCALES } from "@/lib/i18n/config";

const RECEIVED = new Date("2026-10-11T21:40:00.000Z");
const END = new Date("2026-11-11T21:59:59.000Z");
const URL = "https://app.example.test/kuendigen/bestaetigen?token=abc";

/** Every sentence a locale can send, rendered with fixed facts. */
function renderedPack() {
  const pack: Record<string, Record<string, string>> = {};
  for (const locale of CAPTAIN_LOCALES) {
    const base = {
      locale,
      receivedAt: RECEIVED,
      plan: "solo" as const,
      kind: "ordinary" as const,
    };
    const known = buildCancellationMessage({ ...base, endAt: END });
    const unknown = buildCancellationMessage({ ...base, endAt: null });
    const refund = buildCancellationMessage({
      ...base,
      endAt: END,
      refund: { cents: 4950, currency: "eur" },
    });
    const caller = cancellationCallerReceipt(locale);
    const recorded = cancellationAccountRecordedNotice(locale);
    const link = cancellationAccountLinkNotice(locale, URL);
    const copy = cancellationCopy(locale);
    pack[locale] = {
      subject: known.subject,
      known: known.text,
      unknown: unknown.text,
      refund: refund.text,
      callerSubject: caller.subject,
      callerText: caller.text,
      recordedSubject: recorded.subject,
      recordedText: recorded.text,
      linkSubject: link.subject,
      // The URL is a fact, not copy. Drop it so only wording is compared.
      linkText: link.text.replace(URL, ""),
      planSolo: copy.plan.solo,
      planFamily: copy.plan.family,
      kindOrdinary: copy.kind.ordinary,
      kindExtraordinary: copy.kind.extraordinary,
    };
  }
  return pack;
}

describe("cancellation mail copy", () => {
  it("covers every app request locale", () => {
    expect([...CAPTAIN_LOCALES].sort()).toEqual(
      [...APP_REQUEST_LOCALES].sort(),
    );
  });

  it("has every sentence in every locale and no empty text", () => {
    const pack = renderedPack();
    for (const locale of CAPTAIN_LOCALES) {
      for (const [key, text] of Object.entries(pack[locale] ?? {})) {
        expect(text.trim().length, `${locale}.${key}`).toBeGreaterThan(0);
      }
    }
    const keys = Object.keys(pack.en ?? {}).sort();
    for (const locale of CAPTAIN_LOCALES) {
      expect(Object.keys(pack[locale] ?? {}).sort()).toEqual(keys);
    }
  });

  it("uses formal address in ES and IT", () => {
    expectFormalEsIt(renderedPack());
  });

  it("keeps the German legal copy word for word", () => {
    const de = renderedPack().de ?? {};
    expect(de.subject).toBe("Deine Kündigung ist eingegangen");
    expect(de.known).toBe(
      "Wir haben deine Kündigung am 11. Oktober 2026 um 23:40 Uhr erhalten. Vertrag: Solo. Art: ordentlich. Dein Vertrag endet am 11. November 2026; bis dahin bleibt alles nutzbar. Danach geht es mit Kostenlos weiter.",
    );
    expect(de.unknown).toBe(
      "Wir haben deine Kündigung am 11. Oktober 2026 um 23:40 Uhr erhalten. Vertrag: Solo. Art: ordentlich. Wir teilen dir das Vertragsende unverzüglich mit.",
    );
    expect(de.callerSubject).toBe("Deine Kündigungserklärung ist eingegangen");
    expect(de.callerText).toBe("Wir haben deine Kündigungserklärung erhalten.");
    expect(de.known).not.toMatch(/Free/);
  });
});
