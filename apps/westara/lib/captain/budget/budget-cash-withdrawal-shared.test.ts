import { describe, expect, it } from "vitest";
import {
  atmRecognitionHints,
  cashTinApplyFromForBank,
  cashWithdrawalClusterNeedle,
  cashWithdrawalDepositAccount,
  cashWithdrawalLogbookExternalRef,
  isAtmRecognitionRule,
  isBankBookAccountName,
  isCashWithdrawalBookingText,
  isEligibleCashTinAccount,
  isOpenBankingCashAccount,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { payeeMatchesRule } from "@/lib/captain/budget/budget-rules-shared";

const VR_ATM =
  "MUSTERBANK EG\nMUSTERBANK EG Musterstadt CRS/Musterstadt/DE 11.09.2026/12:00 girocard GA 37040044/00";

describe("isAtmRecognitionRule", () => {
  it("locks a transfer rule that recognises an ATM needle", () => {
    expect(
      isAtmRecognitionRule({
        payeeContains: "girocard ga",
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ).toBe(true);
  });

  it("keeps the bank text and a different booking title", () => {
    expect(
      atmRecognitionHints([
        {
          id: "rule-giro-plain",
          payeeContains: "girocard ga",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: null,
        },
        {
          id: "rule-giro",
          payeeContains: "girocard ga",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: "Bargeldautomat",
        },
        {
          id: "rule-giro-later",
          payeeContains: "girocard ga",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: "Other",
        },
        {
          payeeContains: "geldautomat",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: "Bargeldautomat",
        },
        {
          payeeContains: "rewe",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: "REWE",
        },
        {
          id: "rule-atm",
          payeeContains: "atm",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: "ATM",
        },
      ]),
    ).toEqual([
      {
        id: "rule-giro",
        needle: "girocard ga",
        displayPayee: "Bargeldautomat",
        feedsTin: true,
      },
      { id: "rule-atm", needle: "atm", displayPayee: null, feedsTin: true },
    ]);
  });

  it("lists a spending needle as detected and not armed", () => {
    expect(
      atmRecognitionHints([
        {
          id: "spend",
          payeeContains: "girocard ga",
          category: "Miscellaneous",
          displayPayee: "Bargeldautomat",
        },
        {
          id: "armed",
          payeeContains: "girocard ga",
          category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
          displayPayee: null,
        },
      ]),
    ).toEqual([
      {
        id: "armed",
        needle: "girocard ga",
        displayPayee: null,
        feedsTin: true,
      },
    ]);
    expect(
      atmRecognitionHints([
        {
          id: "spend",
          payeeContains: "geldautomat",
          category: "Miscellaneous",
          displayPayee: null,
        },
      ]),
    ).toEqual([
      {
        id: "spend",
        needle: "geldautomat",
        displayPayee: null,
        feedsTin: false,
      },
    ]);
  });

  it("does not treat a spending needle as armed", () => {
    expect(
      isAtmRecognitionRule({
        payeeContains: "girocard ga",
        category: "Miscellaneous",
      }),
    ).toBe(false);
    expect(
      isAtmRecognitionRule({
        payeeContains: "rewe",
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ).toBe(false);
  });
});

describe("cashTinApplyFromForBank", () => {
  it("keeps the day already stored for this tin", () => {
    expect(
      cashTinApplyFromForBank({
        links: [
          {
            bankAccountId: "giro",
            walletAccountId: "tin",
            applyFrom: "2026-10-01",
          },
        ],
        bankAccountId: "giro",
        tinAccountId: "tin",
        today: "2026-10-21",
      }),
    ).toBe("2026-10-01");
  });

  it("starts today when this Giro is not linked to the tin yet", () => {
    expect(
      cashTinApplyFromForBank({
        links: [
          {
            bankAccountId: "giro",
            walletAccountId: "other",
            applyFrom: "2026-09-01",
          },
        ],
        bankAccountId: "giro",
        tinAccountId: "tin",
        today: "2026-10-21",
      }),
    ).toBe("2026-10-21");
  });
});

describe("cashWithdrawalDepositAccount", () => {
  it("sends an armed needle to the tin from the link day on", () => {
    expect(
      cashWithdrawalDepositAccount({
        armed: true,
        bookingDate: "2026-10-21",
        tinAccountId: "tin",
        tinApplyFrom: "2026-10-21",
        ruleDestinationId: "petty",
      }),
    ).toBe("tin");
  });

  it("does not deposit a slip from before the link day", () => {
    expect(
      cashWithdrawalDepositAccount({
        armed: true,
        bookingDate: "2026-10-18",
        tinAccountId: "tin",
        tinApplyFrom: "2026-10-21",
        ruleDestinationId: "tin",
      }),
    ).toBeNull();
  });

  it("uses a stored cash account only when there is no tin", () => {
    expect(
      cashWithdrawalDepositAccount({
        armed: true,
        bookingDate: "2026-09-01",
        tinAccountId: null,
        tinApplyFrom: null,
        ruleDestinationId: "petty",
      }),
    ).toBe("petty");
  });

  it("skips a spending rule", () => {
    expect(
      cashWithdrawalDepositAccount({
        armed: false,
        bookingDate: "2026-10-21",
        tinAccountId: "tin",
        tinApplyFrom: "2026-10-01",
        ruleDestinationId: "tin",
      }),
    ).toBeNull();
  });
});

describe("cashWithdrawalClusterNeedle", () => {
  it("reads girocard GA as an ATM slip and ignores the bank name", () => {
    expect(cashWithdrawalClusterNeedle(VR_ATM)).toBe("girocard ga");
    expect(isCashWithdrawalBookingText(VR_ATM)).toBe(true);
  });

  it("keeps shop girocard payments", () => {
    expect(
      cashWithdrawalClusterNeedle(
        "Bäcker Dries sagt Danke/WIESBADEN Kartenzahlung girocard",
      ),
    ).toBeNull();
  });

  it("recognises the other ATM wordings", () => {
    expect(cashWithdrawalClusterNeedle("GA NR00006110")).toBe("ga nr");
    expect(cashWithdrawalClusterNeedle("SB-Automat Hauptstelle")).toBe(
      "sb-automat",
    );
    expect(cashWithdrawalClusterNeedle("Bargeldauszahlung Berlin")).toBe(
      "bargeldauszahlung",
    );
    expect(cashWithdrawalClusterNeedle("BARGELDAUSZ. AUSLAND")).toBe(
      "bargeldausz",
    );
    expect(cashWithdrawalClusterNeedle("Geldautomat Sparkasse")).toBe(
      "geldautomat",
    );
    expect(cashWithdrawalClusterNeedle("Bargeldautomat")).toBe("geldautomat");
    expect(cashWithdrawalClusterNeedle("ATM withdrawal London")).toBe("atm");
    expect(cashWithdrawalClusterNeedle("Cash withdrawal Tesco")).toBe(
      "cash withdrawal",
    );
  });

  it("reads other banks' ATM slips, not only Volksbank girocard", () => {
    expect(
      cashWithdrawalClusterNeedle(
        "Sparkasse Hannover\nGA 00123456 11.09.2026 16:52",
      ),
    ).toBe("ga");
    expect(
      cashWithdrawalClusterNeedle("Deutsche Bank\nGeldausgabeautomat"),
    ).toBe("geldautomat");
    expect(cashWithdrawalClusterNeedle("ING\nBargeld Auszahlung Berlin")).toBe(
      "bargeldauszahlung",
    );
    expect(cashWithdrawalClusterNeedle("Postbank\nEC-GA 99887766")).toBe("ga");
    expect(cashWithdrawalClusterNeedle("DKB\nVISA Cash Advance")).toBe(
      "cash advance",
    );
    expect(cashWithdrawalClusterNeedle("UBS\nBargeldbezug")).toBe(
      "bargeldbezug",
    );
    expect(cashWithdrawalClusterNeedle("Commerzbank\nKartenverfügung")).toBe(
      "kartenverfuegung",
    );
    expect(cashWithdrawalClusterNeedle("HVB\nBarauszahlung")).toBe(
      "barauszahlung",
    );
    expect(cashWithdrawalClusterNeedle("SB-Auszahlung Hauptstelle")).toBe(
      "sb-auszahlung",
    );
    expect(cashWithdrawalClusterNeedle("Erste Bank\nBankomat Wien")).toBe(
      "bankomat",
    );
    expect(cashWithdrawalClusterNeedle("UBS Bancomat Zürich")).toBe("bancomat");
    expect(cashWithdrawalClusterNeedle("Bargeldbehebung Wien")).toBe(
      "bargeldbehebung",
    );
    expect(cashWithdrawalClusterNeedle("GA GmbH Miete")).toBeNull();
    expect(cashWithdrawalClusterNeedle("Garantie 123456")).toBeNull();
    expect(cashWithdrawalClusterNeedle("Kartenzahlung REWE")).toBeNull();
  });

  it("does not treat atm as a substring", () => {
    expect(cashWithdrawalClusterNeedle("batman comics")).toBeNull();
    expect(payeeMatchesRule("batman comics", "atm")).toBe(false);
    expect(payeeMatchesRule(VR_ATM, "girocard ga")).toBe(true);
    expect(payeeMatchesRule("REWE girocard", "girocard ga")).toBe(false);
  });
});

describe("cash tin eligibility", () => {
  const petty = {
    id: "tin",
    accountType: "bank_cash",
    isActive: true,
    connectionStatus: "manual",
  };

  it("keeps a manual cash account and skips the host Giro and linked books", () => {
    expect(isEligibleCashTinAccount(petty, ["giro"])).toBe(true);
    expect(isEligibleCashTinAccount({ ...petty, id: "giro" }, ["giro"])).toBe(
      false,
    );
    expect(isEligibleCashTinAccount({ ...petty, hasBankLink: true })).toBe(
      false,
    );
    expect(
      isEligibleCashTinAccount({ ...petty, connectionStatus: "connected" }),
    ).toBe(false);
    expect(
      isEligibleCashTinAccount({ ...petty, accountType: "bank_portfolio" }),
    ).toBe(false);
    expect(isEligibleCashTinAccount({ ...petty, nativeCurrency: "USD" })).toBe(
      false,
    );
    expect(isEligibleCashTinAccount({ ...petty, nativeCurrency: "EUR" })).toBe(
      true,
    );
    expect(isEligibleCashTinAccount({ ...petty, name: "Bargeld" })).toBe(true);
    expect(isEligibleCashTinAccount({ ...petty, name: "Giro Nord" })).toBe(
      false,
    );
    expect(
      isEligibleCashTinAccount({ ...petty, name: "Cash (Giro / on hand)" }),
    ).toBe(true);
    expect(isBankBookAccountName("Tagesgeld A")).toBe(true);
    expect(isBankBookAccountName("LVM Vermögensverwaltung")).toBe(true);
    expect(isBankBookAccountName("Revolut")).toBe(true);
    expect(isOpenBankingCashAccount({ hasBankLink: true })).toBe(true);
    expect(isOpenBankingCashAccount({ connectionStatus: "connected" })).toBe(
      true,
    );
    expect(isOpenBankingCashAccount({ connectionStatus: "manual" })).toBe(
      false,
    );
  });
});

describe("cashWithdrawalLogbookExternalRef", () => {
  it("keys the deposit to the Giro booking", () => {
    expect(cashWithdrawalLogbookExternalRef("abc")).toBe("atm:abc");
  });
});
