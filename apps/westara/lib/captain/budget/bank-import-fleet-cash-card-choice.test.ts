import { describe, expect, it } from "vitest";

import { parseCamt } from "@/lib/captain/ai/bank-camt-parsers-shared";
import { resolveBankImportFleetCashEligibility } from "@/lib/captain/budget/bank-import-fleet-cash-shared";

/**
 * Card Fleet cash: trust the account the captain picked explicitly.
 * A VR card CAMT carries only the holder (Acct/Ownr/Nm), so the file name
 * alone can never prove it is the card's own statement.
 */

const cardAccount = {
  id: "acct-card",
  name: "SYNTH Kreditkartenkonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

const giroAccount = {
  id: "acct-giro",
  name: "SYNTH Girokonto",
  accountType: "bank_cash",
  nativeCurrency: "EUR",
};

const cardBase = {
  accountId: cardAccount.id,
  account: cardAccount,
  closing: -123.45,
  currency: "EUR",
  integrityStatus: "balanced" as const,
  periodEnd: "2026-11-30",
  fileAccountName: "MUSTER MAX",
  ledgerDatesKnown: true,
  storedOpeningAsOf: "2026-10-31",
  latestBookingDate: "2026-11-28",
};

describe("card Fleet cash: explicit account pick", () => {
  it("1: holder-named file on an explicitly picked card account is eligible with a card confirm", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountExplicit: true,
    });
    expect(e.eligible).toBe(true);
    expect(e.reason).toBeNull();
    expect(e.requiresCardConfirm).toBe(true);
    expect(e.defaultOn).toBe(false);
    expect(e.closing).toBe(-123.45);
    expect(e.asOfDate).toBe("2026-11-30");
  });

  it("2: the same file without an explicit pick stays card_account", () => {
    const omitted = resolveBankImportFleetCashEligibility(cardBase);
    expect(omitted).toMatchObject({
      eligible: false,
      reason: "card_account",
      requiresCardConfirm: false,
    });
    const auto = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountExplicit: false,
    });
    expect(auto).toMatchObject({
      eligible: false,
      reason: "card_account",
      requiresCardConfirm: false,
    });
  });

  it("3: a sibling Giro statement (holder name, positive closing) on the card account is not eligible, even when explicit", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      closing: 220.13,
      accountExplicit: true,
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("card_account");
    expect(e.requiresCardConfirm).toBe(false);
  });

  it("4: a card-named file on a card account with a positive closing is not eligible", () => {
    const named = resolveBankImportFleetCashEligibility({
      ...cardBase,
      fileAccountName: "SYNTH Kreditkarte",
      closing: 220.13,
    });
    expect(named.eligible).toBe(false);
    expect(named.reason).toBe("card_account");
    const explicit = resolveBankImportFleetCashEligibility({
      ...cardBase,
      fileAccountName: "SYNTH Kreditkarte",
      closing: 220.13,
      accountExplicit: true,
    });
    expect(explicit.eligible).toBe(false);
    expect(explicit.reason).toBe("card_account");
  });

  it("4b: a card-named file on a card account with closing <= 0 needs the card confirm", () => {
    const zero = resolveBankImportFleetCashEligibility({
      ...cardBase,
      fileAccountName: "SYNTH Kreditkarte",
      closing: 0,
    });
    expect(zero.eligible).toBe(true);
    expect(zero.requiresCardConfirm).toBe(true);
    expect(zero.zeroClosing).toBe(true);
  });

  it("5: Giro account + holder file stays eligible without a card confirm; a card file on Giro stays card_statement", () => {
    const giro = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountId: giroAccount.id,
      account: giroAccount,
      closing: 220.13,
      accountExplicit: true,
    });
    expect(giro.eligible).toBe(true);
    expect(giro.requiresCardConfirm).toBe(false);
    expect(giro.closing).toBe(220.13);

    const giroFile = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountId: giroAccount.id,
      account: giroAccount,
      fileAccountName: "SYNTH Girokonto",
      closing: 220.13,
    });
    expect(giroFile.eligible).toBe(true);
    expect(giroFile.requiresCardConfirm).toBe(false);

    const cardOnGiro = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountId: giroAccount.id,
      account: giroAccount,
      fileAccountName: "SYNTH Kreditkarte",
      accountExplicit: true,
    });
    expect(cardOnGiro.eligible).toBe(false);
    expect(cardOnGiro.reason).toBe("card_statement");
    expect(cardOnGiro.requiresCardConfirm).toBe(false);
  });

  it("6: an explicit card pick with a statement older than the latest booking is stale", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...cardBase,
      accountExplicit: true,
      latestBookingDate: "2026-12-02",
    });
    expect(e.eligible).toBe(false);
    expect(e.reason).toBe("stale_statement");
    expect(e.requiresCardConfirm).toBe(false);
  });

  it("explicit card pick keeps unknown_ledger and no_closing", () => {
    expect(
      resolveBankImportFleetCashEligibility({
        ...cardBase,
        accountExplicit: true,
        ledgerDatesKnown: false,
      }).reason,
    ).toBe("unknown_ledger");
    expect(
      resolveBankImportFleetCashEligibility({
        ...cardBase,
        accountExplicit: true,
        closing: null,
      }).reason,
    ).toBe("no_closing");
  });
});

/** VR-like card report: IBAN + holder only, no Acct/Nm, debit balances. */
const vrLikeCardCamt052 = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
<BkToCstmrAcctRpt>
<Rpt>
<Id>SYNTH-RPT-1</Id>
<Acct>
  <Id><IBAN>DE00000000000000000001</IBAN></Id>
  <Ccy>EUR</Ccy>
  <Ownr><Nm>MUSTER MAX</Nm></Ownr>
</Acct>
<FrToDt>
  <FrDtTm>2026-11-01T00:00:00</FrDtTm>
  <ToDtTm>2026-11-30T23:59:59</ToDtTm>
</FrToDt>
<Bal>
  <Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp>
  <Amt Ccy="EUR">100.00</Amt>
  <CdtDbtInd>DBIT</CdtDbtInd>
</Bal>
<Bal>
  <Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp>
  <Amt Ccy="EUR">123.45</Amt>
  <CdtDbtInd>DBIT</CdtDbtInd>
</Bal>
<Ntry>
<Amt Ccy="EUR">120.77</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-11-10</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>SYNTH SHOP ONE</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
<Ntry>
<Amt Ccy="EUR">19.99</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-11-20</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>SYNTH SHOP TWO</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
</Rpt>
</BkToCstmrAcctRpt>
</Document>`;

describe("7: VR-like card CAMT through the resolver", () => {
  const parsed = parseCamt(vrLikeCardCamt052);

  it("parses the holder as the account name and a negative closing", () => {
    expect(parsed.errors).toEqual([]);
    expect(parsed.statement?.accountName).toBe("MUSTER MAX");
    expect(parsed.statement?.iban).toBe("DE00000000000000000001");
    expect(parsed.statement?.closing).toBe(-123.45);
    expect(parsed.transactions).toHaveLength(2);
  });

  const fromFile = {
    accountId: cardAccount.id,
    account: cardAccount,
    closing: parsed.statement?.closing ?? null,
    currency: parsed.statement?.currency ?? null,
    integrityStatus: "balanced" as const,
    periodEnd: parsed.statement?.periodEnd ?? null,
    fileAccountName: parsed.statement?.accountName ?? null,
    ledgerDatesKnown: true,
    latestBookingDate: "2026-11-20",
  };

  it("explicit card pick → eligible with a card confirm", () => {
    const e = resolveBankImportFleetCashEligibility({
      ...fromFile,
      accountExplicit: true,
    });
    expect(e).toMatchObject({
      eligible: true,
      reason: null,
      requiresCardConfirm: true,
      closing: -123.45,
      asOfDate: "2026-11-30",
      defaultOn: false,
    });
  });

  it("auto-matched card account → card_account", () => {
    const e = resolveBankImportFleetCashEligibility(fromFile);
    expect(e.reason).toBe("card_account");
    expect(e.eligible).toBe(false);
  });
});
