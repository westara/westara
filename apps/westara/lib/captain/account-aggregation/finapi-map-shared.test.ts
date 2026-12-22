import { describe, expect, it } from "vitest";

import {
  FINAPI_CASH_TRANSACTION_VIEW,
  FINAPI_TRANSACTION_VIEWS,
  filterFinapiTransactionListPayload,
  finapiTransactionsSearchParams,
} from "@/lib/captain/account-aggregation/finapi-map-json-shared";
import {
  aggregationRefreshFromBackgroundUpdate,
  asFinapiNumber,
  FINAPI_WEBFORM_ACCOUNT_TYPES,
  FINAPI_WEBFORM_DEEP_INTERFACES,
  FINAPI_WEBFORM_MEMBERSHIP_INTERFACES,
  FINAPI_WEBFORM_TYPES_BY_SCOPE,
  finapiAccountDownloadStatus,
  finapiAccountKind,
  finapiBackgroundUpdateOutcome,
  finapiBackgroundUpdatePlan,
  finapiBankingInterfaceNames,
  finapiBankingInterfaceNamesFromConnection,
  finapiListPagesToFetch,
  finapiPsuHeaders,
  finapiSandboxRealBankInterfaces,
  finapiShouldInsertAccount,
  finapiSilentRefreshShouldCache,
  finapiSupportedScopesFromInterfaces,
  finapiTaskIsOpen,
  finapiUpdateSessionAccountTypes,
  finapiWebformTypesForScope,
  finapiWebformTypesForScopes,
  isFinapiBadSecuritiesQuery,
  isFinapiDepotTradeMiss,
  isFinapiDuplicateBankConnection,
  isFinapiOptionalEndpointMiss,
  isFinapiWebFormLookupMiss,
  mapFinapiAccount,
  mapFinapiBalance,
  mapFinapiBank,
  mapFinapiBankGroup,
  mapFinapiBankGroupList,
  mapFinapiBankList,
  mapFinapiSecuritiesTransaction,
  mapFinapiSecuritiesTransactionList,
  mapFinapiSecuritiesTxnType,
  mapFinapiSecuritiesTxnTypeFromPurpose,
  mapFinapiSecurity,
  mapFinapiSecurityList,
  mapFinapiTransaction,
  mergeFinapiInstitutionLists,
  parseFinapiDepotPurpose,
  readFinapiPaging,
  readFinapiTaskPayload,
  readFinapiWebFormPayload,
} from "@/lib/captain/account-aggregation/finapi-map-shared";
import {
  finapiSilentRefreshHeaders,
  finapiStoredTaskResume,
} from "@/lib/captain/account-aggregation/finapi-map-webform-shared";
import {
  bankAisDepotTransactionToLogbookDraft,
  generateBankAisDepotImportHash,
} from "@/lib/captain/bank-ais/bank-ais-depot-shared";

describe("finapiAccountKind", () => {
  it("maps every official web-form account type", () => {
    expect(finapiAccountKind("CHECKING")).toBe("cash");
    expect(finapiAccountKind("SAVINGS")).toBe("savings");
    expect(finapiAccountKind("BAUSPAREN")).toBe("bausparen");
    expect(finapiAccountKind("CREDIT_CARD")).toBe("card");
    expect(finapiAccountKind("SECURITY")).toBe("depot");
    expect(finapiAccountKind("LOAN")).toBe("loan");
    expect(finapiAccountKind("MEMBERSHIP")).toBe("membership");
    expect(FINAPI_WEBFORM_ACCOUNT_TYPES).toEqual([
      "CHECKING",
      "SAVINGS",
      "CREDIT_CARD",
      "SECURITY",
      "LOAN",
      "MEMBERSHIP",
      "BAUSPAREN",
    ]);
    expect(FINAPI_WEBFORM_TYPES_BY_SCOPE.cash).toEqual(["CHECKING", "SAVINGS"]);
    expect(FINAPI_WEBFORM_TYPES_BY_SCOPE.depot).toEqual(["SECURITY"]);
    expect(FINAPI_WEBFORM_TYPES_BY_SCOPE.card).toEqual(["CREDIT_CARD"]);
    expect(FINAPI_WEBFORM_TYPES_BY_SCOPE.bausparen).toEqual(["BAUSPAREN"]);
    expect(FINAPI_WEBFORM_TYPES_BY_SCOPE.loan).toEqual(["LOAN"]);
    expect(FINAPI_WEBFORM_TYPES_BY_SCOPE.membership).toEqual(["MEMBERSHIP"]);
    expect(finapiWebformTypesForScope("cash")).toEqual(["CHECKING", "SAVINGS"]);
    expect(finapiWebformTypesForScope("depot")).toEqual(["SECURITY"]);
    expect(finapiWebformTypesForScope("card")).toEqual(["CREDIT_CARD"]);
    expect(finapiWebformTypesForScope("bausparen")).toEqual(["BAUSPAREN"]);
    expect(finapiWebformTypesForScope(null)).toEqual(["CHECKING", "SAVINGS"]);
    expect(finapiWebformTypesForScopes(["cash", "depot"])).toEqual([
      "CHECKING",
      "SAVINGS",
      "SECURITY",
    ]);
    expect(finapiWebformTypesForScopes(["depot", "card", "depot"])).toEqual([
      "SECURITY",
      "CREDIT_CARD",
    ]);
    expect(finapiWebformTypesForScopes([])).toEqual(["CHECKING", "SAVINGS"]);
    expect(finapiUpdateSessionAccountTypes({ connectScope: "depot" })).toEqual([
      "SECURITY",
    ]);
    expect(
      finapiUpdateSessionAccountTypes({
        connectScopes: ["cash", "depot", "card"],
      }),
    ).toEqual(["CHECKING", "SAVINGS", "SECURITY", "CREDIT_CARD"]);
    expect(finapiUpdateSessionAccountTypes({})).toBeNull();
  });
});

describe("isFinapiDuplicateBankConnection", () => {
  it("detects vendor duplicate-login payloads", () => {
    expect(
      isFinapiDuplicateBankConnection(
        {
          errors: [
            {
              code: "ENTITY_EXISTS",
              message: "Such a BankConnection already exists.",
            },
          ],
        },
        422,
      ),
    ).toBe(true);
    expect(
      isFinapiDuplicateBankConnection(
        { message: "Such a bank connection already exists" },
        409,
      ),
    ).toBe(true);
    expect(
      isFinapiDuplicateBankConnection(
        {
          errors: [
            { code: "OTHER", message: "x" },
            {
              code: "BANK_CONNECTION_EXISTS",
              message: "duplicate",
            },
          ],
        },
        409,
      ),
    ).toBe(true);
    expect(
      isFinapiDuplicateBankConnection({ code: "ILLEGAL_ENTITY_STATE" }, 422),
    ).toBe(false);
    expect(isFinapiDuplicateBankConnection({ errors: [] }, 500)).toBe(false);
  });

  it("does not treat generic ENTITY_EXISTS or updates as a duplicate login", () => {
    expect(
      isFinapiDuplicateBankConnection({ code: "ENTITY_EXISTS" }, 422),
    ).toBe(false);
    expect(
      isFinapiDuplicateBankConnection({ message: "User already exists" }, 409),
    ).toBe(false);
    expect(
      isFinapiDuplicateBankConnection(
        {
          errors: [
            {
              code: "ENTITY_EXISTS",
              message: "Such a BankConnection already exists.",
            },
          ],
        },
        422,
        "/api/tasks/backgroundUpdate",
      ),
    ).toBe(false);
  });
});

describe("mapFinapiBank", () => {
  it("prefers the catalog icon as the institution mark", () => {
    expect(
      mapFinapiBank(
        {
          id: 10081,
          name: "VR Bank",
          icon: "https://cdn.finapi.io/banks/vr.png",
          location: "DE",
        },
        "DE",
      )?.logo,
    ).toBe("https://cdn.finapi.io/banks/vr.png");
  });

  it("does not stamp DE when the catalog has no location", () => {
    expect(mapFinapiBank({ id: 9, name: "Revolut" }, null)?.countries).toEqual(
      [],
    );
  });
});

describe("mapFinapiBankGroup", () => {
  it("uses the group id prefix and icon url", () => {
    expect(
      mapFinapiBankGroup({
        id: 2,
        name: "Sparkasse (DE)",
        icon: { url: "https://cdn.finapi.io/sparkasse.png" },
      }),
    ).toEqual({
      id: "group:2",
      name: "Sparkasse (DE)",
      bic: null,
      blz: null,
      city: null,
      logo: "https://cdn.finapi.io/sparkasse.png",
      countries: ["DE"],
      transactionTotalDays: null,
      groupId: "2",
    });
  });
});

describe("mapFinapiBankGroupList", () => {
  it("reads bankGroups", () => {
    expect(
      mapFinapiBankGroupList({
        bankGroups: [{ id: 12, name: "DKB (DE)" }, { id: null }],
      }).map((row) => row.id),
    ).toEqual(["group:12"]);
  });
});

describe("mapFinapiBankList", () => {
  it("keeps id, name, bic and country", () => {
    const rows = mapFinapiBankList(
      {
        banks: [
          {
            id: 280002,
            name: "Demo Bank",
            bic: "DEUTDEFF",
            blz: "DEMO0002",
            location: "DE",
          },
          { id: null, name: "skip" },
        ],
      },
      "DE",
    );
    expect(rows).toEqual([
      {
        id: "280002",
        name: "Demo Bank",
        bic: "DEUTDEFF",
        blz: "DEMO0002",
        city: null,
        logo: null,
        countries: ["DE"],
        transactionTotalDays: null,
        groupId: null,
        supportedScopes: null,
      },
    ]);
  });
});

describe("readFinapiPaging", () => {
  it("reads pageCount from the Access envelope", () => {
    expect(
      readFinapiPaging({ paging: { page: 2, pageCount: 8, totalCount: 3933 } }),
    ).toEqual({ page: 2, pageCount: 8 });
  });

  it("caps list pages at 20", () => {
    expect(finapiListPagesToFetch(1)).toEqual([1]);
    expect(finapiListPagesToFetch(3)).toEqual([1, 2, 3]);
    expect(finapiListPagesToFetch(99)).toHaveLength(20);
    expect(finapiListPagesToFetch(0)).toEqual([1]);
  });
});

describe("mergeFinapiInstitutionLists", () => {
  it("pins official sandbox test banks ahead of popular banks", () => {
    const popular = mapFinapiBankList(
      { banks: [{ id: 1, name: "Volksbank", location: "DE" }] },
      "DE",
    );
    const test = mapFinapiBankList(
      {
        banks: [
          { id: 10081, name: "GAD Test", blz: "49999924", location: "DE" },
          {
            id: 280001,
            name: "finAPI Test Bank",
            blz: "DEMO0001",
            location: "DE",
          },
        ],
      },
      "DE",
    );
    expect(mergeFinapiInstitutionLists(test, popular).map((b) => b.id)).toEqual(
      ["280001", "10081", "1"],
    );
  });
});

describe("mapFinapiAccount", () => {
  it("masks IBAN and keeps the full value on details", () => {
    const mapped = mapFinapiAccount({
      id: 99,
      accountName: "Giro",
      accountType: "CHECKING",
      iban: "DE89370400440532013000",
      accountCurrency: "EUR",
      balance: 12.5,
      balanceDate: "2026-08-01",
    });
    expect(mapped?.externalId).toBe("99");
    expect(mapped?.displayName).toBe("Giro");
    expect(mapped?.ibanFull).toBe("DE89370400440532013000");
    expect(mapped?.ibanMasked).toBe("DE89••••3000");
    expect(mapped?.kind).toBe("cash");
    expect(mapped?.accountHolderName).toBeNull();
  });

  it("reads accountHolderName from the account record", () => {
    const mapped = mapFinapiAccount({
      id: 99,
      accountName: "Giro",
      accountHolderName: "Max Beispiel",
      iban: "DE89370400440532013000",
    });
    expect(mapped?.accountHolderName).toBe("Max Beispiel");
  });

  it("reads balance from a GET /accounts/{id} envelope", () => {
    const balance = mapFinapiBalance({
      account: {
        id: 99,
        accountName: "Giro",
        accountType: "CHECKING",
        iban: "DE89370400440532013000",
        accountCurrency: "EUR",
        balance: 12.5,
        balanceDate: "2026-08-01",
      },
    });
    expect(balance).toEqual({
      externalId: "99",
      amount: "12.5",
      currency: "EUR",
      asOf: "2026-08-01",
    });
  });

  it("unwraps a GET /accounts/{id} envelope", () => {
    const mapped = mapFinapiAccount({
      account: {
        id: 99,
        accountName: "Tagesgeld",
        accountType: "SAVINGS",
        iban: "DE89370400440532013000",
      },
    });
    expect(mapped?.displayName).toBe("Tagesgeld");
    expect(mapped?.kind).toBe("savings");
  });

  it("treats CHECKING + DirektDepot as a securities account", () => {
    const mapped = mapFinapiAccount({
      id: 102,
      accountName: "DirektDepot",
      accountType: "CHECKING",
    });
    expect(mapped?.kind).toBe("depot");
    expect(mapped?.officialKind).toBe("cash");
    expect(mapped?.displayName).toBe("DirektDepot");
  });

  it("treats CHECKING + Kreditkartenkonto as a card", () => {
    const mapped = mapFinapiAccount({
      id: 101,
      accountName: "Kreditkartenkonto",
      accountType: "CHECKING",
      iban: "DE89370400440532010042",
    });
    expect(mapped?.kind).toBe("card");
    expect(mapped?.officialKind).toBe("cash");
    expect(mapped?.displayName).toBe("Kreditkartenkonto");
  });

  it("does not fall back to account number as the product name", () => {
    const mapped = mapFinapiAccount({
      id: 100,
      accountNumber: "32013000",
      accountType: "CHECKING",
      iban: "DE89370400440532013000",
    });
    expect(mapped?.displayName).toBeNull();
  });
});

describe("mapFinapiTransaction", () => {
  it("uses bank booking date and purpose", () => {
    const tx = mapFinapiTransaction({
      id: 7,
      amount: -9.5,
      currency: "EUR",
      bankBookingDate: "2026-03-05",
      purpose: "REWE SAGT DANKE",
      counterpartName: "REWE Markt GmbH",
    });
    expect(tx).toEqual({
      externalId: "7",
      bookedOn: "2026-03-05",
      amount: "-9.5",
      currency: "EUR",
      description: "REWE Markt GmbH",
      counterpartName: "REWE Markt GmbH",
      purpose: "REWE SAGT DANKE",
      bookingType: null,
    });
  });

  it("maps a vendor cash type onto a German booking label", () => {
    const tx = mapFinapiTransaction({
      id: 8,
      amount: -12.34,
      currency: "EUR",
      bankBookingDate: "2026-02-17",
      purpose: "REWE SAGT DANKE. 40000001/Musterweg",
      type: "DirectDebit",
    });
    expect(tx?.bookingType).toBe("Lastschrift");
    expect(tx?.counterpartName).toBeNull();
    expect(tx?.purpose).toMatch(/REWE SAGT DANKE/);
  });

  it("drops a finAPI adjusting entry", () => {
    expect(
      mapFinapiTransaction({
        id: 11,
        amount: -400,
        currency: "EUR",
        bankBookingDate: "2026-03-01",
        purpose: "Zwischensaldo",
        isAdjustingEntry: true,
      }),
    ).toBeNull();
    expect(
      mapFinapiTransaction({
        id: 12,
        amount: -9.5,
        currency: "EUR",
        bankBookingDate: "2026-03-05",
        purpose: "REWE",
        counterpartName: "REWE",
        isAdjustingEntry: false,
      })?.externalId,
    ).toBe("12");
  });

  it("uses additionalInformation as purpose when purpose is empty", () => {
    const tx = mapFinapiTransaction({
      id: 9,
      amount: -8,
      currency: "EUR",
      bankBookingDate: "2026-02-18",
      additionalInformation: "DEEPEND//FRANKFURT AM/DE/O",
      type: "ATM",
    });
    expect(tx?.purpose).toBe("DEEPEND//FRANKFURT AM/DE/O");
    expect(tx?.bookingType).toBe("ATM");
  });

  it("keeps each bank's ATM Buchungstext", () => {
    const sparkasse = mapFinapiTransaction({
      id: 21,
      amount: -100,
      currency: "EUR",
      bankBookingDate: "2026-09-11",
      type: "GA",
      purpose: "Karte 4921",
      counterpartName: "Sparkasse Hannover",
    });
    expect(sparkasse?.bookingType).toBe("Geldautomat");
    expect(sparkasse?.purpose).toBe("Karte 4921");

    const deutscheBank = mapFinapiTransaction({
      id: 22,
      amount: -50,
      currency: "EUR",
      bankBookingDate: "2026-09-11",
      type: "Geldautomat",
      purpose: "Berliner Str",
      counterpartName: "Deutsche Bank",
    });
    expect(deutscheBank?.bookingType).toBe("Geldautomat");

    const ing = mapFinapiTransaction({
      id: 23,
      amount: -40,
      currency: "EUR",
      bankBookingDate: "2026-09-11",
      type: "Debit",
      additionalInformation: "Bargeldauszahlung",
      purpose: "Karte 4921",
      counterpartName: "ING",
    });
    expect(ing?.bookingType).toBe("Bargeldauszahlung");
    expect(ing?.purpose).toBe("Karte 4921");
  });
});

describe("readFinapiWebFormPayload", () => {
  it("reads url and bankConnectionId", () => {
    expect(
      readFinapiWebFormPayload({
        id: "wf-1",
        url: "https://webform-sandbox.finapi.io/wf/wf-1",
        status: "COMPLETED",
        payload: { bankConnectionId: 42 },
      }),
    ).toEqual({
      id: "wf-1",
      url: "https://webform-sandbox.finapi.io/wf/wf-1",
      status: "COMPLETED",
      bankConnectionId: 42,
    });
  });
});

describe("readFinapiTaskPayload", () => {
  it("reads a web-form-required update task", () => {
    expect(
      readFinapiTaskPayload({
        id: "task-1",
        status: "WEB_FORM_REQUIRED",
        payload: {
          bankConnectionId: 42,
          webForm: {
            id: "wf-2",
            url: "https://webform-sandbox.finapi.io/wf/wf-2",
            status: "NOT_YET_OPENED",
          },
        },
      }),
    ).toEqual({
      id: "task-1",
      status: "WEB_FORM_REQUIRED",
      webFormId: "wf-2",
      webFormUrl: "https://webform-sandbox.finapi.io/wf/wf-2",
      bankConnectionId: 42,
      errorCode: null,
    });
  });

  it("keeps in-progress and web-form-required tasks open", () => {
    expect(finapiTaskIsOpen("IN_PROGRESS")).toBe(true);
    expect(finapiTaskIsOpen("WEB_FORM_REQUIRED")).toBe(true);
    expect(finapiTaskIsOpen("COMPLETED")).toBe(false);
    expect(finapiTaskIsOpen("COMPLETED_WITH_ERROR")).toBe(false);
    expect(finapiTaskIsOpen(null)).toBe(true);
    expect(
      finapiBackgroundUpdateOutcome({
        status: "WEB_FORM_REQUIRED",
        webFormUrl: "https://form",
      }),
    ).toBe("form");
    expect(
      finapiBackgroundUpdateOutcome({ status: "COMPLETED", webFormUrl: null }),
    ).toBe("completed");
    expect(
      finapiBackgroundUpdateOutcome({
        status: "COMPLETED_WITH_ERROR",
        webFormUrl: null,
      }),
    ).toBe("failed");
    expect(
      finapiBackgroundUpdateOutcome({
        status: "IN_PROGRESS",
        webFormUrl: null,
      }),
    ).toBe("open");
    expect(
      finapiBackgroundUpdateOutcome({
        status: "WEB_FORM_REQUIRED",
        webFormUrl: null,
      }),
    ).toBe("failed");
    expect(aggregationRefreshFromBackgroundUpdate("completed")).toBe("updated");
    expect(aggregationRefreshFromBackgroundUpdate("form")).toBe("sca");
    expect(aggregationRefreshFromBackgroundUpdate("failed")).toBe("unchanged");
    expect(aggregationRefreshFromBackgroundUpdate("open")).toBe("unchanged");
    expect(finapiSilentRefreshShouldCache("completed")).toBe(true);
    expect(finapiSilentRefreshShouldCache("form")).toBe(true);
    expect(finapiSilentRefreshShouldCache("failed")).toBe(true);
    expect(finapiSilentRefreshShouldCache("open")).toBe(false);
    expect(finapiSupportedScopesFromInterfaces(null)).toBeNull();
    expect(
      finapiSupportedScopesFromInterfaces([{ bankingInterface: "XS2A" }]),
    ).toBeNull();
    expect(
      finapiSupportedScopesFromInterfaces([
        { bankingInterface: "XS2A" },
        { bankingInterface: "FINTS_SERVER" },
      ]),
    ).toEqual(["cash", "depot", "card", "bausparen", "loan", "membership"]);
    expect(finapiBankingInterfaceNames([{ bankingInterface: "XS2A" }])).toEqual(
      ["XS2A"],
    );
    expect(
      finapiBankingInterfaceNamesFromConnection({
        interfaces: [
          { bankingInterface: "XS2A" },
          { interface: "FINTS_SERVER" },
        ],
      }),
    ).toEqual(["XS2A", "FINTS_SERVER"]);
    expect(FINAPI_WEBFORM_DEEP_INTERFACES[0]).toBe("FINTS_SERVER");
    expect(FINAPI_WEBFORM_MEMBERSHIP_INTERFACES).toEqual(["FINTS_SERVER"]);
    const renew = finapiBackgroundUpdatePlan({ call: "renew" });
    expect(renew.importNewAccountsMode).toBe("SKIP");
    expect(renew.accountTypes).toBeNull();
    expect(renew.importNewAccounts).toBe(false);
    expect(renew.manageSavedSettings).toBeNull();
    expect(renew.allowedInterfaces).toBeNull();
    expect(
      finapiBackgroundUpdatePlan({ call: "add", scopes: ["cash", "depot"] })
        .allowedInterfaces,
    ).toBeNull();
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: false,
        interfaces: [{ interface: "FINTS_SERVER" }, { interface: "XS2A" }],
      }),
    ).toEqual(["FINTS_SERVER"]);
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: true,
        interfaces: [{ interface: "FINTS_SERVER" }],
      }),
    ).toBeNull();
    const cashAdd = finapiBackgroundUpdatePlan({
      call: "add",
      scopes: ["cash"],
    });
    const refresh = finapiBackgroundUpdatePlan({
      call: "consent_refresh",
      scopes: ["card", "depot"],
    });
    expect(refresh.importNewAccountsMode).toBe("FORCED");
    expect(refresh.importNewAccounts).toBe("omit");
    expect(refresh.allowedInterfaces).toBeNull();
    expect(refresh.manageSavedSettings).toBeNull();
    expect(refresh.accountTypes).toEqual(["CREDIT_CARD", "SECURITY"]);
    expect(cashAdd.importNewAccountsMode).toBe("CONDITIONAL");
    expect(cashAdd.importNewAccounts).toBe("omit");
    expect(cashAdd.allowedInterfaces).toBeNull();
    expect(cashAdd.manageSavedSettings).toBeNull();
    expect(cashAdd.accountTypes).toEqual(["CHECKING", "SAVINGS"]);
    const multi = finapiBackgroundUpdatePlan({
      call: "add",
      scopes: ["cash", "card", "depot"],
    });
    expect(multi.allowedInterfaces).toBeNull();
    expect(multi.importNewAccounts).toBe("omit");
    expect(multi.accountTypes).toEqual([
      "CHECKING",
      "SAVINGS",
      "CREDIT_CARD",
      "SECURITY",
    ]);
    const depot = finapiBackgroundUpdatePlan({
      call: "add",
      scopes: ["depot", "membership"],
    });
    expect(depot.allowedInterfaces).toBeNull();
    expect(depot.importNewAccountsMode).toBe("CONDITIONAL");
    expect(depot.accountTypes).toEqual(["SECURITY", "MEMBERSHIP"]);
    expect(
      finapiBackgroundUpdatePlan({ call: "add", scopes: ["card"] })
        .allowedInterfaces,
    ).toBeNull();
    expect(FINAPI_WEBFORM_DEEP_INTERFACES).not.toContain("XS2A");
    expect(
      finapiPsuHeaders({
        ip: "203.0.113.5",
        userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      }),
    ).toEqual({
      "PSU-IP-Address": "203.0.113.5",
      "PSU-User-Agent":
        "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)",
      "PSU-Device-OS": "iOS",
    });
    expect(finapiPsuHeaders({})).toEqual({});
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: false,
        interfaces: [
          { interface: "XS2A" },
          { interface: "FINTS_SERVER" },
          { interface: "WEB_SCRAPER" },
        ],
      }),
    ).toEqual(["FINTS_SERVER"]);
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: true,
        interfaces: [{ interface: "FINTS_SERVER" }],
      }),
    ).toBeNull();
    expect(
      finapiSandboxRealBankInterfaces({
        isTestBank: false,
        interfaces: [{ interface: "XS2A" }],
      }),
    ).toBeNull();
    expect(isFinapiWebFormLookupMiss("FINAPI_HTTP_404")).toBe(true);
    expect(isFinapiWebFormLookupMiss("FINAPI_HTTP_500")).toBe(true);
    expect(isFinapiWebFormLookupMiss("FINAPI_HTTP_400")).toBe(false);
    expect(finapiAccountDownloadStatus("DOWNLOAD_FAILED")).toBe(
      "download_failed",
    );
    expect(finapiAccountDownloadStatus("UPDATED_FIXED")).toBe("updated_fixed");
    expect(finapiShouldInsertAccount("deprecated")).toBe(false);
    expect(finapiShouldInsertAccount("download_failed")).toBe(true);
    expect(finapiShouldInsertAccount(null)).toBe(true);
  });
});

describe("finAPI securities", () => {
  it("maps purchase / sale types", () => {
    expect(mapFinapiSecuritiesTxnType("PURCHASE")).toBe("buy");
    expect(mapFinapiSecuritiesTxnType("SALE")).toBe("sell");
    expect(mapFinapiSecuritiesTxnType("DIVIDEND")).toBe("dividend");
    expect(mapFinapiSecuritiesTxnType("KAUF")).toBe("buy");
    expect(mapFinapiSecuritiesTxnType("VERKAUF")).toBe("sell");
    expect(mapFinapiSecuritiesTxnType("BUY_SECURITY")).toBe("buy");
    expect(mapFinapiSecuritiesTxnType("UNKNOWN")).toBeNull();
  });

  it("parses German quantity strings and nested quotes", () => {
    expect(asFinapiNumber("1.000,50")).toBe(1000.5);
    expect(asFinapiNumber("12 ,34567")).toBe(12.34567);
    expect(asFinapiNumber({ value: 12.5 })).toBe(12.5);
  });

  it("infers a Kauf from purpose when type is missing", () => {
    expect(mapFinapiSecuritiesTxnTypeFromPurpose("WERTPAPIERKAUF CLSK")).toBe(
      "buy",
    );
    expect(mapFinapiSecuritiesTxnTypeFromPurpose("VERKAUF YPF")).toBe("sell");
  });

  it("parses VR Depotumsätze purpose into ISIN, Menge, Kurs, Handelstag", () => {
    expect(
      parseFinapiDepotPurpose(
        "WERTPAPIERABRECHNUNG KAUF WKN A2PWWQ / US18452B2097 CLEANSPARK INC. DL-,001 DEPOTNR.: 12340042 HANDELSTAG 21.08.2026 MENGE 1000,0000 KURS 12 ,34567000 AUFTRAGSNR. 1000000021",
      ),
    ).toMatchObject({
      type: "buy",
      wkn: "A2PWWQ",
      isin: "US18452B2097",
      name: "CLEANSPARK INC. DL-,001",
      quantity: 1000,
      tradeDate: "2026-08-21",
    });
    expect(
      parseFinapiDepotPurpose(
        "WERTPAPIERABRECHNUNG KAUF WKN A2PWWQ / US18452B2097 CLEANSPARK INC. DL-,001 DEPOTNR.: 12340042 HANDELSTAG 21.08.2026 MENGE 1000,0000 KURS 12 ,34567000 AUFTRAGSNR. 1000000021",
      ).price,
    ).toBeCloseTo(12.34567, 5);
  });

  it("maps an Access depot-account transaction whose instrument is only in purpose", () => {
    expect(
      mapFinapiSecuritiesTransaction({
        id: 1800000001,
        amount: -12400.15,
        bankBookingDate: "2026-08-25",
        purpose:
          "WERTPAPIERABRECHNUNG KAUF WKN A2PWWQ / US18452B2097 CLEANSPARK INC. DL-,001 DEPOTNR.: 12340042 HANDELSTAG 21.08.2026 MENGE 1000,0000 KURS 12 ,34567000 AUFTRAGSNR. 1000000021",
      }),
    ).toMatchObject({
      externalId: "1800000001",
      transactionType: "buy",
      bookedOn: "2026-08-21",
      quantity: "1000",
      amount: "-12400.15",
      isin: "US18452B2097",
      wkn: "A2PWWQ",
      name: "CLEANSPARK INC. DL-,001",
    });
  });

  it("reads Access transactions[] as a securities list on the same depot remote", () => {
    expect(
      mapFinapiSecuritiesTransactionList({
        transactions: [
          {
            id: 1,
            amount: -12400.15,
            bankBookingDate: "2026-08-25",
            purpose:
              "WERTPAPIERABRECHNUNG KAUF WKN A2PWWQ / US18452B2097 CLEANSPARK INC. HANDELSTAG 21.08.2026 MENGE 1000,0000 KURS 12,34567",
          },
        ],
      }).rows,
    ).toHaveLength(1);
  });

  it("maps a security position", () => {
    expect(
      mapFinapiSecurity({
        id: 9,
        name: "Amazon",
        isin: "US0231351067",
        wkn: "906866",
        quantityNominal: 4,
        entryQuote: 150,
        marketValue: 720,
        currencyMarketValue: "EUR",
        quoteDate: "2026-08-14T10:00:00.000+02:00",
      }),
    ).toEqual({
      externalId: "9",
      symbol: null,
      isin: "US0231351067",
      wkn: "906866",
      name: "Amazon",
      quantity: "4",
      price: "150",
      marketValue: "720",
      currency: "EUR",
      asOf: "2026-08-14",
    });
  });

  it("maps snake_case security fields and skips a zero entry quote", () => {
    expect(
      mapFinapiSecurity({
        id: 12,
        name: "CLEANSPARK INC.",
        isin: "US18452B2097",
        wkn: "A2PWWQ",
        quantity_nominal: 1000,
        entry_quote: 0,
        quote: 11.2,
        market_value: 11200,
        quote_date: "2026-08-25",
      }),
    ).toMatchObject({
      quantity: "1000",
      price: "11.2",
      marketValue: "11200",
      asOf: "2026-08-25",
    });
  });

  it("lists securities from the Access payload", () => {
    expect(
      mapFinapiSecurityList({
        securities: [{ id: 1, quantityNominal: 2, isin: "US0231351067" }],
      }),
    ).toHaveLength(1);
  });

  it("treats only 404 as an optional securities miss", () => {
    expect(isFinapiOptionalEndpointMiss("FINAPI_HTTP_404")).toBe(true);
    expect(isFinapiOptionalEndpointMiss("FINAPI_HTTP_400")).toBe(false);
    expect(isFinapiOptionalEndpointMiss("FINAPI_HTTP_401")).toBe(false);
    expect(isFinapiOptionalEndpointMiss("FINAPI_HTTP_403")).toBe(false);
    expect(isFinapiOptionalEndpointMiss("FINAPI_HTTP_503")).toBe(false);
    expect(isFinapiBadSecuritiesQuery("FINAPI_HTTP_400")).toBe(true);
    expect(isFinapiBadSecuritiesQuery("FINAPI_HTTP_404")).toBe(false);
    expect(isFinapiDepotTradeMiss("FINAPI_HTTP_400")).toBe(true);
    expect(isFinapiDepotTradeMiss("FINAPI_HTTP_404")).toBe(true);
    expect(isFinapiDepotTradeMiss("FINAPI_HTTP_405")).toBe(true);
    expect(isFinapiDepotTradeMiss("FINAPI_HTTP_401")).toBe(false);
    expect(isFinapiDepotTradeMiss("FINAPI_HTTP_429")).toBe(false);
  });

  it("maps tax and interest onto known logbook types", () => {
    expect(mapFinapiSecuritiesTxnType("WITHHOLDING_TAX")).toBe("fee");
    expect(mapFinapiSecuritiesTxnType("INTEREST")).toBe("dividend");
    expect(mapFinapiSecuritiesTxnType("BONUS")).toBe("transfer_in");
    expect(mapFinapiSecuritiesTxnType("SPLIT")).toBeNull();
  });

  it("counts unmapped securities transactions instead of dropping them silently", () => {
    expect(
      mapFinapiSecuritiesTransactionList({
        securitiesTransactions: [
          {
            id: 88,
            type: "PURCHASE",
            amount: -600,
            quantity: 4,
            bankBookingDate: "2026-08-01",
            security: { isin: "US0231351067" },
          },
          {
            id: 89,
            type: "SPLIT",
            amount: 0,
            quantity: 8,
            bankBookingDate: "2026-08-02",
            security: { isin: "US0231351067" },
          },
        ],
      }),
    ).toEqual({
      rows: [
        expect.objectContaining({
          externalId: "88",
          transactionType: "buy",
        }),
      ],
      unmapped: 1,
      unmappedTypes: ["SPLIT"],
    });
  });

  it("maps a German Kauf with nested type and inferred amount", () => {
    const mapped = mapFinapiSecuritiesTransaction({
      id: 91,
      type: { name: "KAUF" },
      quantity: "1.000,0000",
      price: "12,34567",
      bankBookingDate: "2026-08-21",
      security: { isin: "US18452B2097", wkn: "A2PWWQ", name: "CLEANSPARK" },
    });
    expect(mapped).toMatchObject({
      externalId: "91",
      transactionType: "buy",
      quantity: "1000",
      isin: "US18452B2097",
      wkn: "A2PWWQ",
    });
    expect(Number(mapped?.amount)).toBeCloseTo(12345.67, 2);
  });

  it("infers buy from a negative amount when type is omitted", () => {
    expect(
      mapFinapiSecuritiesTransaction({
        id: 92,
        amount: -12400.15,
        quantity: 1000,
        bankBookingDate: "2026-08-25",
        security: { isin: "US18452B2097" },
      }),
    ).toMatchObject({
      transactionType: "buy",
      quantity: "1000",
    });
  });

  it("does not treat qty×price as a sell when type is missing", () => {
    expect(
      mapFinapiSecuritiesTransaction({
        id: 93,
        quantity: 1000,
        price: 11.2,
        bankBookingDate: "2026-08-25",
        security: { isin: "US18452B2097" },
      }),
    ).toBeNull();
  });

  it("does not inherit nested position quantity onto a dividend", () => {
    expect(
      mapFinapiSecuritiesTransaction({
        id: 94,
        type: "DIVIDEND",
        amount: 50,
        bankBookingDate: "2026-08-25",
        security: { isin: "US18452B2097", quantityNominal: 1000 },
      }),
    ).toMatchObject({
      transactionType: "dividend",
      quantity: "0",
      amount: "50",
    });
  });

  it("maps a securities transaction", () => {
    expect(
      mapFinapiSecuritiesTransaction({
        id: 88,
        type: "PURCHASE",
        amount: -600,
        quantity: 4,
        price: 150,
        currency: "EUR",
        bankBookingDate: "2026-08-01T08:15:00.000+02:00",
        security: {
          isin: "US0231351067",
          wkn: "906866",
          name: "Amazon",
        },
      }),
    ).toMatchObject({
      externalId: "88",
      transactionType: "buy",
      bookedOn: "2026-08-01",
      isin: "US0231351067",
      wkn: "906866",
    });
  });

  it("maps purpose-text Verkauf (WKN / Menge / Handelstag) as a depot sell", () => {
    expect(
      mapFinapiSecuritiesTransaction({
        id: "1800000002",
        amount: 11980.1,
        bankBookingDate: "2026-08-03",
        purpose:
          "WERTPAPIERABRECHNUNG VERKAUF WKN 870747 US5949181045 MICROSOFT CORP. DEPOTNR.: 12340042 HANDELSTAG 03.08.2026 MENGE 30,00000 KURS 400,00000",
        currency: "EUR",
      }),
    ).toMatchObject({
      externalId: "1800000002",
      transactionType: "sell",
      quantity: "30",
      bookedOn: "2026-08-03",
      wkn: "870747",
    });
  });

  it("maps Access Transaction.type Kauf with purpose WKN (VR Depotumsätze)", () => {
    const mapped = mapFinapiSecuritiesTransaction({
      id: 4100001,
      accountId: 3000001,
      amount: -12400.15,
      type: "Kauf",
      purpose:
        "WKN A2PWWQ US18452B2097 CLEANSPARK INC. DEPOTNR 12340042 HANDELSTAG 21.08.2026 MENGE 1.000,00000 KURS 12,34560",
      bankBookingDate: "2026-08-21",
      currency: { code: "EUR" },
    });
    expect(mapped).toMatchObject({
      externalId: "4100001",
      transactionType: "buy",
      quantity: "1000",
      bookedOn: "2026-08-21",
      wkn: "A2PWWQ",
    });
  });

  it("maps a SECURITY /transactions Kauf onto a Logbook draft for that depot", () => {
    const list = mapFinapiSecuritiesTransactionList({
      transactions: [
        {
          id: 4100001,
          amount: -12400.15,
          purpose:
            "WKN A2PWWQ US18452B2097 CLEANSPARK INC. DEPOTNR 12340042 HANDELSTAG 21.08.2026 MENGE 1.000,00000 KURS 12,34560",
          bankBookingDate: "2026-08-21",
        },
      ],
    });
    expect(list.rows).toHaveLength(1);
    expect(list.unmapped).toBe(0);
    const mapped = list.rows[0];
    expect(mapped).toBeDefined();
    if (!mapped) return;
    const draft = bankAisDepotTransactionToLogbookDraft(mapped, {
      provider: "finapi",
      accountRef: "3000001",
    });
    expect(draft).toMatchObject({
      symbol: "CLSK",
      transactionType: "buy",
      quantity: 1000,
      transactionDate: "2026-08-21",
      importHash: generateBankAisDepotImportHash(
        "finapi",
        "4100001",
        "3000001",
      ),
    });
  });
});

describe("finapiTransactionsSearchParams", () => {
  it("always sends the required Access view, userView first", () => {
    expect([...FINAPI_TRANSACTION_VIEWS]).toEqual(["userView", "bankView"]);
    expect(FINAPI_CASH_TRANSACTION_VIEW).toBe("userView");
    expect(
      finapiSilentRefreshHeaders({
        customerIp: "203.0.113.5",
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      })["PSU-IP-Address"],
    ).toBe("203.0.113.5");
    expect(finapiSilentRefreshHeaders({ customerIp: "203.0.113.5" })).toEqual(
      {},
    );
    expect(finapiSilentRefreshHeaders({})).toEqual({});
    expect(
      finapiSilentRefreshHeaders({
        customerIp: "203.0.113.5",
        userAgent:
          "Mozilla/5.0 (X11; CrOS x86_64 14541.0.0) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36",
      }),
    ).toEqual({});
    expect(
      finapiSilentRefreshHeaders({
        customerIp: "203.0.113.5",
        userAgent: "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",
      })["PSU-Device-OS"],
    ).toBe("macOS");
    expect(
      finapiStoredTaskResume({
        storedTaskId: "",
        readError: null,
        taskId: null,
      }),
    ).toBe("post");
    expect(
      finapiStoredTaskResume({
        storedTaskId: "task-1",
        readError: new Error("FINAPI_HTTP_404"),
        taskId: null,
      }),
    ).toBe("post");
    expect(
      finapiStoredTaskResume({
        storedTaskId: "task-1",
        readError: new Error("FINAPI_HTTP_500"),
        taskId: null,
      }),
    ).toBe("keep");
    expect(
      finapiStoredTaskResume({
        storedTaskId: "task-1",
        readError: null,
        taskId: "task-1",
      }),
    ).toBe("resume");
    expect(
      finapiStoredTaskResume({
        storedTaskId: "task-1",
        readError: null,
        taskId: null,
      }),
    ).toBe("keep");
    const params = finapiTransactionsSearchParams({
      view: "userView",
      accountIds: "3000001",
    });
    expect(params.get("view")).toBe("userView");
    expect(params.get("accountIds")).toBe("3000001");
    expect(params.has("minBankBookingDate")).toBe(false);
  });
});

describe("filterFinapiTransactionListPayload", () => {
  it("keeps this SECURITY remote and drops a sibling Giro", () => {
    const filtered = filterFinapiTransactionListPayload(
      {
        transactions: [
          {
            id: 1,
            accountId: 3000001,
            amount: -12400.15,
            purpose:
              "WKN A2PWWQ US18452B2097 CLEANSPARK INC. DEPOTNR 12340042 HANDELSTAG 21.08.2026 MENGE 1.000,00000 KURS 12,34560",
            bankBookingDate: "2026-08-21",
          },
          {
            id: 2,
            accountId: 1111111,
            amount: -12400.15,
            purpose: "WERTPAPIERABRECHNUNG CLSK",
            bankBookingDate: "2026-08-21",
          },
        ],
      },
      "3000001",
    );
    const list = mapFinapiSecuritiesTransactionList(filtered);
    expect(list.rows).toHaveLength(1);
    expect(list.rows[0]?.externalId).toBe("1");
  });
});
