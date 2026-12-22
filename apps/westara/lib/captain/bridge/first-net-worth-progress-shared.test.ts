import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

import {
  bridgeFirstNetWorthFacts,
  buildFirstNetWorthFacts,
  countFirstNetWorthStepsDone,
  FIRST_NET_WORTH_ACTION_HREFS,
  FIRST_NET_WORTH_STEP_COUNT,
  type FirstNetWorthAccountInput,
  type FirstNetWorthFacts,
  firstNetWorthHrefIsBankConnect,
  formatFirstNetWorthProgressLabel,
  realNetWorthIsShown,
  resolveFirstNetWorthCardPhase,
  resolveFirstNetWorthProgress,
} from "@/lib/captain/bridge/first-net-worth-progress-shared";

const LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

const COPY_KEYS = [
  "firstNetWorthTitle",
  "firstNetWorthSubtitle",
  "firstNetWorthProgress",
  "firstNetWorthStepDone",
  "firstNetWorthStepOpen",
  "firstNetWorthStepAccountTitle",
  "firstNetWorthStepAccountBody",
  "firstNetWorthStepAccountImport",
  "firstNetWorthStepAccountManual",
  "firstNetWorthStepCashTitle",
  "firstNetWorthStepCashBody",
  "firstNetWorthStepCashCta",
  "firstNetWorthStepAssetCta",
  "firstNetWorthStepTotalTitle",
  "firstNetWorthStepTotalBody",
  "firstNetWorthCelebrateTitle",
  "firstNetWorthCelebrateBody",
  "firstNetWorthCelebrateClose",
  "firstNetWorthDismiss",
] as const;

function row(
  overrides: Partial<FirstNetWorthAccountInput> = {},
): FirstNetWorthAccountInput {
  return {
    isActive: true,
    accountType: "bank_portfolio",
    connectionStatus: "manual",
    ...overrides,
  };
}

function facts(
  overrides: Partial<FirstNetWorthFacts> = {},
): FirstNetWorthFacts {
  return {
    hasFileImport: false,
    hasManualAccount: false,
    hasBargeldKonto: false,
    hasSachwert: false,
    realTotalShown: false,
    total: null,
    currency: "EUR",
    ...overrides,
  };
}

describe("first net-worth progress", () => {
  it("counts a new household as 0 of 3 done while step 1 is current", () => {
    const progress = resolveFirstNetWorthProgress(facts());
    expect(progress.currentStep).toBe(1);
    expect(progress.totalSteps).toBe(FIRST_NET_WORTH_STEP_COUNT);
    expect(countFirstNetWorthStepsDone(progress)).toBe(0);
    expect(progress.steps.every((step) => !step.done)).toBe(true);
    expect(
      formatFirstNetWorthProgressLabel(
        "{left} offen",
        countFirstNetWorthStepsDone(progress),
        progress.totalSteps,
      ),
    ).toBe("3 offen");
  });

  it("ticks step 1 after a file import or a manual account", () => {
    const imported = buildFirstNetWorthFacts(
      [row({ accountType: "bank_portfolio", actualsCount: 2 })],
      { realTotalShown: false, total: null, currency: "EUR" },
    );
    expect(resolveFirstNetWorthProgress(imported).currentStep).toBe(2);
    expect(resolveFirstNetWorthProgress(imported).steps[0]?.done).toBe(true);

    const manual = buildFirstNetWorthFacts(
      [row({ accountType: "credit_card", connectionStatus: "manual" })],
      { realTotalShown: false, total: null, currency: "EUR" },
    );
    expect(manual.hasManualAccount).toBe(true);
    expect(resolveFirstNetWorthProgress(manual).currentStep).toBe(2);
  });

  it("treats a Bargeld-Konto or a Sachwert as steps 1 and 2", () => {
    const cash = buildFirstNetWorthFacts(
      [row({ accountType: "bank_cash", connectionStatus: "manual" })],
      { realTotalShown: false, total: null, currency: "EUR" },
    );
    const cashProgress = resolveFirstNetWorthProgress(cash);
    expect(cash.hasBargeldKonto).toBe(true);
    expect(cash.hasManualAccount).toBe(true);
    expect(cashProgress.currentStep).toBe(3);
    expect(cashProgress.steps[0]?.done).toBe(true);
    expect(cashProgress.steps[1]?.done).toBe(true);
    expect(cashProgress.steps[2]?.done).toBe(false);
    expect(countFirstNetWorthStepsDone(cashProgress)).toBe(2);
    expect(
      formatFirstNetWorthProgressLabel(
        "{done} von {total} Schritten erledigt",
        countFirstNetWorthStepsDone(cashProgress),
      ),
    ).toBe("2 von 3 Schritten erledigt");

    const home = buildFirstNetWorthFacts(
      [row({ accountType: "home", connectionStatus: "manual" })],
      { realTotalShown: false, total: null, currency: "eur" },
    );
    expect(home.hasSachwert).toBe(true);
    expect(home.currency).toBe("EUR");
    expect(resolveFirstNetWorthProgress(home).currentStep).toBe(3);
  });

  it("does not count a bank link or a Portemonnaie as step 1", () => {
    const bankOnly = buildFirstNetWorthFacts(
      [
        row({
          accountType: "bank_portfolio",
          connectionStatus: "connected",
          hasBankLink: true,
          actualsCount: 4,
        }),
      ],
      { realTotalShown: false, total: null, currency: "EUR" },
    );
    expect(bankOnly.hasFileImport).toBe(false);
    expect(bankOnly.hasManualAccount).toBe(false);
    expect(resolveFirstNetWorthProgress(bankOnly).currentStep).toBe(1);

    const wallet = buildFirstNetWorthFacts(
      [
        row({
          accountType: "bank_cash",
          isPortemonnaie: true,
          connectionStatus: "manual",
        }),
      ],
      { realTotalShown: false, total: null, currency: "EUR" },
    );
    expect(wallet.hasBargeldKonto).toBe(false);
    expect(wallet.hasManualAccount).toBe(false);
    expect(resolveFirstNetWorthProgress(wallet).currentStep).toBe(1);
  });

  it("keeps step 1 open when only a connected cash account exists", () => {
    const linkedCash = buildFirstNetWorthFacts(
      [
        row({
          accountType: "bank_cash",
          connectionStatus: "connected",
          hasBankLink: true,
        }),
      ],
      { realTotalShown: false, total: null, currency: "EUR" },
    );
    expect(linkedCash.hasBargeldKonto).toBe(true);
    expect(linkedCash.hasManualAccount).toBe(false);
    expect(resolveFirstNetWorthProgress(linkedCash).currentStep).toBe(1);
  });

  it("completes step 3 only when a real total is on screen", () => {
    expect(
      realNetWorthIsShown({
        showWealthChapter: true,
        hasFleetData: false,
        illiquidNet: 0,
        receivableNet: 0,
        loanTotal: 0,
        cashValue: 0,
      }),
    ).toBe(false);
    expect(
      realNetWorthIsShown({
        showWealthChapter: false,
        hasFleetData: true,
        illiquidNet: 0,
        receivableNet: 0,
        loanTotal: 0,
        cashValue: 0,
      }),
    ).toBe(false);
    expect(
      realNetWorthIsShown({
        showWealthChapter: true,
        hasFleetData: false,
        illiquidNet: 1200,
        receivableNet: 0,
        loanTotal: 0,
        cashValue: 0,
      }),
    ).toBe(true);

    const shown = facts({ realTotalShown: true, total: 1480, currency: "EUR" });
    const progress = resolveFirstNetWorthProgress(shown);
    expect(progress.steps[2]?.done).toBe(true);
    expect(progress.currentStep).toBe(1);
  });

  it("celebrates once for a card already in progress and hides everyone else", () => {
    const waiting = facts();
    const shown = facts({ realTotalShown: true, total: 1480 });
    expect(resolveFirstNetWorthCardPhase(waiting, "none")).toBe("progress");
    expect(resolveFirstNetWorthCardPhase(waiting, "active")).toBe("progress");
    expect(resolveFirstNetWorthCardPhase(waiting, "dismissed")).toBe("hidden");
    expect(resolveFirstNetWorthCardPhase(shown, "none")).toBe("hidden");
    expect(resolveFirstNetWorthCardPhase(shown, "active")).toBe("celebrate");
    expect(resolveFirstNetWorthCardPhase(shown, "celebrated")).toBe("hidden");
    expect(resolveFirstNetWorthCardPhase(shown, "dismissed")).toBe("hidden");
  });

  it("builds Übersicht facts from the wealth chapter, not a stand-in total", () => {
    const hidden = bridgeFirstNetWorthFacts(
      [],
      {
        hasFleetData: false,
        illiquidNet: 0,
        receivableNet: 0,
        treasury: { cashValue: 0 },
        baseCurrency: "eur",
      },
      true,
      0,
      999,
    );
    expect(hidden.realTotalShown).toBe(false);
    expect(hidden.total).toBeNull();

    const shown = bridgeFirstNetWorthFacts(
      [row({ accountType: "bank_cash" })],
      {
        hasFleetData: false,
        illiquidNet: 0,
        receivableNet: 0,
        treasury: { cashValue: 40 },
        baseCurrency: "EUR",
      },
      true,
      0,
      40,
    );
    expect(shown.realTotalShown).toBe(true);
    expect(shown.total).toBe(40);
    expect(shown.hasBargeldKonto).toBe(true);
    expect(resolveFirstNetWorthProgress(shown).steps[2]?.done).toBe(true);
  });

  it("drops the amount when the total is not the one on screen", () => {
    const built = buildFirstNetWorthFacts([], {
      realTotalShown: false,
      total: 999,
      currency: " usd ",
    });
    expect(built.realTotalShown).toBe(false);
    expect(built.total).toBeNull();
    expect(built.currency).toBe("USD");
  });

  it("links only to import, accounts, and Sachwerte", () => {
    expect(FIRST_NET_WORTH_ACTION_HREFS).toEqual([
      "/import",
      "/accounts",
      "/accounts?view=illiquid",
    ]);
    for (const href of FIRST_NET_WORTH_ACTION_HREFS) {
      expect(firstNetWorthHrefIsBankConnect(href)).toBe(false);
    }
    expect(firstNetWorthHrefIsBankConnect("/accounts?connect=bank")).toBe(true);
    expect(firstNetWorthHrefIsBankConnect("/connect/bank")).toBe(true);

    const card = readFileSync(
      path.join(
        import.meta.dirname,
        "../../../components/captain/bridge/first-net-worth-progress-card.tsx",
      ),
      "utf8",
    );
    expect(card).not.toMatch(
      /connect=bank|dispatchBankAisConnect|Portemonnaie|open-banking|bank verbinden/i,
    );
    expect(card).toContain("bridge-activation-panel");
    expect(card).toContain('data-testid="first-net-worth-progress"');
    expect(card).toContain('data-testid="first-net-worth-total"');
  });

  it("ships firstNetWorth copy in every locale, with one grammar for 0..3", () => {
    // The noun agrees with {total} (always 3). pl/ru/el must not switch
    // plural with {done}, or 0 and 1 read wrong.
    const progressTemplate: Record<(typeof LOCALES)[number], string> = {
      da: "{done} af {total} trin klaret",
      de: "{left} offen",
      el: "{done} από {total} βήματα ολοκληρωμένα",
      en: "{left} left",
      es: "{done} de {total} pasos completados",
      fr: "{done} sur {total} étapes terminées",
      it: "{done} di {total} passi completati",
      nl: "{done} van {total} stappen afgerond",
      pl: "Ukończono {done} z {total} kroków",
      pt: "{done} de {total} passos concluídos",
      ru: "Выполнено {done} из {total} шагов",
    };
    const enSnippet = familyWealthCopy("snippet", "en");
    const enKeys = Object.keys(enSnippet)
      .filter((key) => key.startsWith("firstNetWorth"))
      .sort();
    expect(enKeys).toEqual([...COPY_KEYS].sort());

    for (const locale of LOCALES) {
      const snippet = familyWealthCopy("snippet", locale);
      const messages = familyWealthCopy("messages", locale);
      for (const key of COPY_KEYS) {
        expect(snippet[key]?.trim().length, `${locale} ${key}`).toBeGreaterThan(
          0,
        );
        expect(messages[key], `${locale} messages ${key}`).toBe(snippet[key]);
      }
      const template = snippet.firstNetWorthProgress ?? "";
      expect(template).toBe(progressTemplate[locale]);
      expect(template).not.toContain("{current}");

      const rendered = [0, 1, 2, 3].map((done) =>
        formatFirstNetWorthProgressLabel(template, done, 3),
      );
      if (template.includes("{left}")) {
        expect(template).not.toContain("{done}");
        expect(rendered).toEqual(
          locale === "de"
            ? ["3 offen", "2 offen", "1 offen", "0 offen"]
            : ["3 left", "2 left", "1 left", "0 left"],
        );
      } else {
        expect(template).toContain("{done}");
        expect(template).toContain("{total}");
        const shape = rendered.map((line, index) => {
          const token = String(index);
          const at = line.indexOf(token);
          return `${line.slice(0, at)}#${line.slice(at + token.length)}`;
        });
        expect(new Set(shape).size, locale).toBe(1);
        expect(rendered[0]).toContain("0");
        expect(rendered[0]).toContain("3");
      }

      const words = rendered.flatMap((line) => line.split(/\s+/));
      if (locale === "pl") {
        expect(words).toContain("kroków");
        expect(words).not.toContain("krok");
        expect(words).not.toContain("kroki");
      }
      if (locale === "ru") {
        expect(words).toContain("шагов");
        expect(words).not.toContain("шаг");
        expect(words).not.toContain("шага");
      }
      if (locale === "el") {
        expect(words).toContain("βήματα");
        expect(words).not.toContain("βήμα");
        expect(words).toContain("ολοκληρωμένα");
      }

      const joined = COPY_KEYS.map((key) => snippet[key]).join("\n");
      expect(joined).not.toMatch(
        /Portemonnaie|connect=bank|open-banking|bank verbinden/i,
      );
    }

    expect(enSnippet.firstNetWorthTitle).toBe("Set up your account");
    expect(enSnippet.firstNetWorthSubtitle).toBe(
      "One account is enough. Your total shows up here.",
    );
    expect(enSnippet.firstNetWorthStepAccountImport).toBe("Import a statement");
    expect(enSnippet.firstNetWorthStepAccountManual).toBe(
      "Add one balance by hand",
    );
    expect(enSnippet.firstNetWorthDismiss).toBe("Hide progress");
    expect(enSnippet.firstNetWorthStepDone).toBe("done");
    expect(enSnippet.firstNetWorthStepOpen).toBe("open");

    const de = familyWealthCopy("snippet", "de");
    expect(de.firstNetWorthTitle).toBe("Konto einrichten");
    expect(de.firstNetWorthSubtitle).toBe(
      "Ein Konto reicht. Deine Summe erscheint hier.",
    );
    expect(de.firstNetWorthProgress).toBe("{left} offen");
    expect(de.firstNetWorthStepAccountImport).toBe("Kontoauszug importieren");
    expect(de.firstNetWorthStepAccountManual).toBe(
      "Einen Saldo von Hand hinzufügen",
    );
    expect(de.firstNetWorthDismiss).toBe("Fortschritt ausblenden");
    expect(de.firstNetWorthStepDone).toBe("erledigt");
    expect(de.firstNetWorthStepOpen).toBe("offen");
    expect(de.firstNetWorthStepCashTitle).toBe("Bargeld-Konto oder Sachwert");
    expect(de.firstNetWorthCelebrateBody).toBe("Das ist deins");
    expect(
      formatFirstNetWorthProgressLabel(de.firstNetWorthProgress ?? "", 0, 3),
    ).toBe("3 offen");
  });
});

function familyWealthCopy(
  source: "snippet" | "messages",
  locale: (typeof LOCALES)[number],
): Record<string, string> {
  const file =
    source === "snippet"
      ? path.join(
          import.meta.dirname,
          `../../i18n/namespace-snippets/family-wealth-${locale}.json`,
        )
      : path.join(import.meta.dirname, `../../../messages/${locale}.json`);
  const copy = JSON.parse(readFileSync(file, "utf8")) as {
    familyWealth: Record<string, string>;
  };
  return copy.familyWealth;
}
