import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import {
  detectBankFormat,
  extractCamtStatementMeta,
  extractCsvOwnAccountIdentity,
  mergeCamtStatementChunks,
  parseBankCsv,
  parseCamt,
  parseCamtZip,
  uniqueBankStatementIdentity,
} from "@/lib/captain/ai/bank-csv-parsers";
import { SAMPLE_BANK_CSV } from "@/lib/captain/ai/bank-csv-shared";
import {
  computeStatementIntegrity,
  statementIntegrityTxsFromBankRows,
} from "@/lib/captain/budget/budget-statement-integrity-shared";

describe("parseBankCsv", () => {
  it("parses generic captain sample CSV", () => {
    const result = parseBankCsv(SAMPLE_BANK_CSV);
    expect(result.format).toBe("generic");
    expect(result.transactions.length).toBeGreaterThanOrEqual(8);
    expect(
      result.transactions.some((t) => t.description.includes("REWE")),
    ).toBe(true);
  });

  it("prefers payee over category on a generic export", () => {
    const csv = `Date,Category,Payee,Note,Amount
2026-02-17,Groceries,REWE Markt,Musterweg,-12.34`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("generic");
    expect(result.transactions[0]?.description.startsWith("REWE Markt")).toBe(
      true,
    );
    expect(result.transactions[0]?.description).toContain("Musterweg");
    expect(result.transactions[0]?.hashDescription).toBe("REWE Markt");
  });

  it("detects Revolut headers", () => {
    const headers = [
      "type",
      "product",
      "started date",
      "completed date",
      "description",
      "amount",
      "fee",
      "currency",
    ];
    expect(detectBankFormat(headers)).toBe("revolut");
  });

  it("detects Commerzbank semicolon export", () => {
    const csv = `Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag
01.03.2026;01.03.2026;Lastschrift;REWE Markt;-42,50`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("commerzbank");
    expect(result.transactions[0]?.amount).toBe(42.5);
    expect(result.transactions[0]?.flow).toBe("expense");
    expect(result.transactions[0]?.description).toBe("REWE Markt");
  });

  it("detects VR Bank export and uses counterparty as merchant", () => {
    const csv = `Bezeichnung Auftragskonto;IBAN Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag
Privatkonto;DE17;06.07.2026;REWE Markt GmbH;Kartenzahlung girocard;REWE SAGT DANKE. Neustadt;-88,98
Privatkonto;DE17;03.07.2026;Adler/Adler-Horn;Dauerauftrag;Miete Musterweg;-1234,50`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("volksbank");
    expect(
      result.transactions[0]?.description.startsWith("REWE Markt GmbH"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toContain("REWE SAGT DANKE");
    expect(result.transactions[0]?.hashDescription).toBe("REWE Markt GmbH");
    expect(
      result.transactions[1]?.description.startsWith("Adler/Adler-Horn"),
    ).toBe(true);
    expect(result.transactions[1]?.hashDescription).toBe("Adler/Adler-Horn");
  });

  it("prefers POS purpose when counterpart is a card acquirer", () => {
    const csv = `Bezeichnung Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag
Privatkonto;15.08.2026;SG-VR Payment GmbH;Kartenzahlung girocard;Bäcker Dries sagt Danke/WIESBADEN;-5,90`;
    const result = parseBankCsv(csv);
    expect(result.transactions[0]?.description.startsWith("Bäcker Dries")).toBe(
      true,
    );
    expect(result.transactions[0]?.description).toContain("WIESBADEN");
    expect(result.transactions[0]?.hashDescription).toBe("SG-VR Payment GmbH");
  });

  it("uses Sparkasse Beguenstigter as counterpart", () => {
    const csv = `Auftragskonto;Buchungstag;Buchungstext;Verwendungszweck;Beguenstigter/Zahlungspflichtiger;Betrag
DE17;17.02.2026;KARTENZAHLUNG;REWE SAGT DANKE. 40000001/Musterweg;REWE Markt GmbH;-12,34`;
    const result = parseBankCsv(csv);
    expect(
      result.transactions[0]?.description.startsWith("REWE Markt GmbH"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toContain("REWE SAGT DANKE");
    expect(result.transactions[0]?.hashDescription).toBe(
      "REWE SAGT DANKE. 40000001",
    );
  });

  it("picks Empfänger on a debit when Auftraggeber is also present", () => {
    const csv = `Buchungstag;Auftraggeber;Empfänger;Verwendungszweck;Betrag
17.02.2026;Max Beispiel;REWE Markt GmbH;Einkauf;-12,34
18.02.2026;Nina Beispiel;Max Beispiel;Miete;50,00`;
    const result = parseBankCsv(csv);
    expect(
      result.transactions[0]?.description.startsWith("REWE Markt GmbH"),
    ).toBe(true);
    expect(
      result.transactions[1]?.description.startsWith("Nina Beispiel"),
    ).toBe(true);
    expect(result.transactions[0]?.hashDescription).toBe("Max Beispiel");
    expect(result.transactions[1]?.hashDescription).toBe("Nina Beispiel");
  });

  it("extracts a Commerzbank Buchungstext slip", () => {
    const csv = `Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag
17.02.2026;17.02.2026;Lastschrift;REWE SAGT DANKE. 40000001/Musterweg;-12,34`;
    const result = parseBankCsv(csv);
    expect(
      result.transactions[0]?.description.startsWith("REWE SAGT DANKE"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toContain("Musterweg");
    expect(result.transactions[0]?.hashDescription).toBe(
      "REWE SAGT DANKE. 40000001/Musterweg",
    );
  });

  it("reads an ATM Umsatzart when Buchungstext is only the card line", () => {
    const csv = `Buchungstag;Wertstellung;Umsatzart;Buchungstext;Betrag
11.09.2026;11.09.2026;Bargeldauszahlung;Karte 4921;-100,00`;
    const result = parseBankCsv(csv);
    expect(result.transactions[0]?.description).toMatch(/Bargeldauszahlung/);
    expect(result.transactions[0]?.description).toMatch(/Karte 4921/);
  });

  it("reads a Sparkasse GA Buchungstext as a cash withdrawal", () => {
    const csv = `Auftragskonto;Buchungstag;Buchungstext;Verwendungszweck;Beguenstigter/Zahlungspflichtiger;Betrag
DE89370400440532013000;11.09.2026;GA;Karte 4921;Sparkasse Hannover;-100,00`;
    const result = parseBankCsv(csv);
    expect(result.transactions[0]?.description).toMatch(/Sparkasse Hannover/);
    expect(result.transactions[0]?.description).toMatch(/Geldautomat/);
  });

  it("extracts the merchant when Girocard leaves Empfänger empty", () => {
    const csv = `Bezeichnung Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag
Privatkonto;17.02.2026;;Kartenzahlung;REWE SAGT DANKE. 40000001/Musterweg;-12,34
Privatkonto;18.02.2026;;Kartenzahlung;DEEPEND//FRANKFURT AM/DE/O;-8,00`;
    const result = parseBankCsv(csv);
    expect(
      result.transactions[0]?.description.startsWith("REWE SAGT DANKE"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toContain("Musterweg");
    expect(result.transactions[0]?.description).not.toMatch(/Kartenzahlung/i);
    expect(result.transactions[0]?.hashDescription).toBe(
      "REWE SAGT DANKE. 40000001",
    );
    expect(result.transactions[1]?.description.startsWith("DEEPEND")).toBe(
      true,
    );
    expect(result.transactions[1]?.hashDescription).toBe("DEEPEND");
  });

  it("keeps the legacy hash key on card settlements", () => {
    const csv = `Bezeichnung Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Buchungstext;Verwendungszweck;Betrag
Privatkonto;29.06.2026;Musterbank eG;Basislastschrift;VISA Abrechnung EREF: KKV123;-867,11`;
    const result = parseBankCsv(csv);
    expect(
      result.transactions[0]?.description.startsWith("Musterbank eG"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toContain("VISA Abrechnung");
    expect(result.transactions[0]?.hashDescription).toBe(
      "Musterbank eG — credit card settlement",
    );
  });

  it("parses N26 export", () => {
    const csv = `Date,Payee,Account number,Transaction type,Payment reference,Amount (EUR),Amount (Foreign Currency),Type,Exchange Rate
2026-03-02,Spotify,DE123,Direct Debit,, -9.99,,,`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("n26");
    expect(result.transactions[0]?.description).toBe("Spotify");
  });

  it("prefers Wise merchant over a generic description", () => {
    const csv = `Date,Direction,Description,Merchant,Amount before fees,Currency
2026-02-17,OUT,Card transaction,REWE Frankfurt,-12.34,EUR`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("wise");
    expect(
      result.transactions[0]?.description.startsWith("REWE Frankfurt"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toContain("Card transaction");
    expect(result.transactions[0]?.hashDescription).toBe("REWE Frankfurt");
  });

  it("joins Verwendungszweck 1 and 2 for display", () => {
    const csv = `Buchungstag;Name Zahlungsbeteiligter;Verwendungszweck 1;Verwendungszweck 2;Betrag
17.02.2026;REWE Markt GmbH;REWE SAGT DANKE.;40000001/Musterweg;-12,34`;
    const result = parseBankCsv(csv);
    expect(
      result.transactions[0]?.description.startsWith("REWE Markt GmbH"),
    ).toBe(true);
    expect(result.transactions[0]?.description).toMatch(/SAGT DANKE/i);
    expect(result.transactions[0]?.description).toContain("Musterweg");
    expect(result.transactions[0]?.hashDescription).toBe("REWE Markt GmbH");
  });

  it("keeps N26 payee as title and payment reference as memo", () => {
    const csv = `Date,Payee,Account number,Transaction type,Payment reference,Amount (EUR)
2026-02-17,REWE,,Presentment,Musterweg 40000001,-12.34`;
    const result = parseBankCsv(csv);
    expect(result.transactions[0]?.description.startsWith("REWE")).toBe(true);
    expect(result.transactions[0]?.description).toContain("Musterweg");
    expect(result.transactions[0]?.hashDescription).toBe("REWE");
  });

  it("lifts a unique VR own-account IBAN and product name", () => {
    const csv = `Bezeichnung Auftragskonto;IBAN Auftragskonto;Buchungstag;Name Zahlungsbeteiligter;Betrag
Privatkonto;DE74 1234 5678 0000 0000 42;06.07.2026;REWE Markt GmbH;-88,98`;
    const result = parseBankCsv(csv);
    expect(result.statement?.iban).toBe("DE74123456780000000042");
    expect(result.statement?.accountName).toBe("Privatkonto");
    expect(result.statement?.institutionName).toBe("VR / Volksbank");
  });

  it("lifts Sparkasse Auftragskonto when it is a full IBAN", () => {
    const csv = `Auftragskonto;Datum;Buchungstext;Beguenstigter/Zahlungspflichtiger;Betrag
DE74123456780000000042;17.02.2026;KARTENZAHLUNG;REWE Markt GmbH;-12,34`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("sparkasse");
    expect(result.statement?.iban).toBe("DE74123456780000000042");
    expect(result.statement?.accountName).toBeNull();
    expect(result.statement?.institutionName).toBe("Sparkasse");
  });

  it("ignores a truncated Auftragskonto IBAN", () => {
    const csv = `Bezeichnung Auftragskonto;IBAN Auftragskonto;Buchungstag;Betrag
Privatkonto;DE17;06.07.2026;-88,98`;
    const result = parseBankCsv(csv);
    expect(result.statement?.iban).toBeNull();
    expect(result.statement?.accountName).toBe("Privatkonto");
  });

  it("does not take Empfänger IBAN as the own account", () => {
    const csv = `Buchungstag;Empfänger;IBAN Empfänger;Betrag
17.02.2026;REWE Markt GmbH;DE89370400440532013000;-12,34`;
    const result = parseBankCsv(csv);
    expect(result.statement).toBeNull();
  });

  it("does not treat N26 Account number as the own Giro", () => {
    const csv = `Date,Payee,Account number,Transaction type,Payment reference,Amount (EUR)
2026-03-01,Spotify,,Direct Debit,,-9.99
2026-03-02,Vermieter,DE89370400440532013000,Direct Debit,Miete,-1200.00
2026-03-03,REWE,,Presentment,Musterweg,-12.34`;
    const result = parseBankCsv(csv);
    expect(result.format).toBe("n26");
    expect(result.statement).toBeNull();
  });

  it("does not treat a bare IBAN column as the own Giro", () => {
    const csv = `Date,Payee,IBAN,Amount
2026-03-02,Vermieter,DE89370400440532013000,-1200.00
2026-03-03,REWE,,-12.34`;
    const result = parseBankCsv(csv);
    expect(result.statement).toBeNull();
  });

  it("returns null IBAN when two own accounts appear in one file", () => {
    const csv = `IBAN Auftragskonto;Buchungstag;Betrag
DE74123456780000000042;06.07.2026;-10,00
DE89370400440532013000;07.07.2026;-11,00`;
    const result = parseBankCsv(csv);
    expect(result.statement?.iban ?? null).toBeNull();
  });
});

describe("extractCsvOwnAccountIdentity", () => {
  it("requires a unique valid IBAN", () => {
    expect(
      extractCsvOwnAccountIdentity(
        ["iban auftragskonto", "betrag"],
        [["DE74123456780000000042", "-10,00"]],
      ),
    ).toEqual({
      iban: "DE74123456780000000042",
      accountName: null,
    });
  });

  it("does not treat a bare IBAN column as the own Giro", () => {
    const payee = "DE89370400440532013000";
    expect(
      extractCsvOwnAccountIdentity(
        ["buchungstag", "iban", "betrag"],
        [
          ["05.01.2026", payee, "-1200,00"],
          ["06.01.2026", payee, "-1200,00"],
        ],
      ),
    ).toEqual({ iban: null, accountName: null });
  });
});

describe("parseCamt (CAMT.052/053)", () => {
  const sampleCamt052 = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
<BkToCstmrAcctRpt>
<Rpt>
<Ntry>
<Amt Ccy="EUR">2.25</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-01-05</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>LIME RIDE UNP3 DE FRANKFURT EUR 2,25 Umsatz vom 28.12.2025 Visa Hauptkarte</Ustrd></RmtInf></TxDtls></NtryDtls>
<AddtlNtryInf>Basislastschrift</AddtlNtryInf>
</Ntry>
<Ntry>
<Amt Ccy="EUR">934.40</Amt><CdtDbtInd>CRDT</CdtDbtInd>
<BookgDt><Dt>2026-01-05</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>Abrechnung vom 18.12.2025 Visa Hauptkarte</Ustrd></RmtInf></TxDtls></NtryDtls>
<AddtlNtryInf>Überweisungsgutschr.</AddtlNtryInf>
</Ntry>
<Ntry>
<Amt Ccy="EUR">9.99</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<ValDt><Dt>2026-01-06</Dt></ValDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>APPLE.COM/BILL IE 08006645451 EUR 9,99 Umsatz vom 06.01.2026 Visa Hauptkarte</Ustrd></RmtInf></TxDtls></NtryDtls>
<AddtlNtryInf>Basislastschrift</AddtlNtryInf>
</Ntry>
</Rpt>
</BkToCstmrAcctRpt>
</Document>`;

  /** Balanced CAMT.053: open 1000 + income 934.40 − expenses 12.24 = close 1922.16 */
  const sampleCamt053Balanced = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt>
<Stmt>
<Id>2026-01</Id>
<Acct>
  <Id><IBAN>DE89370400440532013000</IBAN></Id>
  <Ccy>EUR</Ccy>
  <Nm>Girokonto Haushalt</Nm>
  <Ownr><Nm>Max Mustermann</Nm></Ownr>
  <Svcr><FinInstnId><Nm>Musterbank AG</Nm></FinInstnId></Svcr>
</Acct>
<FrToDt>
  <FrDtTm>2026-01-01T00:00:00</FrDtTm>
  <ToDtTm>2026-01-31T23:59:59</ToDtTm>
</FrToDt>
<Bal>
  <Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp>
  <Amt Ccy="EUR">1000.00</Amt>
  <CdtDbtInd>CRDT</CdtDbtInd>
</Bal>
<Bal>
  <Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp>
  <Amt Ccy="EUR">1922.16</Amt>
  <CdtDbtInd>CRDT</CdtDbtInd>
</Bal>
<Ntry>
<Amt Ccy="EUR">2.25</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-01-05</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>LIME RIDE</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
<Ntry>
<Amt Ccy="EUR">934.40</Amt><CdtDbtInd>CRDT</CdtDbtInd>
<BookgDt><Dt>2026-01-05</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>VISA refund</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
<Ntry>
<Amt Ccy="EUR">9.99</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-01-06</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>APPLE.COM</Ustrd></RmtInf></TxDtls></NtryDtls>
</Ntry>
</Stmt>
</BkToCstmrStmt>
</Document>`;

  /** Closing intentionally wrong → gap */
  const sampleCamt053Gap = sampleCamt053Balanced.replace(
    ">1922.16<",
    ">1900.00<",
  );

  it("parses CAMT.052 transactions with debit/credit and ISO dates", () => {
    const res = parseCamt(sampleCamt052);
    expect(res.format).toBe("camt052");
    expect(res.transactions.length).toBe(3);
    expect(res.transactions[0]).toMatchObject({
      date: "2026-01-05",
      amount: 2.25,
      flow: "expense",
    });
    expect(res.transactions[0].description).toContain("LIME RIDE");
    expect(res.transactions[0].hashDescription).toContain("LIME RIDE");
    expect(res.transactions[1]).toMatchObject({
      date: "2026-01-05",
      amount: 934.4,
      flow: "income",
    });
    expect(res.transactions[2].date).toBe("2026-01-06");
    expect(res.transactions[2].flow).toBe("expense");
    // No Bal blocks → no statement meta
    expect(res.statement).toBeNull();
  });

  it("uses CAMT creditor name as title and remittance as memo", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">4.63</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-08-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RltdPties><Cdtr><Nm>REWE Markt GmbH</Nm></Cdtr></RltdPties>
<RmtInf><Ustrd>REWE SAGT DANKE. Neustadt</Ustrd></RmtInf>
</TxDtls></NtryDtls>
<AddtlNtryInf>Kartenzahlung</AddtlNtryInf>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.description.startsWith("REWE Markt GmbH")).toBe(
      true,
    );
    expect(res.transactions[0]?.description).toContain("REWE SAGT DANKE");
    expect(res.transactions[0]?.hashDescription).toContain("REWE SAGT DANKE");
  });

  it("extracts the merchant when CAMT has remittance but no creditor", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">12.34</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-02-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RmtInf><Ustrd>REWE SAGT DANKE. 40000001/Musterweg</Ustrd></RmtInf>
</TxDtls></NtryDtls>
<AddtlNtryInf>Kartenzahlung</AddtlNtryInf>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.description.startsWith("REWE SAGT DANKE")).toBe(
      true,
    );
    expect(res.transactions[0]?.description).toContain("Musterweg");
    expect(res.transactions[0]?.description).not.toMatch(/Kartenzahlung/i);
    expect(res.transactions[0]?.hashDescription).toBe(
      "REWE SAGT DANKE. 40000001/Musterweg",
    );
  });

  it("joins CAMT Ustrd lines for display and hashes the first only", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">12.34</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-02-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RmtInf>
<Ustrd>REWE SAGT DANKE. 40000001</Ustrd>
<Ustrd>Musterweg//Frankfurt/DE</Ustrd>
</RmtInf>
</TxDtls></NtryDtls>
<AddtlNtryInf>Kartenzahlung</AddtlNtryInf>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.description.startsWith("REWE SAGT DANKE")).toBe(
      true,
    );
    expect(res.transactions[0]?.description).toMatch(/Musterweg|Frankfurt/i);
    expect(res.transactions[0]?.hashDescription).toBe(
      "REWE SAGT DANKE. 40000001",
    );
  });

  it("uses AddtlTxInf as the merchant when CAMT has no creditor", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">12.34</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-02-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RmtInf><Ustrd>40000001/Musterweg//Frankfurt/DE</Ustrd></RmtInf>
<AddtlTxInf>REWE SAGT DANKE</AddtlTxInf>
</TxDtls></NtryDtls>
<AddtlNtryInf>Kartenzahlung</AddtlNtryInf>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.description.startsWith("REWE SAGT DANKE")).toBe(
      true,
    );
    expect(res.transactions[0]?.description).toMatch(/Musterweg|Frankfurt/i);
    expect(res.transactions[0]?.hashDescription).toBe(
      "40000001/Musterweg//Frankfurt/DE",
    );
  });

  it("uses CAMT AddtlRmtInf when Ustrd is missing", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">12.34</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-02-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RmtInf><Strd><AddtlRmtInf>REWE SAGT DANKE. 40000001/Musterweg</AddtlRmtInf></Strd></RmtInf>
</TxDtls></NtryDtls>
<AddtlNtryInf>Kartenzahlung</AddtlNtryInf>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.description.startsWith("REWE SAGT DANKE")).toBe(
      true,
    );
    expect(res.transactions[0]?.description).toContain("Musterweg");
    expect(res.transactions[0]?.hashDescription).toBe("Kartenzahlung");
  });

  it("uses CAMT debtor name as title on a credit", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">20.00</Amt><CdtDbtInd>CRDT</CdtDbtInd>
<BookgDt><Dt>2026-08-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RltdPties>
<Dbtr><Nm>Paul Zimmer</Nm></Dbtr>
<Cdtr><Nm>Max Mustermann</Nm></Cdtr>
</RltdPties>
<RmtInf><Ustrd>Taschengeld</Ustrd></RmtInf>
</TxDtls></NtryDtls>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.flow).toBe("income");
    expect(res.transactions[0]?.description.startsWith("Paul Zimmer")).toBe(
      true,
    );
    expect(res.transactions[0]?.description).not.toContain("Max Mustermann");
    expect(res.transactions[0]?.hashDescription).toBe("Taschengeld");
  });

  it("hashes remittance-less CAMT on AddtlNtryInf then first Nm", () => {
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Ntry>
<Amt Ccy="EUR">1.00</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-08-17</Dt></BookgDt>
<NtryDtls><TxDtls>
<RltdPties>
<Dbtr><Nm>Max Mustermann</Nm></Dbtr>
<Cdtr><Nm>REWE Markt GmbH</Nm></Cdtr>
</RltdPties>
<AddtlTxInf>Kartendetail</AddtlTxInf>
</TxDtls></NtryDtls>
<AddtlNtryInf>Kartenzahlung</AddtlNtryInf>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const res = parseCamt(xml);
    expect(res.transactions[0]?.hashDescription).toBe("Kartenzahlung");
    expect(res.transactions[0]?.description.startsWith("REWE Markt GmbH")).toBe(
      true,
    );
  });

  it("detects camt.053 format label", () => {
    const xml53 = sampleCamt052
      .replace("camt.052.001.08", "camt.053.001.08")
      .replace("AcctRpt", "Stmt");
    const res = parseCamt(xml53);
    expect(res.format).toBe("camt053");
  });

  it("returns error when no entries", () => {
    const res = parseCamt(
      "<Document><BkToCstmrAcctRpt><Rpt></Rpt></BkToCstmrAcctRpt></Document>",
    );
    expect(res.transactions.length).toBe(0);
    expect(res.errors.length).toBeGreaterThan(0);
  });

  it("extracts OPBD/CLBD balances, period, IBAN, and account name from CAMT.053", () => {
    const meta = extractCamtStatementMeta(sampleCamt053Balanced);
    expect(meta.opening).toBe(1000);
    expect(meta.closing).toBe(1922.16);
    expect(meta.currency).toBe("EUR");
    expect(meta.periodStart).toBe("2026-01-01");
    expect(meta.periodEnd).toBe("2026-01-31");
    expect(meta.iban).toBe("DE89370400440532013000");
    expect(meta.accountName).toBe("Girokonto Haushalt");
  });

  it("falls back to account owner name when Acct/Nm is missing", () => {
    const xml = sampleCamt053Balanced
      .replace("<Nm>Girokonto Haushalt</Nm>", "")
      .replace(
        "<Svcr><FinInstnId><Nm>Musterbank AG</Nm></FinInstnId></Svcr>",
        "<Svcr><FinInstnId><Nm>Musterbank AG</Nm></FinInstnId></Svcr>",
      );
    const meta = extractCamtStatementMeta(xml);
    expect(meta.accountName).toBe("Max Mustermann");
  });

  it("does not use bank servicer name as account name", () => {
    const xml = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt><Stmt>
<Acct>
  <Id><IBAN>DE89370400440532013000</IBAN></Id>
  <Svcr><FinInstnId><Nm>Musterbank AG</Nm></FinInstnId></Svcr>
</Acct>
<Ntry><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>2026-01-05</Dt></BookgDt>
</Ntry>
</Stmt></BkToCstmrStmt></Document>`;
    const meta = extractCamtStatementMeta(xml);
    expect(meta.accountName).toBeNull();
    expect(meta.institutionName).toBe("Musterbank AG");
    expect(meta.iban).toBe("DE89370400440532013000");
  });

  it("decodes XML letter entities in servicer names", () => {
    const xml = `<?xml version="1.0"?>
<Document><BkToCstmrStmt><Stmt>
<Acct>
  <Id><IBAN>DE89370400440532013000</IBAN></Id>
  <Svcr><FinInstnId><Nm>Musterbank M&uuml;nchen eG</Nm></FinInstnId></Svcr>
</Acct>
</Stmt></BkToCstmrStmt></Document>`;
    expect(extractCamtStatementMeta(xml).institutionName).toBe(
      "Musterbank München eG",
    );
  });

  it("prefers OPBD over PRCD and CLBD over CLAV", () => {
    const xml = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.02">
<BkToCstmrStmt><Stmt>
<Bal><Tp><CdOrPrtry><Cd>PRCD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">10.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">100.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLAV</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">50.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">80.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
</Stmt></BkToCstmrStmt></Document>`;
    const meta = extractCamtStatementMeta(xml);
    expect(meta.opening).toBe(100);
    expect(meta.closing).toBe(80);
  });

  it("signs debit balances as negative", () => {
    const xml = `<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">25.00</Amt><CdtDbtInd>DBIT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">10.00</Amt><CdtDbtInd>DBIT</CdtDbtInd></Bal>`;
    const meta = extractCamtStatementMeta(xml);
    expect(meta.opening).toBe(-25);
    expect(meta.closing).toBe(-10);
  });

  it("attaches statement meta and reports balanced integrity for CAMT.053", () => {
    const res = parseCamt(sampleCamt053Balanced);
    expect(res.format).toBe("camt053");
    expect(res.multiStatement).toBe(false);
    expect(res.statement).toMatchObject({
      opening: 1000,
      closing: 1922.16,
      currency: "EUR",
      periodStart: "2026-01-01",
      periodEnd: "2026-01-31",
      iban: "DE89370400440532013000",
      accountName: "Girokonto Haushalt",
    });
    expect(res.transactions).toHaveLength(3);

    const { transactions, transactionCurrencies } =
      statementIntegrityTxsFromBankRows(res.transactions);
    const integrity = computeStatementIntegrity({
      opening: res.statement?.opening,
      closing: res.statement?.closing,
      transactions,
      currency: res.statement?.currency,
      transactionCurrencies,
      multiStatement: res.multiStatement,
    });
    expect(integrity.status).toBe("balanced");
    expect(integrity.expectedClose).toBe(1922.16);
  });

  it("reports gap when closing balance does not match transactions", () => {
    const res = parseCamt(sampleCamt053Gap);
    const { transactions } = statementIntegrityTxsFromBankRows(
      res.transactions,
    );
    const integrity = computeStatementIntegrity({
      opening: res.statement?.opening,
      closing: res.statement?.closing,
      transactions,
      currency: res.statement?.currency,
    });
    expect(integrity.status).toBe("gap");
    expect(integrity.expectedClose).toBe(1922.16);
    expect(integrity.delta).toBe(roundDelta(1900 - 1922.16));
  });

  it("marks multi-Stmt documents as multiStatement", () => {
    const multi = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt>
<Stmt>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-01-01</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>A</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
</Stmt>
<Stmt>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">2.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">2.00</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry><Amt Ccy="EUR">2.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-01-01</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>B</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
</Stmt>
</BkToCstmrStmt>
</Document>`;
    const res = parseCamt(multi);
    expect(res.multiStatement).toBe(true);
    expect(res.transactions.length).toBe(2);
  });

  it("keeps a unique IBAN across multi-Stmt documents", () => {
    const sameIban = `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.053.001.08">
<BkToCstmrStmt>
<Stmt>
<Acct><Id><IBAN>DE89370400440532010044</IBAN></Id><Nm>Giro</Nm></Acct>
<Ntry><Amt Ccy="EUR">1.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-01-01</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>A</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
</Stmt>
<Stmt>
<Acct><Id><IBAN>DE89 3704 0044 0532 0100 44</IBAN></Id><Nm>Giro</Nm></Acct>
<Ntry><Amt Ccy="EUR">2.00</Amt><CdtDbtInd>CRDT</CdtDbtInd><BookgDt><Dt>2026-02-01</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>B</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
</Stmt>
</BkToCstmrStmt>
</Document>`;
    const res = parseCamt(sameIban);
    expect(res.multiStatement).toBe(false);
    expect(res.statement?.iban).toBe("DE89370400440532010044");
    expect(res.statement?.accountName).toBe("Giro");
  });
});

describe("mergeCamtStatementChunks", () => {
  const iban = "DE74123456780000000042";

  it("chains same-IBAN chunks: first opening, last closing", () => {
    const merged = mergeCamtStatementChunks([
      {
        opening: 5000.1,
        closing: 4200.2,
        currency: "EUR",
        periodStart: null,
        periodEnd: null,
        iban,
        accountName: "Max Beispiel",
        institutionName: "VR Bank",
      },
      {
        opening: 3100.3,
        closing: 9000.4,
        currency: "EUR",
        periodStart: null,
        periodEnd: null,
        iban,
        accountName: "Max Beispiel",
        institutionName: "VR Bank",
      },
      {
        opening: 4200.2,
        closing: 3100.3,
        currency: "EUR",
        periodStart: null,
        periodEnd: null,
        iban,
        accountName: "Max Beispiel",
        institutionName: "VR Bank",
      },
    ]);
    expect(merged.multiAccount).toBe(false);
    expect(merged.statement).toMatchObject({
      opening: 5000.1,
      closing: 9000.4,
      iban,
      currency: "EUR",
    });
  });

  it("does not merge mixed IBANs", () => {
    const merged = mergeCamtStatementChunks([
      {
        opening: 1,
        closing: 2,
        currency: "EUR",
        periodStart: null,
        periodEnd: null,
        iban: "DE74123456780000000042",
        accountName: "A",
        institutionName: "VR Bank",
      },
      {
        opening: 3,
        closing: 4,
        currency: "EUR",
        periodStart: null,
        periodEnd: null,
        iban: "DE00500105175407324931",
        accountName: "B",
        institutionName: "Other",
      },
    ]);
    expect(merged.multiAccount).toBe(true);
    expect(merged.statement?.opening ?? null).toBeNull();
    expect(merged.statement?.closing ?? null).toBeNull();
  });
});

describe("parseCamtZip same-IBAN chunks", () => {
  it("treats VR-style 150-entry splits as one account", () => {
    const iban = "DE74123456780000000042";
    const rpt = (
      open: string,
      close: string,
      date: string,
      amt: string,
    ) => `<?xml version="1.0"?>
<Document xmlns="urn:iso:std:iso:20022:tech:xsd:camt.052.001.08">
<BkToCstmrAcctRpt><Rpt>
<Acct><Id><IBAN>${iban}</IBAN></Id><Ownr><Nm>Max Beispiel</Nm></Ownr></Acct>
<Bal><Tp><CdOrPrtry><Cd>OPBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">${open}</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Bal><Tp><CdOrPrtry><Cd>CLBD</Cd></CdOrPrtry></Tp><Amt Ccy="EUR">${close}</Amt><CdtDbtInd>CRDT</CdtDbtInd></Bal>
<Ntry><Amt Ccy="EUR">${amt}</Amt><CdtDbtInd>DBIT</CdtDbtInd>
<BookgDt><Dt>${date}</Dt></BookgDt>
<NtryDtls><TxDtls><RmtInf><Ustrd>POS</Ustrd></RmtInf></TxDtls></NtryDtls></Ntry>
</Rpt></BkToCstmrAcctRpt></Document>`;
    const zip = zipSync({
      "000001.xml": strToU8(rpt("100.00", "90.00", "2026-01-02", "10.00")),
      "000002.xml": strToU8(rpt("90.00", "50.00", "2026-03-09", "40.00")),
      "000003.xml": strToU8(rpt("50.00", "80.00", "2026-06-30", "30.00")),
    });
    const res = parseCamtZip(zip);
    expect(res.multiStatement).toBe(false);
    expect(res.statement?.iban).toBe(iban);
    expect(res.statement?.opening).toBe(100);
    expect(res.statement?.closing).toBe(80);
    expect(res.statement?.periodEnd).toBe("2026-06-30");
    expect(res.transactions).toHaveLength(3);
  });
});

describe("uniqueBankStatementIdentity", () => {
  it("returns the shared IBAN and name", () => {
    expect(
      uniqueBankStatementIdentity([
        { iban: "DE89 3704 0044 0532 0100 44", accountName: "Giro" },
        { iban: "DE89370400440532010044", accountName: "Giro" },
      ]),
    ).toEqual({
      iban: "DE89370400440532010044",
      accountName: "Giro",
    });
  });

  it("returns nulls when IBANs differ", () => {
    expect(
      uniqueBankStatementIdentity([
        { iban: "DE89370400440532010044", accountName: "Giro" },
        { iban: "DE00500105175407324931", accountName: "Spar" },
      ]),
    ).toEqual({ iban: null, accountName: null });
  });
});

function roundDelta(n: number): number {
  return Math.round(n * 100) / 100;
}
