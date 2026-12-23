import { describe, expect, it } from "vitest";
import { parseCamt } from "@/lib/captain/ai/bank-camt-parsers-shared";
import {
  atmRecognitionHints,
  cashTinApplyFromForBank,
  cashWithdrawalBookingMemo,
  cashWithdrawalClusterNeedle,
  cashWithdrawalDepositAccount,
  cashWithdrawalLogbookExternalRef,
  isAtmRecognitionRule,
  isBankBookAccountName,
  isCashWithdrawalBookingText,
  isCashWithdrawalRuleNeedle,
  isEligibleCashTinAccount,
  isOpenBankingCashAccount,
  isPosDebitBookingText,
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
    expect(
      cashWithdrawalClusterNeedle("Commerzbank\nKartenverfügung"),
    ).toBeNull();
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

  it("drops bare Kartenverfügung, excludes POSD, and recognises CWDL/CWDR", () => {
    expect(cashWithdrawalClusterNeedle("Kartenverfügung")).toBeNull();
    expect(
      cashWithdrawalClusterNeedle("Diamond Barbershop\nKartenverfügung"),
    ).toBeNull();
    expect(isCashWithdrawalBookingText("Kartenverfügung")).toBe(false);
    expect(isCashWithdrawalRuleNeedle("kartenverfuegung")).toBe(false);
    expect(isCashWithdrawalRuleNeedle("Kartenverfügung")).toBe(false);
    expect(
      isAtmRecognitionRule({
        payeeContains: "kartenverfuegung",
        category: BUDGET_ACCOUNT_TRANSFER_CATEGORY,
      }),
    ).toBe(false);
    expect(cashWithdrawalBookingMemo("Kartenverfügung")).toBeNull();

    // POSD is explicitly excluded even when an ATM word also appears.
    expect(isPosDebitBookingText("PMNT/CCRD/POSD")).toBe(true);
    expect(isPosDebitBookingText("POSD")).toBe(true);
    expect(isPosDebitBookingText("PMNT/CCRD/CWDL")).toBe(false);
    expect(
      cashWithdrawalClusterNeedle("Kartenverfügung PMNT/CCRD/POSD"),
    ).toBeNull();
    expect(
      cashWithdrawalClusterNeedle("Geldautomat PMNT/CCRD/POSD"),
    ).toBeNull();
    expect(cashWithdrawalClusterNeedle("ATM Shop POSD")).toBeNull();
    expect(cashWithdrawalClusterNeedle("GA 00123456 POSD")).toBeNull();
    expect(cashWithdrawalBookingMemo("PMNT/CCRD/POSD")).toBeNull();

    // Kartenverfügung with explicit ATM markers or ISO 20022 CWDL/CWDR still matches.
    expect(cashWithdrawalClusterNeedle("Kartenverfügung Geldautomat")).toBe(
      "geldautomat",
    );
    expect(cashWithdrawalClusterNeedle("Kartenverfügung Barauszahlung")).toBe(
      "barauszahlung",
    );
    expect(
      cashWithdrawalClusterNeedle("Kartenverfügung girocard GA 37040044"),
    ).toBe("girocard ga");
    expect(cashWithdrawalClusterNeedle("Kartenverfügung PMNT/CCRD/CWDL")).toBe(
      "cash withdrawal",
    );
    expect(cashWithdrawalClusterNeedle("PMNT/CCRD/CWDR")).toBe(
      "cash withdrawal",
    );
    expect(cashWithdrawalBookingMemo("CWDL")).toBe("Cash withdrawal");
    expect(cashWithdrawalBookingMemo("PMNT/CCRD/CWDR")).toBe("Cash withdrawal");
  });

  it("does not flag CAMT PMNT/CCRD/POSD Kartenverfügung shop payments as ATM, while CWDL still matches", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
  <BkToCstmrAcctRpt>
    <Rpt>
      <Acct><Id><IBAN>DE00500105175407324931</IBAN></Id></Acct>
      <Ntry>
        <Amt Ccy="EUR">20.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-21</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>POSD</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>DZ BANK AG</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>Diamond Barbershop//Frankfurt am/DE/0</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">7.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-21</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>POSD</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>DZ BANK AG</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>SUMUP  .TRAUBENGLUECK//MAINZ/DE/0</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">100.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-21</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>CWDL</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>Musterbank</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>Karte 4921</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
    </Rpt>
  </BkToCstmrAcctRpt>
</Document>`;
    const parsed = parseCamt(xml);
    expect(parsed.transactions).toHaveLength(3);
    const [barbershop, sumup, atm] = parsed.transactions;
    expect(cashWithdrawalClusterNeedle(barbershop?.description)).toBeNull();
    expect(isCashWithdrawalBookingText(barbershop?.description)).toBe(false);
    expect(cashWithdrawalClusterNeedle(sumup?.description)).toBeNull();
    expect(isCashWithdrawalBookingText(sumup?.description)).toBe(false);
    expect(cashWithdrawalClusterNeedle(atm?.description)).toBe(
      "cash withdrawal",
    );
    expect(isCashWithdrawalBookingText(atm?.description)).toBe(true);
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
