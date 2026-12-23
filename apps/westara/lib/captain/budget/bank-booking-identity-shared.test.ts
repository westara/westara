import { describe, expect, it } from "vitest";
import { parseCamt } from "@/lib/captain/ai/bank-camt-parsers-shared";
import {
  bankBookingCategorizeText,
  bankBookingHashDescription,
  bankBookingHeadline,
  budgetSuggestExampleLabels,
  cardProcessorViaLabel,
  composeBankBookingPayee,
  extractBookingHeadline,
  healBankBookingPayee,
  isGenericBookingType,
  isPaymentRailName,
  isRemittanceLikeText,
  parseBankBookingPayee,
  resolveBankBookingDisplay,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import {
  cashWithdrawalClusterNeedle,
  isCashWithdrawalBookingText,
  isCashWithdrawalSplitSource,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";

describe("isPaymentRailName", () => {
  it("flags international acquirers and DE card rails", () => {
    expect(isPaymentRailName("SG-VR Payment GmbH")).toBe(true);
    expect(isPaymentRailName("PayPal (Europe) S.a.r.l.")).toBe(true);
    expect(isPaymentRailName("Stripe Payments UK Ltd")).toBe(true);
    expect(isPaymentRailName("SUMUP LIMITED")).toBe(true);
    expect(isPaymentRailName("Klarna Bank AB")).toBe(true);
  });

  it("does not treat a bank or grocer as a rail", () => {
    expect(isPaymentRailName("Musterbank eG")).toBe(false);
    expect(isPaymentRailName("REWE Markt GmbH")).toBe(false);
    expect(isPaymentRailName("DAK-Gesundheit")).toBe(false);
  });

  it("flags a bare Visa / Mastercard counterpart as a rail", () => {
    expect(isPaymentRailName("VISA")).toBe(true);
    expect(isPaymentRailName("Visa Debitkarte")).toBe(true);
    expect(isPaymentRailName("Mastercard")).toBe(true);
  });
});

describe("isRemittanceLikeText / extractBookingHeadline", () => {
  it("flags POS slogans, store ids, and card-scheme paths", () => {
    expect(isRemittanceLikeText("REWE SAGT DANKE. 40000001/Musterweg")).toBe(
      true,
    );
    expect(isRemittanceLikeText("DEEPEND//FRANKFURT AM/DE/O")).toBe(true);
    expect(isRemittanceLikeText("ALDI SE + CO. KG/MUSTERSTR. 49/DE")).toBe(
      true,
    );
  });

  it("does not flag a legal name or a joint household counterpart", () => {
    expect(isRemittanceLikeText("REWE Markt GmbH")).toBe(false);
    expect(isRemittanceLikeText("Nina Beispiel")).toBe(false);
    expect(isRemittanceLikeText("Adler/Adler-Horn")).toBe(false);
  });

  it("does not flag a quarterly fraction in a pension name", () => {
    const pension = "Rente Max Beispiel, incl. ZVK 1/4 Jährl. 123 €";
    expect(isRemittanceLikeText(pension)).toBe(false);
    expect(extractBookingHeadline(pension)).toBe(pension);
  });

  it("flags a street slash with a house number", () => {
    expect(isRemittanceLikeText("ALDI SE + CO. KG/MUSTERSTR. 49")).toBe(true);
    expect(isRemittanceLikeText("GS-Kiosk/Musterweg 33/Musterstadt")).toBe(
      true,
    );
  });

  it("cuts the merchant off a Girocard slip", () => {
    expect(extractBookingHeadline("REWE SAGT DANKE. 40000001/Musterweg")).toBe(
      "REWE SAGT DANKE",
    );
    expect(extractBookingHeadline("DEEPEND//FRANKFURT AM/DE/O")).toBe(
      "DEEPEND",
    );
    expect(extractBookingHeadline("Adler/Adler-Horn")).toBe("Adler/Adler-Horn");
    // G387-1: a postcode sitting before the 8-character cut minimum must
    // not keep "Umsatz vom" in the headline.
    expect(
      extractBookingHeadline("LIDL 12345 BERLIN Umsatz vom 29.09.2023"),
    ).toBe("LIDL 12345 BERLIN");
  });

  it("treats Kartenzahlung as a generic booking type", () => {
    expect(isGenericBookingType("Kartenzahlung")).toBe(true);
    expect(isGenericBookingType("Kartenzahlung girocard")).toBe(true);
    expect(isGenericBookingType("Kontotransfer")).toBe(false);
  });
});

describe("resolveBankBookingDisplay", () => {
  it("uses counterpart as title and purpose as memo", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "REWE Markt GmbH",
      purpose: "REWE SAGT DANKE. 40000001/Neustadt",
    });
    expect(d.title).toBe("REWE Markt GmbH");
    expect(d.memo).toMatch(/REWE SAGT DANKE/);
    expect(d.payee.startsWith("REWE Markt GmbH\n")).toBe(true);
  });

  it("inverts when counterpart is a payment rail", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "SG-VR Payment GmbH",
      purpose: "Bäcker Dries sagt Danke/WIESBADEN/DE",
    });
    expect(d.title).toBe("Bäcker Dries sagt Danke");
    expect(d.memo).toBe("WIESBADEN/DE");
    expect(d.payee.startsWith("Bäcker Dries sagt Danke\n")).toBe(true);
  });

  it("derives the shop when Cdtr is DZ BANK AG on a girocard slip", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "DZ BANK AG",
      purpose:
        "Muster Salon/Musterstadt/DE/0 07.10.2026 / 08:12 OrtszeitECTL R0000001 40000001/000001/1/1001 REF 100001",
    });
    expect(d.title).toBe("Muster Salon");
    expect(d.memo).toMatch(/Musterstadt/i);
    expect(d.payee.startsWith("Muster Salon\n")).toBe(true);
  });

  it("keeps a normal transfer to DZ BANK AG", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "DZ BANK AG",
      purpose: "Darlehensrate Konto 123456",
    });
    expect(d.title).toBe("DZ BANK AG");
    expect(d.memo).toMatch(/Darlehensrate/);
  });

  it("extracts the merchant when Girocard omits a counterpart", () => {
    const d = resolveBankBookingDisplay({
      purpose: "REWE SAGT DANKE. 40000001/Musterweg",
      bookingType: "Kartenzahlung",
    });
    expect(d.title).toBe("REWE SAGT DANKE");
    expect(d.memo).toBe("40000001/Musterweg");
    expect(d.payee).not.toMatch(/Kartenzahlung/i);
  });

  it("extracts a short card-scheme merchant", () => {
    const d = resolveBankBookingDisplay({
      purpose: "DEEPEND//FRANKFURT AM/DE/O",
      bookingType: "Kartenzahlung girocard",
    });
    expect(d.title).toBe("DEEPEND");
    expect(d.memo).toBe("FRANKFURT AM/DE/O");
  });

  it("keeps a longer purpose when the counterpart name is only a short slip", () => {
    const purpose = `${"Beitrag Krankenversicherung ".repeat(6)}Ref 123456`;
    const resolved = resolveBankBookingDisplay({
      counterpart: "KRANKENKASSE/Beitrag 12345",
      purpose,
      bookingType: "Basislastschrift",
    });
    expect(resolved.title.length).toBeGreaterThan(0);
    expect(resolved.title).not.toBe(purpose);
    expect(resolved.memo).toContain("Ref 123456");
    expect(resolved.payee).toContain("Ref 123456");
    expect(resolved.payee).not.toMatch(/Basislastschrift/i);
  });

  it("treats a remittance-like counterpart as a slip, not Empfänger", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "REWE SAGT DANKE. 40000001/Musterweg",
      purpose: "REWE SAGT DANKE. 40000001/Musterweg",
      bookingType: "Kartenzahlung",
    });
    expect(d.title).toBe("REWE SAGT DANKE");
    expect(d.memo).toBe("40000001/Musterweg");
  });

  it("keeps a person counterpart on a transfer", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "Nina Beispiel",
      purpose: "Miete",
      bookingType: "Kontotransfer",
    });
    expect(d.title).toBe("Nina Beispiel");
    expect(d.memo).toBe("Miete");
  });

  it("does not slash-cut a joint counterpart name", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "Adler/Adler-Horn",
      purpose: "Miete Musterweg",
    });
    expect(d.title).toBe("Adler/Adler-Horn");
    expect(d.memo).toBe("Miete Musterweg");
  });

  it("keeps a bank counterpart on securities settlement", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "Musterbank eG",
      purpose: "WERTPAPIERABRECHNUNG KAUF WKN A2QPMG",
    });
    expect(d.title).toBe("Musterbank eG");
    expect(d.memo).toMatch(/WERTPAPIERABRECHNUNG/);
    expect(bankBookingCategorizeText(d.payee)).toMatch(/WERTPAPIERABRECHNUNG/);
  });

  it("falls back to purpose when counterpart is missing", () => {
    const d = resolveBankBookingDisplay({
      purpose: "ALDI SE + CO. KG/MUSTERSTR. 49",
    });
    expect(d.title).toBe("ALDI SE + CO. KG");
    expect(d.memo).toBe("MUSTERSTR. 49");
  });

  it("keeps an ATM Buchungstext when the purpose never names the machine", () => {
    const sparkasse = resolveBankBookingDisplay({
      counterpart: "Sparkasse Hannover",
      purpose: "Karte 4921",
      bookingType: "GA",
    });
    expect(sparkasse.memo).toMatch(/Geldautomat/);
    expect(sparkasse.payee).toMatch(/Geldautomat/);

    const ing = resolveBankBookingDisplay({
      counterpart: "ING",
      purpose: "Karte 4921",
      bookingType: "Bargeldauszahlung",
    });
    expect(ing.memo).toMatch(/Bargeldauszahlung/);

    const shop = resolveBankBookingDisplay({
      counterpart: "REWE",
      purpose: "REWE SAGT DANKE",
      bookingType: "Kartenzahlung",
    });
    expect(shop.payee).not.toMatch(/Geldautomat|Bargeldauszahlung/);

    const deutscheBank = resolveBankBookingDisplay({
      counterpart: "Deutsche Bank",
      purpose: "Berliner Str. 12",
      bookingType: "Geldautomat Berliner Str. 12",
    });
    expect(deutscheBank.payee).toMatch(/Geldautomat/);

    const bareKartenverfuegung = resolveBankBookingDisplay({
      counterpart: "Commerzbank",
      purpose: "Karte 4921",
      bookingType: "Kartenverfügung",
    });
    expect(bareKartenverfuegung.payee).not.toMatch(/Kartenverfügung/);

    const posdWithAtmLabel = resolveBankBookingDisplay({
      counterpart: "DZ BANK AG",
      purpose: "Diamond Barbershop//Frankfurt am/DE/0",
      bookingType: "Geldautomat",
      bankTxCode: "POSD",
    });
    expect(posdWithAtmLabel.payee).not.toMatch(/Geldautomat/);

    const cwdlKartenverfuegung = resolveBankBookingDisplay({
      counterpart: "Commerzbank",
      purpose: "Karte 4921",
      bookingType: "Kartenverfügung",
      bankTxCode: "CWDL",
    });
    expect(cwdlKartenverfuegung.payee).toMatch(/Cash withdrawal/);
  });

  it("shows the ATM purpose, not the bank name twice", () => {
    const labels = budgetSuggestExampleLabels(
      [
        "MUSTERBANK EG\nMUSTERBANK EG Musterstadt CRS girocard GA 37040044",
        "MUSTERBANK EG\nMUSTERBANK EG Musterstadt CRS girocard GA 50669999",
      ],
      { cashWithdrawal: true },
    );
    expect(labels[0]).toMatch(/girocard GA 37040044/);
    expect(labels[1]).toMatch(/girocard GA 50669999/);
    expect(labels[0]).not.toBe(labels[1]);
  });

  it("uses N26-style payee as counterpart with no memo", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "Spotify",
    });
    expect(d).toEqual({
      title: "Spotify",
      memo: null,
      payee: "Spotify",
    });
  });

  it("inverts a bare Visa counterpart so the shop is the title", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "VISA",
      purpose: "LIME RIDE UNP3 DE FRANKFURT EUR 2,25 Umsatz vom 28.12.2025",
    });
    expect(d.title).toBe("LIME RIDE UNP3");
    expect(d.memo).toMatch(/FRANKFURT|Umsatz/i);
  });

  it("uses the shop from Verwendungszweck when Name is the card holder", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "MUSTER MAX",
      purpose:
        "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 27.09.2023",
      invertCardHolderSlip: true,
    });
    expect(d.title).toBe("SYNTHTOOL, SOFTWARE");
    expect(d.memo).toMatch(/Umsatz vom 27\.09\.2023/);
    expect(d.title).not.toBe("MUSTER MAX");
  });

  it("G387-1: a short shop before a postcode still inverts off the card holder", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "MUSTER MAX",
      purpose: "LIDL 12345 BERLIN Umsatz vom 29.09.2023",
      invertCardHolderSlip: true,
    });
    expect(d.title).toBe("LIDL 12345 BERLIN");
    expect(d.title).not.toBe("MUSTER MAX");
  });

  it("C387-2: without invertCardHolderSlip the holder stays the title (AIS / CAMT)", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "MUSTER MAX",
      purpose:
        "SYNTHTOOL, SOFTWARE US SYNTHTOOL.COM EUR 17,23 1,00% AUSLANDSUMS. 0,17Umsatz vom 27.09.2023",
    });
    expect(d.title).toBe("MUSTER MAX");
  });

  it("leaves a Giro counterpart unchanged when purpose has no Umsatz vom", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "MUSTER MAX",
      purpose: "Miete Oktober",
    });
    expect(d.title).toBe("MUSTER MAX");
    expect(d.memo).toBe("Miete Oktober");
  });

  it("leaves a counterpart unchanged when purpose is only Umsatz vom", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "REWE Markt GmbH",
      purpose: "Umsatz vom 27.09.2023",
    });
    expect(d.title).toBe("REWE Markt GmbH");
  });

  it("splits a rail * shop counterpart when purpose is empty", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "SUMUP *REWE",
    });
    expect(d.title).toBe("REWE");
    expect(d.memo).toBe("SUMUP *REWE");
  });

  it("extracts a Commerzbank Buchungstext slip", () => {
    const d = resolveBankBookingDisplay({
      bookingType: "REWE SAGT DANKE. 40000001/Musterweg",
    });
    expect(d.title).toBe("REWE SAGT DANKE");
    expect(d.memo).toBe("40000001/Musterweg");
  });

  it("extracts an address-slash counterpart", () => {
    const d = resolveBankBookingDisplay({
      counterpart: "ALDI SE + CO. KG/MUSTERSTR. 49",
    });
    expect(d.title).toBe("ALDI SE + CO. KG");
    expect(d.memo).toBe("MUSTERSTR. 49");
  });
});

describe("compose / parse bank booking payee", () => {
  it("round-trips title and memo", () => {
    const payee = composeBankBookingPayee(
      "REWE Markt GmbH",
      "REWE SAGT DANKE. 44400",
    );
    expect(parseBankBookingPayee(payee)).toEqual({
      title: "REWE Markt GmbH",
      memo: "REWE SAGT DANKE. 44400",
    });
  });

  it("treats a single-line payee as title only", () => {
    expect(parseBankBookingPayee("DM Drogerie")).toEqual({
      title: "DM Drogerie",
      memo: null,
    });
  });

  it("does not clip a long stored counterpart on parse", () => {
    const title = "Musterbank eG Wertpapierabrechnung Sondervermögen";
    expect(parseBankBookingPayee(`${title}\nWKN A2QPMG`)).toEqual({
      title,
      memo: "WKN A2QPMG",
    });
    expect(parseBankBookingPayee(title)).toEqual({ title, memo: null });
  });
});

describe("bankBookingHashDescription", () => {
  it("prefers purpose for CAMT-stable hashes", () => {
    expect(
      bankBookingHashDescription(
        {
          counterpart: "REWE Markt GmbH",
          purpose: "REWE SAGT DANKE",
        },
        "purpose",
      ),
    ).toBe("REWE SAGT DANKE");
  });

  it("prefers counterpart for German CSV-stable hashes", () => {
    expect(
      bankBookingHashDescription(
        {
          counterpart: "REWE Markt GmbH",
          purpose: "REWE SAGT DANKE",
        },
        "counterpart",
      ),
    ).toBe("REWE Markt GmbH");
  });

  it("does not follow the display title on a Girocard fallback", () => {
    expect(
      bankBookingHashDescription(
        {
          purpose: "REWE SAGT DANKE. 40000001/Musterweg",
          bookingType: "Kartenzahlung",
        },
        "purpose",
      ),
    ).toBe("REWE SAGT DANKE. 40000001/Musterweg");
  });
});

describe("healBankBookingPayee", () => {
  it("splits a stored Girocard slip parked in Empfänger", () => {
    const healed = healBankBookingPayee(
      "REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung",
    );
    expect(healed.title).toBe("REWE SAGT DANKE");
    expect(healed.memo).toBe("40000001/Musterweg");
  });

  it("leaves a clean counterpart + purpose row alone", () => {
    const healed = healBankBookingPayee(
      "REWE Markt GmbH\nREWE SAGT DANKE. 40000001/Neustadt",
    );
    expect(healed.title).toBe("REWE Markt GmbH");
    expect(healed.memo).toMatch(/REWE SAGT DANKE/);
  });

  it("surfaces Muster Salon from a stored DZ BANK AG girocard row", () => {
    const healed = healBankBookingPayee(
      "DZ BANK AG\nMuster Salon/Musterstadt/DE/0 07.10.2026 / 08:12 OrtszeitECTL R0000001 40000001/000001/1/1001 REF 100001",
    );
    expect(healed.title).toBe("Muster Salon");
    expect(healed.memo).toMatch(/Musterstadt/i);
  });

  it("keeps a manual Empfänger rename over a processor remittance", () => {
    const healed = healBankBookingPayee(
      "Mein Friseur\nMuster Salon/Musterstadt/DE/0 OrtszeitECTL",
    );
    expect(healed.title).toBe("Mein Friseur");
  });

  it("keeps a captain-edited title when leftover remittance is the memo", () => {
    const healed = healBankBookingPayee("Weekly groceries\n40000001/Musterweg");
    expect(healed.title).toBe("Weekly groceries");
    expect(healed.memo).toBe("40000001/Musterweg");
  });

  it("does not re-extract a remittance-like title the captain saved", () => {
    const stored = composeBankBookingPayee(
      "REWE SAGT DANKE. 40000001/Musterweg",
      "Umsatz vom 12.08.2026 Visa",
    );
    const healed = healBankBookingPayee(stored);
    expect(healed.title).toBe("REWE SAGT DANKE. 40000001/Musterweg");
    expect(healed.memo).toMatch(/Umsatz/i);
  });

  it("round-trips a World Vision title that includes PID", () => {
    const stored = composeBankBookingPayee(
      "World Vision Deutschland PID 001234567",
      "PID 001234567",
    );
    expect(stored).toContain("\n");
    const healed = healBankBookingPayee(stored);
    expect(healed.title).toBe("World Vision Deutschland PID 001234567");
  });
});

describe("bankBookingHeadline", () => {
  it("returns the Empfänger title from a stored Girocard slip", () => {
    expect(
      bankBookingHeadline("REWE SAGT DANKE. 40000001/Musterweg\nKartenzahlung"),
    ).toBe("REWE SAGT DANKE");
  });
});

describe("cardProcessorViaLabel", () => {
  it("returns DZ BANK AG when bankPayee is the processor", () => {
    expect(
      cardProcessorViaLabel({
        payee: "Muster Salon\nMusterstadt am/DE/0",
        bankPayee: "DZ BANK AG",
      }),
    ).toBe("DZ BANK AG");
  });

  it("returns the processor when the stored Empfänger is still the rail", () => {
    expect(
      cardProcessorViaLabel({
        payee: "DZ BANK AG\nMuster Salon/Musterstadt/DE/0 OrtszeitECTL R1",
        bankPayee: null,
      }),
    ).toBe("DZ BANK AG");
  });

  it("stays quiet after a manual rename", () => {
    expect(
      cardProcessorViaLabel({
        payee: "Mein Friseur\nMusterstadt am/DE/0 OrtszeitECTL",
        bankPayee: "DZ BANK AG",
      }),
    ).toBe("DZ BANK AG");
    // Manual Empfänger that is not the derived shop still shows via when
    // bankPayee is the processor — only a matching processor title is quiet.
    expect(
      cardProcessorViaLabel({
        payee: "Mein Friseur",
        bankPayee: null,
      }),
    ).toBeNull();
  });
});

describe("CAMT POSD regressions (card 353796101)", () => {
  it("falls back to Ustrd merchant for DZ BANK AG POSD, avoids cash_spent/ATM, and de-duplicates UltmtCdtr/Ustrd payee", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
  <BkToCstmrAcctRpt>
    <Rpt>
      <Acct><Id><IBAN>DE00500105175407324931</IBAN></Id></Acct>
      <Ntry>
        <Amt Ccy="EUR">7.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-21</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>POSD</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>DZ BANK AG</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>SUMUP .MUSTERCAFE/MAINZ/DE/0 19.12.2026 / 16:34 OrtszeitECTL M2TANCV3 50000001/000001/1/1001 REF 429146</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">9.40</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-07</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>POSD</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>DZ BANK AG</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>PAYPAL-.ESPRESSO BAR/FRANKFURT/DE/0 04.12.2026 / 09:33 OrtszeitCICC/FPIN 72269069 50000001/000001/1/1001 REF 874389</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">15.95</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-03</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>POSD</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties><Cdtr><Pty><Nm>DZ BANK AG</Nm></Pty></Cdtr></RltdPties>
          <RmtInf><Ustrd>Baeckerei Muster</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
      <Ntry>
        <Amt Ccy="EUR">18.00</Amt>
        <CdtDbtInd>DBIT</CdtDbtInd>
        <BookgDt><Dt>2026-12-14</Dt></BookgDt>
        <BkTxCd><Domn><Cd>PMNT</Cd><Fmly><Cd>CCRD</Cd><SubFmlyCd>POSD</SubFmlyCd></Fmly></Domn></BkTxCd>
        <NtryDtls><TxDtls>
          <RltdPties>
            <Cdtr><Pty><Nm>DZ BANK AG</Nm></Pty></Cdtr>
            <UltmtCdtr><Pty><Nm>Hot-Seat enjoy the gam//Heidelberg/DE/0</Nm></Pty></UltmtCdtr>
          </RltdPties>
          <RmtInf><Ustrd>Hot-Seat enjoy the gam/Heidelberg/DE/0 11.12.2026 / 14:46 OrtszeitECTL/NPIN 99999999 50000001/000002/3/1002 REF 103927</Ustrd></RmtInf>
        </TxDtls></NtryDtls>
        <AddtlNtryInf>Kartenverfügung</AddtlNtryInf>
      </Ntry>
    </Rpt>
  </BkToCstmrAcctRpt>
</Document>`;
    const parsed = parseCamt(xml);
    expect(parsed.transactions).toHaveLength(4);
    const [sumup, paypal, plainPosd, hotSeat] = parsed.transactions;

    // (a) DZ BANK AG creditor falls back to merchant in Ustrd (never DZ BANK AG / Unknown)
    expect(parseBankBookingPayee(sumup?.description).title).toBe("Mustercafe");
    expect(parseBankBookingPayee(paypal?.description).title).toBe(
      "Espresso Bar",
    );
    expect(parseBankBookingPayee(plainPosd?.description).title).toBe(
      "Baeckerei Muster",
    );

    // (b) POSD card payments are never ATM / cash_spent split sources
    for (const tx of parsed.transactions) {
      expect(cashWithdrawalClusterNeedle(tx.description)).toBeNull();
      expect(isCashWithdrawalBookingText(tx.description)).toBe(false);
      expect(isCashWithdrawalSplitSource(tx.description)).toBe(false);
    }
    expect(isCashWithdrawalSplitSource("Geldautomat", "PMNT/CCRD/POSD")).toBe(
      false,
    );

    // (c) UltmtCdtr + Ustrd payee is not doubled
    const hs = parseBankBookingPayee(hotSeat?.description);
    expect(hs.title).toBe("Hot-Seat enjoy the gam");
    expect(hs.memo).not.toMatch(/^Hot-Seat enjoy the gam/i);
    expect(hs.memo).toMatch(/^Heidelberg\/DE\/0/);
  });
});
