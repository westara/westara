import { describe, expect, it } from "vitest";

import {
  buildContractLateRefundNoticeEmail,
  buildContractRequestReceiptEmail,
  buildContractRequestSupportEmail,
  type ContractRequestEmailCopy,
  contractShortNoticeObjectionLine,
} from "@/lib/billing/contract-request-email-shared";
import type { ContractRequestReceipt } from "@/lib/billing/contract-request-shared";
import da from "@/messages/da.json";
import de from "@/messages/de.json";
import el from "@/messages/el.json";
import en from "@/messages/en.json";
import es from "@/messages/es.json";
import fr from "@/messages/fr.json";
import it_ from "@/messages/it.json";
import nl from "@/messages/nl.json";
import pl from "@/messages/pl.json";
import pt from "@/messages/pt.json";
import ru from "@/messages/ru.json";

const receipt: ContractRequestReceipt = {
  reference: "ABCDEF1234",
  type: "cancel",
  kind: "ordinary",
  extraordinaryWithoutReason: false,
  submittedAt: "2026-09-27T10:00:00.000Z",
  name: "Anna <b>",
  email: "anna@example.com",
  confirmationEmail: "anna@example.com",
  plan: "family",
  contractRef: null,
  requestedDate: null,
  orderDate: null,
  reason: null,
};

const copyDe = de.contractRequests as unknown as ContractRequestEmailCopy;
const copyEn = en.contractRequests as unknown as ContractRequestEmailCopy;

function build(
  outcome: Parameters<typeof buildContractRequestReceiptEmail>[0]["outcome"],
  over: Partial<ContractRequestReceipt> = {},
  copy = copyDe,
  locale = "de",
) {
  return buildContractRequestReceiptEmail({
    receipt: { ...receipt, ...over },
    outcome,
    copy,
    locale,
    assetOrigin: "https://app.example.test",
    providerLine: "Westara GbR, Musterstr. 1, support@westara.io",
  });
}

describe("contract receipt email", () => {
  it("contains timestamp, data, the button used, and the end date", () => {
    const mail = build({
      kind: "cancel_scheduled",
      endAt: new Date("2026-10-20T08:00:00Z"),
    });
    expect(mail.subject).toBe("Bestätigung deiner Kündigung – Westara");
    expect(mail.text).toContain("27. September 2026");
    expect(mail.text).toContain("ABCDEF1234");
    expect(mail.text).toContain("Familie");
    expect(mail.text).toContain("„jetzt kündigen“");
    expect(mail.text).toContain("20. Oktober 2026");
    expect(mail.text).toContain("support@westara.io");
  });

  it("uses informal du in German", () => {
    const mail = build({ kind: "cancel_pending" });
    expect(mail.text).toMatch(/\bdeine?\b/);
    expect(mail.text).not.toMatch(/\bIhre?\b/);
  });

  it("says the end date follows when unknown", () => {
    const mail = build({ kind: "cancel_pending" });
    expect(mail.text).toContain(copyDe.email.cancelPending);
  });

  it("neutral acknowledgement (other confirmation address) carries no contract data", () => {
    const mail = build(
      { kind: "see_account_email" },
      { contractRef: "K-4711", reason: "Umzug", kind: "extraordinary" },
    );
    expect(mail.subject).toBe(copyDe.email.neutralSubject);
    expect(mail.text).toContain("27. September 2026");
    for (const leak of [
      "Anna",
      "anna@example.com",
      "ABCDEF1234",
      "K-4711",
      "Umzug",
      "Familie",
      copyDe.email.objectionCta,
    ]) {
      expect(mail.text).not.toContain(leak);
      expect(mail.html).not.toContain(leak);
    }
    expect(mail.text).not.toMatch(/endet am/);
  });

  it("account receipt carries the „Das war ich nicht“ link (ordinary → keep plan)", () => {
    const mail = buildContractRequestReceiptEmail({
      receipt,
      outcome: {
        kind: "cancel_scheduled",
        endAt: new Date("2026-10-20T08:00:00Z"),
      },
      copy: copyDe,
      locale: "de",
      assetOrigin: "https://app.example.test",
      providerLine: "Westara GbR",
      objectionUrl: "https://app.example.test/einwand?token=v1.x",
    });
    expect(mail.text).toContain("Das war ich nicht – Abo behalten");
    expect(mail.text).toContain(copyDe.email.objectionCancel);
    expect(mail.html).toContain(
      'href="https://app.example.test/einwand?token=v1.x"',
    );
  });

  it("pending (withdrawal) receipt link says we will not carry it out", () => {
    const mail = buildContractRequestReceiptEmail({
      receipt: { ...receipt, type: "withdraw" },
      outcome: { kind: "withdraw_pending" },
      copy: copyDe,
      locale: "de",
      assetOrigin: "https://app.example.test",
      providerLine: "Westara GbR",
      objectionUrl: "https://app.example.test/einwand?token=v1.y",
    });
    expect(mail.text).toContain(copyDe.email.objectionPending);
  });

  it("yearly refund amount appears when calculated", () => {
    const mail = build({
      kind: "cancel_scheduled",
      endAt: new Date("2026-11-30T22:59:59Z"),
      refundCents: 3000,
      currency: "eur",
    });
    expect(mail.text).toMatch(/30,00\s€/u);
  });

  it("withdrawal receipt names the withdrawal button and refund", () => {
    const mail = build(
      {
        kind: "withdraw_ended",
        endAt: new Date("2026-09-27T10:00:00Z"),
        refundCents: 999,
        currency: "eur",
      },
      { type: "withdraw" },
      copyEn,
      "en",
    );
    expect(mail.subject).toContain("withdrawal");
    expect(mail.text).toContain("“Confirm withdrawal”");
    expect(mail.text).toContain("€9.99");
  });

  it("escapes user input in HTML", () => {
    const mail = build({ kind: "cancel_pending" });
    expect(mail.html).not.toContain("Anna <b>");
    expect(mail.html).toContain("Anna &lt;b&gt;");
  });
});

describe("support notification", () => {
  it("flags action needed and links the ops queue", () => {
    const mail = buildContractRequestSupportEmail({
      requestId: "id-1",
      reference: "ABCDEF1234",
      type: "withdraw",
      kind: "ordinary",
      status: "needs_review",
      windowStatus: "outside_window",
      name: "Anna",
      email: "anna@example.com",
      confirmationEmail: "anna@example.com",
      planHint: "solo",
      contractRef: null,
      requestedDate: null,
      orderDate: "2026-09-01",
      reason: null,
      submittedAt: "2026-09-27T10:00:00.000Z",
      refundCalc: null,
      matchedRole: "owner",
      matchedHouseholdId: "hh",
      matchedSubscriptionId: "sub_x",
      stripeAction: "none",
      reviewReason: "outside_window",
      refundReviewRequired: false,
      contractEndAt: null,
      opsUrl: "https://app.example.test/ops/contracts?id=id-1",
      assetOrigin: "https://app.example.test",
    });
    expect(mail.subject).toContain("ACTION NEEDED");
    expect(mail.text).toContain("outside_window");
    expect(mail.text).toContain("/ops/contracts?id=id-1");
  });
});

// ── Legal NOTES §9.1a no. 5: receipt sentence, deferred short-notice case ──

const SOON_END = new Date("2026-09-29T08:00:00Z");
const LEGAL_DE =
  "Waren Sie das nicht? Klicken Sie bis 29. September 2026 um 10:00 MESZ auf „Das war ich nicht“. Danach stellen wir Ihr Abonnement auf Anfrage an support@westara.io ab dem Tag Ihrer Anfrage wieder her, ohne die Zwischenzeit zu berechnen.";

function buildWithLink(
  outcome: Parameters<typeof buildContractRequestReceiptEmail>[0]["outcome"],
  copy = copyDe,
  locale = "de",
) {
  return buildContractRequestReceiptEmail({
    receipt,
    outcome,
    copy,
    locale,
    assetOrigin: "https://app.example.test",
    providerLine: "Westara GbR, Musterstr. 1, support@westara.io",
    objectionUrl: "https://app.example.test/einwand?token=t",
  });
}

describe("short-notice receipt sentence (deferred case only)", () => {
  it("DE: exact Legal sentence (Sie), end date + time in Berlin time", () => {
    const mail = buildWithLink({
      kind: "cancel_scheduled",
      endAt: SOON_END,
      shortNotice: true,
    });
    expect(mail.text).toContain(LEGAL_DE);
    expect(mail.html).toContain(
      "Waren Sie das nicht? Klicken Sie bis 29. September 2026 um 10:00 MESZ",
    );
  });

  it("absent in the normal (not deferred) cancel receipt", () => {
    const mail = buildWithLink({
      kind: "cancel_scheduled",
      endAt: new Date("2026-10-20T08:00:00Z"),
    });
    expect(mail.text).not.toContain("Waren Sie das nicht?");
    expect(mail.text).not.toContain("ohne die Zwischenzeit");
  });

  it("absent for every other outcome and without an objection link", () => {
    for (const outcome of [
      { kind: "cancel_pending" as const },
      { kind: "cancel_no_match" as const },
      { kind: "cancel_extraordinary" as const, fallbackEndAt: SOON_END },
    ]) {
      expect(buildWithLink(outcome).text).not.toContain("Waren Sie das nicht?");
    }
    const noLink = build({
      kind: "cancel_scheduled",
      endAt: SOON_END,
      shortNotice: true,
    });
    expect(noLink.text).not.toContain("Waren Sie das nicht?");
  });

  const locales = { da, de, el, en, es, fr, it: it_, nl, pl, pt, ru } as const;

  it("every receipt locale has a faithful sentence with the deadline and support@westara.io", () => {
    for (const [locale, messages] of Object.entries(locales)) {
      const copy =
        messages.contractRequests as unknown as ContractRequestEmailCopy;
      const line = contractShortNoticeObjectionLine(
        { kind: "cancel_scheduled", endAt: SOON_END, shortNotice: true },
        copy.email,
        locale,
      );
      expect(line, locale).toBeTruthy();
      expect(line, locale).toContain("support@westara.io");
      expect(line, locale).toContain("2026");
      expect(line, locale).not.toContain("{deadline}");
    }
  });

  it("formal register: RU вы, FR vous, IT Lei, ES usted, NL u, DE Sie, PL Państwo, DA De", () => {
    const e = (m: { contractRequests: unknown }) =>
      (m.contractRequests as ContractRequestEmailCopy).email
        .objectionShortNotice;
    expect(e(ru)).toMatch(/(^|\s)вы[?\s]/u);
    expect(e(ru)).toMatch(/вашу подписку/u);
    expect(e(ru)).not.toMatch(/(^|\s)(ты|твою|тебя)[?\s]/u);
    expect(e(fr)).toMatch(/\bvous\b|\bvotre\b/);
    expect(e(it_)).toMatch(/\bLei\b|\bSuo\b/);
    expect(e(es)).toMatch(/\busted\b/);
    expect(e(nl)).toMatch(/\bu\b|\buw\b/);
    expect(e(de)).toMatch(/\bSie\b/);
    expect(e(pl)).toMatch(/Państw/);
    expect(e(da)).toMatch(/\bDem\b|\bDeres\b/);
  });

  it("no wording makes the cancellation depend on a click", () => {
    for (const [locale, messages] of Object.entries(locales)) {
      const cr = messages.contractRequests as unknown as {
        email: Record<string, string>;
        objection: Record<string, string>;
      };
      const all = [...Object.values(cr.email), ...Object.values(cr.objection)]
        .join(" ")
        .toLowerCase();
      for (const bad of [
        "only valid",
        "only effective",
        "confirm your cancellation",
        "nur wirksam",
        "erst wirksam",
        "bestätige deine kündigung",
        "bestätigen sie ihre kündigung",
      ]) {
        expect(all, `${locale}: ${bad}`).not.toContain(bad);
      }
    }
  });

  it("'ended' message: restart only at the customer's request, same price and term, in writing, gap not billed — no self-restart in the app", () => {
    for (const [locale, messages] of Object.entries(locales)) {
      const ended = (
        messages.contractRequests as unknown as {
          objection: { ended: string };
        }
      ).objection.ended;
      expect(ended, locale).toContain("support@westara.io");
      expect(ended.toLowerCase(), locale).not.toMatch(
        /\bapp\b|appen|aplikac|εφαρμογ|приложени|l'application|dell'app/,
      );
    }
    const enEnded = en.contractRequests.objection.ended;
    expect(enEnded).toMatch(/explicit request/);
    expect(enEnded).toMatch(/same price and term/);
    expect(enEnded).toMatch(/by email/);
    expect(enEnded).toMatch(/do not charge for the time in between/);
    expect(de.contractRequests.objection.ended).toMatch(
      /ausdrückliche Anfrage/,
    );
  });
});

describe("late-charge refund notice", () => {
  it("DE: receipt style (du), full amount, end date/time, reference", () => {
    const mail = buildContractLateRefundNoticeEmail({
      name: "Anna",
      reference: "ABCDEF1234",
      contractEndAt: SOON_END,
      amountCents: 999,
      currency: "eur",
      copy: copyDe,
      locale: "de",
      assetOrigin: "https://app.example.test",
      providerLine: "Westara GbR, Musterstr. 1, support@westara.io",
    });
    expect(mail.subject).toBe(copyDe.email.lateRefundSubject);
    expect(mail.text).toContain("Hallo Anna,");
    expect(mail.text).toContain("29. September 2026 um 10:00 MESZ");
    expect(mail.text).toMatch(/9,99\s€/);
    expect(mail.text).toContain("vollständig");
    expect(mail.text).toContain("ABCDEF1234");
    expect(mail.text).toMatch(/\bdein\b/);
    expect(mail.text).not.toMatch(/\bIhr\b/);
    expect(mail.html).toContain("Westara GbR");
  });

  it("EN: amount and date formatted for the locale", () => {
    const mail = buildContractLateRefundNoticeEmail({
      name: "Anna",
      reference: "ABCDEF1234",
      contractEndAt: SOON_END,
      amountCents: 999,
      currency: "eur",
      copy: copyEn,
      locale: "en",
      assetOrigin: "https://app.example.test",
      providerLine: "Westara GbR",
    });
    expect(mail.text).toContain("€9.99");
    expect(mail.text).toContain("29 September 2026");
    expect(mail.text).toContain("refunded");
  });
});
