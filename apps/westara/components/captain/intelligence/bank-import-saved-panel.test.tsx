/**
 * @vitest-environment happy-dom
 */
import { NextIntlClientProvider } from "next-intl";
import { act, useEffect, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const { push, dismiss, saveBalance, undoBalance, readAccount } = vi.hoisted(
  () => ({
    push: vi.fn(),
    dismiss: vi.fn(),
    saveBalance: vi.fn(),
    undoBalance: vi.fn(),
    readAccount: vi.fn(),
  }),
);
vi.mock("@/lib/captain/toast/captain-toast", () => ({ toast: { dismiss } }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/lib/captain/budget/bank-import-fleet-cash-shared", () => ({
  applyBankImportFleetCashSnapshot: saveBalance,
}));
vi.mock("@/lib/captain/budget/bank-import-auto-stichtag-client", () => ({
  undoBankImportAutoStichtag: undoBalance,
}));
vi.mock("@/lib/captain/budget/bank-import-auto-stichtag-shared", () => ({
  formatBankImportStatementAmount: (value: number) =>
    `${value.toFixed(2).replace(".", ",")} €`,
}));
vi.mock("@/lib/captain/accounts/accounts-client-shared", () => ({
  readAccountSettingsRow: readAccount,
}));
vi.mock("@/lib/captain/bridge/family-wealth-window-shared", () => ({
  bridgeNetWorthTodayYmd: () => "2026-12-22",
}));

import { BankImportSavedPanel } from "@/components/captain/intelligence/bank-import-saved-panel";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";
import type { BankImportSaved } from "@/lib/captain/budget/bank-import-saved-shared";
import type { BankImportModalSaveChrome } from "@/lib/captain/budget/budget-bank-import-shared";
import { CAPTAIN_TOAST_ID } from "@/lib/captain/toast/captain-toast-shared";
import de from "@/messages/de.json";

const saved: BankImportSaved = {
  accountId: "acct",
  accountName: "DKB Girokonto",
  bankLabel: "DKB",
  period: { from: "2026-11-27", to: "2026-12-18" },
  cashOnly: false,
  created: 30,
  expenseCount: 28,
  incomeCount: 2,
  totals: { expenseTotal: 2407.47, incomeTotal: 3270, categorizedCount: 26 },
  skipped: 0,
  updated: 0,
  replaced: 0,
  linked: 0,
  unreadable: 0,
  failed: 0,
  starterRules: 0,
  integrity: null,
  balance: {
    kind: "from_file",
    amount: 4212.88,
    asOfDate: "2026-12-21",
    undo: null,
  },
  balanceBlocked: false,
  bookingsHref: "/budget/spend?year=2026&month=12",
};

const copy = {
  importResult: {
    skippedLabel: () => "schon vorhanden, übersprungen",
    unreadableLabel: () => "unlesbar",
    failedLabel: () => "nicht gespeichert",
    refreshedLabel: () => "aktualisiert",
    expense: "Ausgaben",
    income: "Einnahmen",
    check: "Auszug-Prüfung",
    checkOk: "Stimmt",
    gapNote: (delta: string) => `Differenz ${delta}`,
  },
  toasts: {
    fleetCashSkippedFailedRows: "Bargeld nicht gesetzt",
    autoStichtagUndoFailed: "Rückgängig nicht möglich",
    fleetCashFailedOnly: "Nicht aktualisiert",
  },
};

let root: Root;
let host: HTMLDivElement;
let chrome: BankImportModalSaveChrome | null = null;
const onClose = vi.fn();
const onBalanceSaved = vi.fn();
const setChrome = (next: BankImportModalSaveChrome | null) => {
  chrome = next;
};

/** What the look for contracts sends after the save. */
let arrive: (contracts: NonNullable<BankImportSaved["contracts"]>) => void;

function Page({
  start,
  formatLocale,
}: {
  start: BankImportSaved;
  formatLocale: string;
}) {
  const [current, setCurrent] = useState<BankImportSaved | null>(start);
  useEffect(() => {
    arrive = (contracts) => setCurrent((now) => now && { ...now, contracts });
  }, []);
  const imp = {
    copy,
    formatLocale,
    autopilotCopy: {
      toast: {
        starterAddedOne: "Eine Regel",
        starterAddedMany: "{count} Regeln",
      },
    },
    setSavedImport: setCurrent,
  } as unknown as BankCsvImportView;
  return current ? (
    <NextIntlClientProvider
      locale="de"
      timeZone="Europe/Berlin"
      messages={{ bankCsv: de.bankCsv, accounts: de.accounts }}
    >
      <BankImportSavedPanel
        imp={imp}
        saved={current}
        onClose={onClose}
        onChromeChange={setChrome}
        onBalanceSaved={onBalanceSaved}
      />
    </NextIntlClientProvider>
  ) : null;
}

const show = (over: Partial<BankImportSaved> = {}, formatLocale = "de-DE") =>
  act(() =>
    root.render(
      <Page start={{ ...saved, ...over }} formatLocale={formatLocale} />,
    ),
  );
const text = () => host.textContent?.replaceAll(/[\u00a0\u202f]/g, " ") ?? "";
const button = (label: string) =>
  [...host.querySelectorAll("button")].find((b) => b.textContent === label);

function type(value: string) {
  const field = host.querySelector("input");
  if (!field) throw new Error("no field");
  act(() => {
    Object.getOwnPropertyDescriptor(
      HTMLInputElement.prototype,
      "value",
    )?.set?.call(field, value);
    field.dispatchEvent(new Event("input", { bubbles: true }));
  });
}

beforeEach(() => {
  // The period label adds the year outside the current year, so pin "now" to the fixture year.
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(new Date("2026-12-22T12:00:00Z"));
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  host = document.createElement("div");
  document.body.append(host);
  root = createRoot(host);
  chrome = null;
});

afterEach(() => {
  act(() => root.unmount());
  host.remove();
  vi.unstubAllGlobals();
  vi.useRealTimers();
  vi.clearAllMocks();
});

describe("BankImportSavedPanel", () => {
  it("shows the balance from the file and what was saved", () => {
    show();
    expect(text()).toContain("Kontostand am 21. Dezember");
    expect(text()).toContain("4212,88 €");
    expect(text()).toContain("Aus deiner DKB-Datei übernommen");
    expect(text()).toContain("28 Buchungen");
    expect(text()).toContain("26 von 30");
    expect(chrome?.heading).toEqual({
      title: "30 Buchungen gespeichert",
      sub: "DKB Girokonto, 27.\u00a0November bis 18.\u00a0Dezember",
    });
    expect(chrome?.saveLabel).toBe("Zur Übersicht");
    act(() => chrome?.onSave());
    expect(onClose).toHaveBeenCalled();
    expect(push).toHaveBeenCalledWith("/bridge/household");
    act(() => chrome?.secondary?.onAction());
    expect(push).toHaveBeenLastCalledWith(saved.bookingsHref);
  });

  it("takes „Noch nichts gespeichert“ off the page that says it is saved", () => {
    show();
    expect(dismiss).toHaveBeenCalledWith(CAPTAIN_TOAST_ID.bankImportUnsaved);
  });

  it("opens Vermögen after a balance alone", () => {
    show({ cashOnly: true, created: 0, bookingsHref: null });
    act(() => chrome?.onSave());
    expect(push).toHaveBeenLastCalledWith("/bridge");
  });

  it("opens Haushalt when the balance is put off", () => {
    show({ balance: { kind: "missing", fileHadBalance: false } });
    act(() => chrome?.secondary?.onAction());
    expect(push).toHaveBeenLastCalledWith("/bridge/household");
  });

  it("adds the contracts it found, once the look for them is done", () => {
    show();
    expect(text()).not.toContain("Regelmäßige Zahlungen");
    act(() => arrive({ waiting: 5, tooShort: null }));
    expect(text()).toContain("Regelmäßige Zahlungen");
    expect(text()).toContain("Bestätigst du auf der Übersicht");
    expect(text()).toContain("5 gefunden");
    act(() => arrive({ waiting: 0, tooShort: null }));
    expect(text()).not.toContain("Regelmäßige Zahlungen");
    const tooShort = { from: "2026-11-27", to: "2026-12-18" };
    act(() => arrive({ waiting: 0, tooShort }));
    expect(text()).toContain("Noch keine");
    expect(text()).toContain("mindestens 3 Monaten");
  });

  it("keeps the contracts when a balance is saved at the same time", async () => {
    let answer: (value: unknown) => void = () => {};
    saveBalance.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    show({ balance: { kind: "missing", fileHadBalance: false } });
    type("3214,80");
    act(() => chrome?.onSave());
    act(() => arrive({ waiting: 5, tooShort: null }));
    await act(async () =>
      answer({ ok: true, balanceEur: 3214.8, asOfDate: "2026-12-22" }),
    );
    expect(text()).toContain("3214,80 €");
    expect(text()).toContain("5 gefunden");
  });

  it("moves focus to the result, so a second Enter does not leave", () => {
    show();
    expect(document.activeElement).toBe(
      host.querySelector("[data-testid='bank-import-saved']"),
    );
  });

  it("asks for today's balance when the file has none", async () => {
    saveBalance.mockResolvedValue({
      ok: true,
      balanceEur: 3214.8,
      asOfDate: "2026-12-22",
    });
    show({ balance: { kind: "missing", fileHadBalance: false } });
    expect(text()).toContain("Was ist heute auf dem Konto?");
    expect(text()).toContain("In deiner Datei steht kein Kontostand.");
    expect(text()).toContain("Kontostand heute, 22. Dezember");
    expect(chrome?.saveLabel).toBe("Kontostand speichern");
    expect(chrome?.secondary?.label).toBe("Später eintragen");

    await act(async () => chrome?.onSave());
    expect(saveBalance).not.toHaveBeenCalled();
    expect(host.querySelector("[role='alert']")?.textContent).toContain(
      "Trag einen Betrag ein",
    );

    type("3214,80");
    await act(async () => chrome?.onSave());
    expect(saveBalance).toHaveBeenCalledWith(
      expect.objectContaining({
        accountId: "acct",
        balanceEur: 3214.8,
        asOfDate: "2026-12-22",
        notesKind: "snapshot",
      }),
    );
    expect(text()).toContain("3214,80 €");
    expect(text()).toContain("Von dir eingetragen");
    expect(onBalanceSaved).toHaveBeenCalledTimes(1);
    expect(chrome?.saveLabel).toBe("Zur Übersicht");
  });

  it("reads 3.214 as three thousand two hundred fourteen", async () => {
    saveBalance.mockResolvedValue({ ok: true });
    show({ balance: { kind: "missing", fileHadBalance: false } });
    type("3.214");
    await act(async () => chrome?.onSave());
    expect(saveBalance).toHaveBeenCalledWith(
      expect.objectContaining({ balanceEur: 3214 }),
    );
    expect(text()).toContain("3214,00 €");
  });

  it.each([
    [4212.88, "4212,88"],
    [4000, "4000,00"],
    [1_250_000, "1250000,00"],
    [-3214, "-3214,00"],
  ])("saves the prefilled %d unchanged", async (amount, shown) => {
    saveBalance.mockResolvedValue({ ok: true });
    for (const formatLocale of ["de-DE", "en-DE"]) {
      act(() => root.unmount());
      root = createRoot(host);
      show(
        { balance: { kind: "entered", amount, asOfDate: "2026-12-21" } },
        formatLocale,
      );
      act(() => button("Ändern")?.click());
      expect(host.querySelector("input")?.value).toBe(shown);
      await act(async () => chrome?.onSave());
      expect(saveBalance).toHaveBeenLastCalledWith(
        expect.objectContaining({ balanceEur: amount }),
      );
    }
    expect(saveBalance).toHaveBeenCalledTimes(2);
  });

  it("changes a balance for the day it stands for, zero and minus too", async () => {
    saveBalance.mockResolvedValue({
      ok: true,
      balanceEur: -312.4,
      asOfDate: "2026-12-21",
    });
    show();
    act(() => button("Ändern")?.click());
    expect(text()).toContain("Kontostand am 21. Dezember");
    expect(chrome?.secondary?.label).toBe("Abbrechen");
    type("-312,40");
    await act(async () => chrome?.onSave());
    expect(saveBalance).toHaveBeenCalledWith(
      expect.objectContaining({ balanceEur: -312.4, asOfDate: "2026-12-21" }),
    );
    expect(text()).toContain("Zählt als Minus zu deinem Vermögen");
  });

  it("starts from the current amount and keeps a failed save in view", async () => {
    saveBalance.mockResolvedValue({ ok: false, error: "Keine Verbindung" });
    show();
    act(() => button("Ändern")?.click());
    expect(host.querySelector("input")?.value).toBe("4212,88");
    type("4200");
    await act(async () => chrome?.onSave());
    const alert = () => host.querySelector("[role='alert']")?.textContent;
    expect(alert()).toBe("Keine Verbindung");
    // The disabled field lost focus and writes 4200 as 4200,00.
    type("4200,00");
    expect(alert()).toBe("Keine Verbindung");
    type("4300");
    expect(alert()).toBeUndefined();
  });

  it("goes back to the balance the file replaced", async () => {
    const previous = { balanceEur: 100, asOfDate: "2026-11-30", notes: null };
    undoBalance.mockResolvedValue({ ok: true });
    readAccount.mockResolvedValue({
      balanceMissing: null,
      balanceAsOf: "2026-12-18",
      cashOpeningAsOf: "2026-11-30",
      nativeCashBalance: 962.53,
    });
    show({
      balance: {
        kind: "from_file",
        amount: 4212.88,
        asOfDate: "2026-12-21",
        undo: { accountId: "acct", token: "signed", previous },
      },
    });
    act(() => button("Ändern")?.click());
    const back = [...host.querySelectorAll("button")].find((b) =>
      b.textContent?.startsWith("Zurück auf"),
    );
    await act(async () => back?.click());
    expect(undoBalance).toHaveBeenCalledWith({
      accountId: "acct",
      token: "signed",
      previous,
      expected: { balanceEur: 4212.88, asOfDate: "2026-12-21" },
    });
    expect(text()).toContain("962,53 €");
  });

  it("offers a failed balance again, with the file's IBAN", async () => {
    saveBalance.mockResolvedValueOnce({ ok: false, error: "Keine Verbindung" });
    saveBalance.mockResolvedValueOnce({
      ok: true,
      balanceEur: 4212.88,
      asOfDate: "2026-12-21",
    });
    show({
      balance: {
        kind: "failed",
        amount: 4212.88,
        asOfDate: "2026-12-21",
        error: "Zeit abgelaufen",
        statementIban: "DE00SYNTH",
      },
    });
    expect(text()).toContain("Nicht gespeichert");
    expect(text()).toContain("Deine 30 Buchungen sind da.");
    await act(async () => button("Noch einmal versuchen")?.click());
    expect(text()).toContain("Keine Verbindung");
    await act(async () => button("Noch einmal versuchen")?.click());
    expect(saveBalance).toHaveBeenLastCalledWith(
      expect.objectContaining({ statementIban: "DE00SYNTH" }),
    );
    expect(text()).toContain("Aus deiner DKB-Datei übernommen");
  });

  it("names everything that was not saved", () => {
    show({
      created: 0,
      failed: 2,
      skipped: 5,
      balanceBlocked: true,
      integrity: { status: "gap", delta: -1.5 },
      balance: { kind: "none" },
      bookingsHref: null,
    });
    expect(chrome?.heading?.title).toBe("Nichts gespeichert");
    expect(chrome?.secondary).toBeUndefined();
    expect(text()).toContain("2 nicht gespeichert");
    expect(text()).toContain("5 schon vorhanden, übersprungen");
    expect(text()).toContain("Bargeld nicht gesetzt");
    expect(text()).toContain("Differenz 1,50 €");
    expect(text()).not.toContain("Kontostand am");
  });
});
