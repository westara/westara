import { createTranslator } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  type CardFleetCashConfirmValues,
  confirmCardFleetCash,
  crossAccountWarningForImport,
} from "@/hooks/use-bank-csv-import-save-helpers";
import { formatDate, formatEur } from "@/lib/captain/core/formatters";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

function messageFor(locale: "de" | "en") {
  const t = createTranslator({
    locale,
    messages: locale === "de" ? de : en,
    namespace: "bankCsv",
  }) as unknown as (key: string, values: CardFleetCashConfirmValues) => string;
  return (values: CardFleetCashConfirmValues) =>
    t("saveSection.fleetCashCardConfirm", values);
}

const card = {
  requiresCardConfirm: true,
  accountName: "SYNTH Kreditkartenkonto",
  closing: -123.45,
  asOfDate: "2026-11-30",
};

describe("confirmCardFleetCash", () => {
  it("asks with account, last 4, amount and date (en)", () => {
    const confirm = vi.fn((_message: string) => true);
    const ok = confirmCardFleetCash({
      ...card,
      ibanLast4: "0001",
      formatLocale: "en-GB",
      message: messageFor("en"),
      confirm,
    });
    expect(ok).toBe(true);
    expect(confirm).toHaveBeenCalledTimes(1);
    const text = String(confirm.mock.calls[0]?.[0]);
    expect(text).toContain("SYNTH Kreditkartenkonto");
    expect(text).toContain("···0001");
    // zhRtb1Q: the closing keeps its cents.
    expect(text).toContain(formatEur(-123.45, true, "en-GB"));
    expect(text).toContain("123.45");
    expect(text).toContain(formatDate("2026-11-30", "en-GB"));
    expect(text).toMatch(/^The card balance of /);
    expect(text).toMatch(/Continue\?$/);
  });

  it("asks in German without the last-4 part when it is unknown", () => {
    const confirm = vi.fn((_message: string) => true);
    confirmCardFleetCash({
      ...card,
      ibanLast4: null,
      formatLocale: "de-DE",
      message: messageFor("de"),
      confirm,
    });
    const text = String(confirm.mock.calls[0]?.[0]);
    expect(text).toContain("Kartensaldo von SYNTH Kreditkartenkonto wird");
    expect(text).not.toContain("···");
    expect(text).toContain(formatEur(-123.45, true, "de-DE"));
    expect(text).toContain("123,45");
    expect(text).toContain(formatDate("2026-11-30", "de-DE"));
  });

  it("returns false when the captain cancels", () => {
    const ok = confirmCardFleetCash({
      ...card,
      ibanLast4: "0001",
      formatLocale: "en-GB",
      message: messageFor("en"),
      confirm: () => false,
    });
    expect(ok).toBe(false);
  });

  it("does not ask when no card confirm is required", () => {
    const confirm = vi.fn((_message: string) => false);
    const ok = confirmCardFleetCash({
      ...card,
      requiresCardConfirm: false,
      ibanLast4: "0001",
      formatLocale: "en-GB",
      message: messageFor("en"),
      confirm,
    });
    expect(ok).toBe(true);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("fails closed when the confirm cannot show its figures", () => {
    const confirm = vi.fn((_message: string) => true);
    const ok = confirmCardFleetCash({
      ...card,
      closing: null,
      ibanLast4: "0001",
      formatLocale: "en-GB",
      message: messageFor("en"),
      confirm,
    });
    expect(ok).toBe(false);
    expect(confirm).not.toHaveBeenCalled();
  });
});

describe("crossAccountWarningForImport: viewer id under Me (#360 S3-10)", () => {
  const viewer = "00000000-0000-4000-8000-0000000000a1";
  const other = "00000000-0000-4000-8000-0000000000b2";
  const rows = [
    {
      date: "2023-09-07",
      amount: 12.5,
      flow: "expense" as const,
      description: "SYNTH Baeckerei Muster",
    },
  ];
  const ledgerExisting = [
    {
      date: "2023-09-07",
      importHash: null,
      accountId: "acct-shared",
      amount: 12.5,
      flow: "expense" as const,
      payee: "SYNTH Baeckerei Muster",
      userId: other,
    },
  ];
  const base = {
    rows,
    ledgerExisting,
    creatingFromFile: false,
    importAccountId: "acct-import",
    importAccounts: [
      { id: "acct-import", name: "SYNTH Giro" },
      { id: "acct-shared", name: "SYNTH Gemeinschaft" },
    ],
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("under Me a row of another member is not counted", () => {
    vi.stubGlobal("window", { location: { search: "?person=me" } });
    expect(
      crossAccountWarningForImport({ ...base, viewerUserId: viewer })?.count,
    ).toBe(0);
  });

  it("the viewer's own row on another account still counts", () => {
    vi.stubGlobal("window", { location: { search: "?person=me" } });
    expect(
      crossAccountWarningForImport({ ...base, viewerUserId: other })?.count,
    ).toBe(1);
  });

  it("under All the other member's row counts", () => {
    vi.stubGlobal("window", { location: { search: "?person=all" } });
    expect(
      crossAccountWarningForImport({ ...base, viewerUserId: viewer })?.count,
    ).toBe(1);
  });
});
