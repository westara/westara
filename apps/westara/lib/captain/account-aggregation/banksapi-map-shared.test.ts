import { describe, expect, it } from "vitest";

import {
  banksapiOAuthBasicUser,
  isBanksapiBrowserCallback,
  parseBanksapiEnv,
} from "@/lib/captain/account-aggregation/banksapi-env-shared";
import {
  asBanksapiNumber,
  BANKSAPI_DEMO_PROVIDER_ID,
  banksapiAccessFromMap,
  banksapiAccessNeedsSca,
  banksapiIssuesIndicateSca,
  banksapiPathFromHref,
  banksapiRelationHref,
  firstBanksapiAccessId,
  formatBanksapiAccountRef,
  isBanksapiAuthFailure,
  isBanksapiBaReentryFailure,
  isBanksapiStartConsentPath,
  mapBanksapiAccessStatus,
  mapBanksapiBaReentry,
  mapBanksapiConnectionStatus,
  mapBanksapiHolding,
  mapBanksapiProduct,
  mapBanksapiProductKind,
  mapBanksapiProvider,
  mapBanksapiProviderList,
  mapBanksapiSecuritiesTransaction,
  mapBanksapiSecuritiesTransactionList,
  mapBanksapiSecuritiesTxnType,
  mapBanksapiTokenExpiresInMs,
  mapBanksapiTransaction,
  mapBanksapiTransactionList,
  normalizeBanksapiProductCode,
  parseBanksapiAccountRef,
  parseBanksapiWebformLocation,
  withBanksapiCallbackUrl,
  withBanksapiDemoProvider,
  withBanksapiFullHistory,
} from "@/lib/captain/account-aggregation/banksapi-map-shared";
import { ACCOUNT_MERGE_UNSTABLE_ID_MARK } from "@/lib/captain/accounts/account-merge-shared";

describe("parseBanksapiEnv", () => {
  it("requires client id, secret, and tenant", () => {
    expect(
      parseBanksapiEnv({
        clientId: "id",
        clientSecret: "secret",
        tenant: "westara",
      })?.baseUrl,
    ).toBe("https://banksapi.io");
    expect(
      parseBanksapiEnv({
        clientId: "id",
        apiKey: "legacy-secret",
        tenant: "westara",
      })?.clientSecret,
    ).toBe("legacy-secret");
    expect(parseBanksapiEnv({ clientId: "id", clientSecret: "s" })).toBeNull();
  });

  it("scopes the OAuth Basic user as tenant/clientId", () => {
    expect(banksapiOAuthBasicUser("westaratestClient", "westaratest")).toBe(
      "westaratest/westaratestClient",
    );
    expect(
      banksapiOAuthBasicUser("westaratest/westaratestClient", "westaratest"),
    ).toBe("westaratest/westaratestClient");
  });
});

describe("BANKSapi product kind", () => {
  it("maps official categories onto AIS clusters", () => {
    expect(mapBanksapiProductKind("GIROKONTO")).toBe("cash");
    expect(mapBanksapiProductKind("TAGESGELDKONTO")).toBe("savings");
    expect(mapBanksapiProductKind("FESTGELDKONTO")).toBe("savings");
    expect(mapBanksapiProductKind("SPARKONTO")).toBe("savings");
    expect(mapBanksapiProductKind("KREDITKARTE")).toBe("card");
    expect(mapBanksapiProductKind("KREDITKARTENKONTO")).toBe("card");
    expect(mapBanksapiProductKind("SONSTIGEKARTE")).toBe("unknown");
    expect(mapBanksapiProductKind("BAUSPARVERTRAG")).toBe("bausparen");
    expect(mapBanksapiProductKind("KREDITKONTO")).toBe("loan");
    expect(mapBanksapiProductKind("DEPOT")).toBe("depot");
    expect(mapBanksapiProductKind("SONSTIGESKONTO")).toBe("unknown");
    expect(mapBanksapiProductKind("SONSTIGESPRODUKT")).toBe("unknown");
    expect(mapBanksapiProductKind("")).toBe("unknown");
    expect(mapBanksapiProductKind("NOPE")).toBe("unknown");
    expect(mapBanksapiProductKind(null)).toBe("unknown");
    expect(normalizeBanksapiProductCode("girokontO")).toBe("GIROKONTO");
    expect(normalizeBanksapiProductCode("not a code")).toBeNull();
  });
});

describe("BANKSapi product / booking map", () => {
  it("keeps access and product in the account ref", () => {
    const ref = formatBanksapiAccountRef("acc-1", "DE001");
    expect(parseBanksapiAccountRef(ref)).toEqual({
      accessId: "acc-1",
      productId: "DE001",
    });
    const product = mapBanksapiProduct(
      {
        id: "DE001",
        kategorie: "GIROKONTO",
        bezeichnung: "Giro",
        iban: "DE89370400440532013000",
        inhaber: "Ada Lovelace",
        waehrung: "EUR",
        saldo: 12.5,
      },
      "acc-1",
    );
    expect(product?.externalId).toBe(ref);
    expect(product?.accountHolderName).toBe("Ada Lovelace");
    expect(product?.ibanMasked).toMatch(/DE89/);
    expect(product?.productCode).toBe("GIROKONTO");
    expect(product?.officialKind).toBe("cash");
    expect(product?.kind).toBe("cash");
    const share = mapBanksapiProduct(
      {
        id: "DE002",
        kategorie: "SONSTIGESKONTO",
        bezeichnung: "Geschäftsanteil",
      },
      "acc-1",
    );
    expect(share?.productCode).toBe("SONSTIGESKONTO");
    expect(share?.officialKind).toBe("unknown");
    expect(share?.kind).toBe("membership");
  });

  it("maps counterpart and remittance onto booking identity", () => {
    const tx = mapBanksapiTransaction({
      id: "tx-1",
      betrag: -70,
      verwendungszweck: "REWE SAGT DANKE",
      buchungsdatum: "2016-11-17T00:00:00.000Z",
      gegenkontoInhaber: "REWE Markt GmbH",
    });
    expect(tx).toMatchObject({
      externalId: "tx-1",
      bookedOn: "2016-11-17",
      amount: "-70",
      counterpartName: "REWE Markt GmbH",
      purpose: "REWE SAGT DANKE",
    });
  });

  it("unwraps nested kontoumsaetze and space-separated booking dates", () => {
    const rows = mapBanksapiTransactionList({
      kontoumsaetze: [
        {
          id: "1975f080-0001-b4f7-727b-aec310895541",
          betrag: -100,
          verwendungszweck: "GA NR00006110",
          buchungsdatum: "2026-01-18 00:00:00",
          gegenkontoInhaber: "",
        },
      ],
    });
    expect(rows).toEqual([
      expect.objectContaining({
        externalId: "1975f080-0001-b4f7-727b-aec310895541",
        bookedOn: "2026-01-18",
        amount: "-100",
        purpose: "GA NR00006110",
      }),
    ]);
  });

  it("keeps Buchungstext so an ATM label is not only the purpose", () => {
    const tx = mapBanksapiTransaction({
      id: "tx-ga",
      betrag: -100,
      verwendungszweck: "Karte 4921",
      buchungstext: "GA",
      buchungsdatum: "2026-09-11",
      gegenkontoInhaber: "Sparkasse Hannover",
    });
    expect(tx?.bookingType).toBe("GA");
    expect(tx?.purpose).toBe("Karte 4921");
    expect(tx?.counterpartName).toBe("Sparkasse Hannover");
    expect(tx?.description).toContain("Sparkasse Hannover");
    expect(tx?.description).toContain("Karte 4921");
  });

  it("keeps a real currency and does not invent EUR", () => {
    expect(
      mapBanksapiTransaction({
        id: "tx-chf",
        betrag: -10,
        buchungsdatum: "2026-08-10",
        waehrung: "chf",
      })?.currency,
    ).toBe("CHF");
    expect(
      mapBanksapiTransaction({
        id: "tx-none",
        betrag: -10,
        buchungsdatum: "2026-08-10",
      })?.currency,
    ).toBe("");
  });

  it("keeps one historical fallback id and splits the rest by purpose", () => {
    expect(
      mapBanksapiTransaction({
        betrag: -3.5,
        buchungsdatum: "2026-08-10",
        verwendungszweck: "Bäcker A",
        gegenkontoInhaber: "Bäcker",
      })?.externalId,
    ).toBe("2026-08-10:-3.5");

    const baker = (
      purpose: string,
    ): {
      betrag: number;
      buchungsdatum: string;
      verwendungszweck: string;
      gegenkontoInhaber: string;
    } => ({
      betrag: -3.5,
      buchungsdatum: "2026-08-10",
      verwendungszweck: purpose,
      gegenkontoInhaber: "Bäcker",
    });
    const forward = mapBanksapiTransactionList({
      kontoumsaetze: [baker("Bäcker A"), baker("Bäcker B")],
    });
    const backward = mapBanksapiTransactionList({
      kontoumsaetze: [baker("Bäcker B"), baker("Bäcker A")],
    });
    const idFor = (
      rows: readonly {
        purpose?: string | null;
        externalId: string;
      }[],
    ) => Object.fromEntries(rows.map((row) => [row.purpose, row.externalId]));
    expect(idFor(forward)).toEqual(idFor(backward));
    const ids = Object.values(idFor(forward));
    expect(ids.filter((id) => id === "2026-08-10:-3.5")).toHaveLength(1);
    expect(ids.find((id) => id !== "2026-08-10:-3.5")).toMatch(
      /^2026-08-10:-3\.5:[0-9a-f]{8}$/,
    );
    expect(forward.every((row) => row.identityAmbiguous !== true)).toBe(true);
    expect(forward[0]?.externalId).not.toBe(forward[1]?.externalId);

    const same = mapBanksapiTransactionList({
      kontoumsaetze: [
        {
          betrag: -3.5,
          buchungsdatum: "2026-08-10",
          verwendungszweck: "Bäcker",
        },
        {
          betrag: -3.5,
          buchungsdatum: "2026-08-10",
          verwendungszweck: "Bäcker",
        },
      ],
    });
    expect(same).toHaveLength(2);
    expect(same[0]?.externalId).toBe("2026-08-10:-3.5");
    expect(same[1]?.externalId).toBe(same[0]?.externalId);
    expect(same.every((row) => row.identityAmbiguous !== true)).toBe(true);
    expect(same[0]?.purpose).toBe("Bäcker");
    expect(same[0]?.counterpartName).toBeNull();

    const longId = "x".repeat(120);
    const long = mapBanksapiTransactionList({
      kontoumsaetze: [
        {
          id: longId,
          betrag: -1,
          buchungsdatum: "2026-08-10",
          verwendungszweck: "Zweck A",
        },
        {
          id: longId,
          betrag: -1,
          buchungsdatum: "2026-08-10",
          verwendungszweck: "Zweck B",
        },
      ],
    });
    expect(long[0]?.externalId.length).toBeLessThanOrEqual(100);
    expect(long[1]?.externalId.length).toBeLessThanOrEqual(100);
    expect(long[0]?.externalId).not.toBe(long[1]?.externalId);
    expect(long[0]?.externalId).toContain(ACCOUNT_MERGE_UNSTABLE_ID_MARK);
    expect(long[0]?.purpose).toBe("Zweck A");
    expect(long[1]?.purpose).toBe("Zweck B");
  });

  it("maps depot positions", () => {
    const holding = mapBanksapiHolding({
      name: "Fund",
      menge: 10,
      isin: "LU0498181733",
      wkn: "A1C5UV",
      kurs: 15.4,
      gesamtwert: 154,
      waehrung: "EUR",
      kursDatum: "2021-10-15T15:50:20.000Z",
    });
    expect(holding).toMatchObject({
      isin: "LU0498181733",
      quantity: "10",
      currency: "EUR",
      asOf: "2021-10-15",
    });
  });

  it("parses German holding quantities", () => {
    expect(
      mapBanksapiHolding({
        name: "CLEANSPARK",
        menge: "1.000,0000",
        isin: "US18452B2097",
        wkn: "A2PWWQ",
        kurs: "11,20",
        gesamtwert: "11.200,00",
        waehrung: "EUR",
        kursDatum: "2026-08-25",
      }),
    ).toMatchObject({
      quantity: "1000",
      price: "11.2",
      marketValue: "11200",
    });
  });

  it("maps a depot Kauf onto a securities buy", () => {
    expect(asBanksapiNumber("1.000,00")).toBe(1000);
    expect(mapBanksapiSecuritiesTxnType("KAUF")).toBe("buy");
    expect(mapBanksapiSecuritiesTxnType("VERKAUF")).toBe("sell");
    const tx = mapBanksapiSecuritiesTransaction({
      id: "wp-1",
      art: "KAUF",
      menge: "1.000,0000",
      kurs: "12,34567",
      buchungsdatum: "2026-08-21T00:00:00.000Z",
      isin: "US18452B2097",
      wkn: "A2PWWQ",
      name: "CLEANSPARK INC.",
      waehrung: "EUR",
    });
    expect(tx).toMatchObject({
      externalId: "wp-1",
      transactionType: "buy",
      quantity: "1000",
      isin: "US18452B2097",
      wkn: "A2PWWQ",
    });
    expect(Number(tx?.amount)).toBeCloseTo(12345.67, 2);
  });

  it("maps nested depotumsaetze and counts unmapped types", () => {
    expect(
      mapBanksapiSecuritiesTransactionList({
        depotumsaetze: [
          {
            id: "wp-1",
            art: "KAUF",
            menge: 10,
            betrag: -154,
            buchungsdatum: "2026-08-21",
            isin: "LU0498181733",
          },
          {
            id: "wp-2",
            art: "SPLIT",
            menge: 20,
            betrag: 0,
            buchungsdatum: "2026-08-22",
            isin: "LU0498181733",
          },
        ],
      }),
    ).toEqual({
      rows: [
        expect.objectContaining({
          externalId: "wp-1",
          transactionType: "buy",
        }),
      ],
      unmapped: 1,
      unmappedTypes: ["SPLIT"],
    });
  });

  it("accepts a numeric depot booking id", () => {
    expect(
      mapBanksapiSecuritiesTransaction({
        id: 441,
        art: "KAUF",
        menge: 10,
        betrag: -154,
        buchungsdatum: "2026-08-21",
        isin: "LU0498181733",
      }),
    ).toMatchObject({
      externalId: "441",
      transactionType: "buy",
    });
  });

  it("does not inherit nested position quantity onto a dividend", () => {
    expect(
      mapBanksapiSecuritiesTransaction({
        id: "div-1",
        art: "DIVIDEND",
        betrag: 50,
        buchungsdatum: "2026-08-25",
        isin: "US18452B2097",
        wertpapier: { menge: 1000, isin: "US18452B2097" },
      }),
    ).toMatchObject({
      transactionType: "dividend",
      quantity: "0",
      amount: "50",
    });
  });
});

describe("BANKSapi providers and webform", () => {
  it("reads coredata plus logo relation", () => {
    const inst = mapBanksapiProvider({
      id: "00000000-0000-0000-0000-000000000000",
      name: "Demo Provider",
      blz: "12345678",
      bic: "DEMO1234",
      group: "demo",
      capabilities: ["KONTEN", "DEPOTS"],
      relations: [
        { rel: "logo", href: "https://banksapi.io/providers/v2/demo.svg" },
      ],
    });
    expect(inst?.logo).toContain("demo.svg");
    expect(inst?.supportedScopes).toEqual(["cash", "depot"]);
  });

  it("accepts an http localhost return as a REG/Protect callback", () => {
    expect(
      isBanksapiBrowserCallback(
        "http://localhost:3003/api/bank-ais/callback?ref=captain.1.accounts",
      ),
    ).toBe(true);
    expect(
      isBanksapiBrowserCallback("https://app.westara.io/api/bank-ais/callback"),
    ).toBe(true);
    expect(isBanksapiBrowserCallback("")).toBe(false);
    expect(isBanksapiBrowserCallback("/api/bank-ais/callback")).toBe(false);
  });

  it("parses REG/Protect Location and appends callbackUrl", () => {
    const parsed = parseBanksapiWebformLocation(
      "/customer/v2/webform?session=abc&useCase=CREATE_ACCOUNT",
      "https://banksapi.io",
    );
    expect(parsed?.sessionId).toBe("abc");
    const withCb = withBanksapiCallbackUrl(
      parsed?.authorizeUrl ?? "",
      "https://app.westara.io/api/bank-ais/callback",
    );
    expect(withCb).toContain("callbackUrl=");
  });

  it("treats VOLLSTAENDIG as active", () => {
    expect(mapBanksapiAccessStatus({ status: "VOLLSTAENDIG" })).toBe("active");
    expect(mapBanksapiAccessStatus({ status: "OFFEN" })).toBe("pending");
    const map = {
      "acc-1": { status: "VOLLSTAENDIG", bankprodukte: [] },
    };
    expect(banksapiAccessFromMap(map, "acc-1")).toEqual(map["acc-1"]);
    expect(firstBanksapiAccessId(map)).toBe("acc-1");
  });

  it("maps start_sca / get_issues HATEOAS onto needs_reauth", () => {
    const access = {
      id: "acc-1",
      status: "VOLLSTAENDIG",
      relations: [
        {
          rel: "start_sca",
          href: "https://banksapi.io/customer/v2/bankzugaenge/acc-1/consent/sca-1",
        },
        {
          rel: "get_issues",
          href: "https://banksapi.io/customer/v2/bankzugaenge/acc-1/issues",
        },
      ],
    };
    expect(banksapiAccessNeedsSca(access)).toBe(true);
    expect(mapBanksapiConnectionStatus(access)).toBe("needs_reauth");
    expect(banksapiRelationHref(access, "get_issues")).toContain("/issues");
    expect(
      banksapiPathFromHref(
        banksapiRelationHref(access, "start_sca"),
        "https://banksapi.io",
      ),
    ).toBe("/customer/v2/bankzugaenge/acc-1/consent/sca-1");
    expect(
      banksapiIssuesIndicateSca({
        issues: [{ code: "SCA_REQUIRED", message: "TAN needed" }],
      }),
    ).toBe(true);
    expect(banksapiIssuesIndicateSca([{ typ: "INFO", text: "ok" }])).toBe(
      false,
    );
  });

  it("unwraps nested provider catalogs and keeps Demo Provider", () => {
    const nested = mapBanksapiProviderList({
      providers: [
        {
          id: BANKSAPI_DEMO_PROVIDER_ID,
          name: "Demo Provider",
          blz: "12345678",
          bic: "DEMO1234",
        },
      ],
    });
    expect(nested[0]?.id).toBe(BANKSAPI_DEMO_PROVIDER_ID);
    expect(withBanksapiDemoProvider([], "demo").map((row) => row.id)).toEqual([
      BANKSAPI_DEMO_PROVIDER_ID,
    ]);
    expect(withBanksapiDemoProvider([], "sparkasse")).toEqual([]);
    expect(isBanksapiAuthFailure("BANKSAPI_HTTP_401")).toBe(true);
    expect(isBanksapiAuthFailure("BANKSAPI_HTTP_402")).toBe(false);
  });

  it("maps REG/Protect baReentry and OAuth expires_in", () => {
    expect(mapBanksapiBaReentry("ACCOUNT_CREATED")).toBe("complete");
    expect(mapBanksapiBaReentry("WAITING_FOR_PROVIDER")).toBe("pending");
    expect(isBanksapiBaReentryFailure("USER_CANCELLED")).toBe(true);
    expect(isBanksapiBaReentryFailure("INVALID_CREDENTIALS")).toBe(true);
    expect(mapBanksapiBaReentry("NEW_FUTURE_CODE")).toBe("ignore");
    expect(mapBanksapiTokenExpiresInMs({ expires_in: 7200 })).toBe(7200 * 1000);
    expect(mapBanksapiTokenExpiresInMs({})).toBe(7200 * 1000);
    expect(BANKSAPI_DEMO_PROVIDER_ID).toBe(
      "00000000-0000-0000-0000-000000000000",
    );
  });
});

describe("withBanksapiFullHistory", () => {
  it("adds maxTransactions=all with the right separator, once", () => {
    expect(withBanksapiFullHistory("/customer/v2/bankzugaenge")).toBe(
      "/customer/v2/bankzugaenge?maxTransactions=all",
    );
    expect(
      withBanksapiFullHistory("/customer/v2/bankzugaenge?refresh=true"),
    ).toBe("/customer/v2/bankzugaenge?refresh=true&maxTransactions=all");
    const once = withBanksapiFullHistory("/customer/v2/bankzugaenge");
    expect(withBanksapiFullHistory(once)).toBe(once);
  });

  it("recognises only the Start SCA path", () => {
    expect(
      isBanksapiStartConsentPath("/customer/v2/bankzugaenge/acc-1/consent"),
    ).toBe(true);
    expect(
      isBanksapiStartConsentPath(
        "/customer/v2/bankzugaenge/acc-1/consent?callbackUrl=x",
      ),
    ).toBe(true);
    expect(
      isBanksapiStartConsentPath("/customer/v2/bankzugaenge/acc-1/consent/c-1"),
    ).toBe(false);
    expect(isBanksapiStartConsentPath("/customer/v2/webform?session=s")).toBe(
      false,
    );
  });
});
