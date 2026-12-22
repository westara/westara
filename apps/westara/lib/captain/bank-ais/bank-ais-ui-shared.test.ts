import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { bankAisDepotHolenLastError } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import type { BankAisConnectionRow } from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  accountCanHostBankAis,
  accountsForBankAisRemotePicker,
  accountsHeaderChipSkipsRefresh,
  BANK_AIS_ADD_MORE_HELP_HREF,
  BANK_AIS_ADD_MORE_HELP_ITEM,
  BANK_AIS_ASSIGN_HELP_HREF,
  BANK_AIS_ASSIGN_HELP_ITEM,
  BANK_AIS_CATEGORIES_HELP_HREF,
  BANK_AIS_CATEGORIES_HELP_ITEM,
  BANK_AIS_DISCONNECT_HELP_HREF,
  BANK_AIS_DISCONNECT_HELP_ITEM,
  BANK_AIS_FETCH_HELP_HREF,
  BANK_AIS_FETCH_HELP_ITEM,
  BANK_AIS_PICKER_RENDER_CAP,
  BANK_AIS_SAFETY_HELP_HREF,
  BANK_AIS_SAFETY_HELP_ITEM,
  BANK_AIS_TROUBLESHOOT_HELP_HREF,
  BANK_AIS_TROUBLESHOOT_HELP_ITEM,
  bankAisActualsHref,
  bankAisAddedScopeSplit,
  bankAisCardPlasticSkipIds,
  bankAisCatalogSearchQuery,
  bankAisConnectHref,
  bankAisConnectionForAccount,
  bankAisConnectionsForAccount,
  bankAisConnectRescueSource,
  bankAisConsentRefreshMissingScopes,
  bankAisCountryFromGroupName,
  bankAisDisplayBankName,
  bankAisGroupSearchQuery,
  bankAisHolenLocksVendorGroup,
  bankAisHolenUsesPositionsToast,
  bankAisHostMapResolveFromFetch,
  bankAisHostWorkConnectionId,
  bankAisHubPresentation,
  bankAisInstitutionPickerMeta,
  bankAisInstitutionSearchIsWide,
  bankAisLandingPath,
  bankAisMapHref,
  bankAisMapKindRank,
  bankAisMapShouldSuggestMerge,
  bankAisMapTakenAccountIds,
  bankAisMapTakenByIban,
  bankAisMapTakenCashName,
  bankAisPreferredHostTakesRemote,
  bankAisPreferredMapRemoteId,
  bankAisRemoteIsLiveFeed,
  bankAisRulesSuggestIdsFromEvent,
  bankAisSyncCtaTone,
  bankAisSyncToastDescription,
  bankAisTogglePrimaryConnectChoice,
  bankAisVarietyBucket,
  bankAisVendorGroupAttentionKind,
  bankAisVendorGroupHolderLabels,
  bankAisVendorGroupNeedsRenew,
  bankAisVendorGroupProductLabels,
  bankAisVendorGroupUniqueIban,
  buildBankAisAccountsWhisper,
  buildBankAisActualsWhisper,
  buildBankAisLogbookWhisper,
  buildBankAisMapDraft,
  buildBankAisMapDraftWithCash,
  buildBankAisRequisitionRef,
  buildBankAisSyncToastTitle,
  clearStoredBankAisScopeQueue,
  collapseBankAisDisplayRemotes,
  defaultBankAisCountryFromLocale,
  defaultBankAisMapAction,
  filterBankAisInstitutions,
  findAisDuplicateCashSibling,
  findAisDuplicateCashSiblings,
  firstFreeBankAisCashId,
  formatBankAisIntegrationsIdentity,
  formatBankAisIntegrationsRowMeta,
  formatBankAisMergeRowMeta,
  formatBankAisReturnSyncBankMeta,
  formatBankAisSyncWhisper,
  formatBankAisVendorGroupActionLabel,
  isBankAisInstitutionGroup,
  mixBankAisVariety,
  parseBankAisRequisitionRef,
  parseBankAisReturnQuery,
  parseBankAisReturnTo,
  pickBankAisFirstRunConnection,
  rankBankAisSearchResults,
  resolveAisPreferredAccountMode,
  resolveUnmappedBankAisMapDraft,
  summarizeBankAisAccountRemotes,
  withBankAisCallbackRef,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";

function installMemorySessionStorage() {
  const map = new Map<string, string>();
  const storage: Storage = {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key) => map.get(key) ?? null,
    key: (index) => [...map.keys()][index] ?? null,
    removeItem: (key) => {
      map.delete(key);
    },
    setItem: (key, value) => {
      map.set(key, String(value));
    },
  };
  vi.stubGlobal("sessionStorage", storage);
  vi.stubGlobal("window", { sessionStorage: storage });
}

function row(
  patch: Partial<BankAisConnectionRow> & Pick<BankAisConnectionRow, "id">,
): BankAisConnectionRow {
  return {
    accountId: null,
    provider: "gocardless",
    institutionId: "SPARKASSE_XXXX",
    institutionName: "Sparkasse",
    institutionLogoUrl: null,
    requisitionId: "req-1",
    vendorConnectionId: null,
    providerAccountId: "acc-1",
    ibanMasked: "DE89••••3000",
    remoteKind: "cash",
    remoteDisplayName: null,
    remoteHolderName: null,
    status: "linked",
    accessExpiresAt: "2026-11-01T00:00:00.000Z",
    lastSyncedAt: "2026-08-12T06:12:00.000Z",
    lastError: null,
    createdAt: "2026-08-01T00:00:00.000Z",
    updatedAt: "2026-08-12T06:12:00.000Z",
    ...patch,
  };
}

describe("parseBankAisReturnTo", () => {
  it("accepts known landings and falls back to integrations", () => {
    expect(parseBankAisReturnTo("accounts")).toBe("accounts");
    expect(parseBankAisReturnTo("actuals")).toBe("actuals");
    expect(parseBankAisReturnTo("setup")).toBe("setup");
    expect(parseBankAisReturnTo("https://evil.example")).toBe("integrations");
    expect(parseBankAisReturnTo(null)).toBe("integrations");
  });
});

describe("parseBankAisReturnQuery", () => {
  it("returns null without a bankais flag", () => {
    expect(parseBankAisReturnQuery(new URLSearchParams("foo=1"))).toBeNull();
  });

  it("reads outcome and counts", () => {
    const q = parseBankAisReturnQuery(
      new URLSearchParams("bankais=linked&accounts=3&synced=12&connection=abc"),
    );
    expect(q).toEqual({
      outcome: "linked",
      connectionId: "abc",
      accounts: 3,
      synced: 12,
    });
  });
});

describe("bankAisLandingPath", () => {
  it("keeps captains on the origin surface", () => {
    expect(
      bankAisLandingPath("accounts", {
        bankais: "linked",
        accounts: 1,
        synced: 4,
      }),
    ).toBe("/accounts?bankais=linked&accounts=1&synced=4");
    expect(bankAisLandingPath("actuals", { bankais: "error" })).toBe(
      "/budget/spend?bankais=error",
    );
    expect(
      bankAisLandingPath("setup", { bankais: "linked", accounts: 2 }),
    ).toBe("/bridge?setup=1&bankais=linked&accounts=2");
    expect(
      bankAisLandingPath("accounts", {
        bankais: "pending",
        connectionId: "conn-1",
      }),
    ).toBe("/accounts?bankais=pending&connection=conn-1");
  });
});

describe("bankAisConnectHref", () => {
  it("opens the picker on the origin route", () => {
    expect(bankAisConnectHref("accounts")).toBe("/accounts?connect=bank");
    expect(bankAisConnectHref("actuals")).toBe("/budget/spend?connect=bank");
    expect(bankAisConnectHref("setup")).toBe("/bridge?setup=1&connect=bank");
  });
});

describe("bankAisMapHref", () => {
  it("opens Zuweisen on the origin route", () => {
    expect(bankAisMapHref("accounts")).toBe("/accounts?connect=map");
    expect(bankAisMapHref("actuals")).toBe("/budget/spend?connect=map");
    expect(bankAisMapHref("setup")).toBe("/bridge?setup=1&connect=map");
  });
});

describe("bankAisHostWorkConnectionId", () => {
  it("prefers a never-mapped remote, then any first-run work row", () => {
    expect(
      bankAisHostWorkConnectionId([
        row({ id: "mapped", accountId: "cash-1" }),
        row({ id: "needs-map", accountId: null }),
      ]),
    ).toBe("needs-map");
    expect(
      bankAisHostWorkConnectionId([
        row({
          id: "needs-fetch",
          accountId: "cash-1",
          lastSyncedAt: null,
        }),
      ]),
    ).toBe("needs-fetch");
    expect(bankAisHostWorkConnectionId([])).toBeNull();
  });
});

describe("bankAisHostMapResolveFromFetch", () => {
  it("does not treat a failed fetch as an empty connection list", () => {
    expect(bankAisHostMapResolveFromFetch({ ok: false })).toEqual({
      ok: false,
    });
  });

  it("opens connect only when the live list is empty", () => {
    expect(
      bankAisHostMapResolveFromFetch({ ok: true, connections: [] }),
    ).toEqual({ ok: true, connectionId: null });
    expect(
      bankAisHostMapResolveFromFetch({
        ok: true,
        connections: [row({ id: "needs-map", accountId: null })],
      }),
    ).toEqual({ ok: true, connectionId: "needs-map" });
  });
});

describe("filterBankAisInstitutions", () => {
  const list = [
    {
      id: "1",
      name: "Sparkasse KölnBonn",
      bic: "COLSDE33",
      blz: "37050198",
      city: "Köln",
      logo: null,
      countries: ["DE"],
      transactionTotalDays: "90",
    },
    {
      id: "2",
      name: "N26",
      bic: "NTSBDEB1",
      blz: null,
      city: null,
      logo: null,
      countries: ["DE"],
      transactionTotalDays: "90",
    },
  ];

  it("filters by name or BIC", () => {
    expect(filterBankAisInstitutions(list, "spark").map((i) => i.id)).toEqual([
      "1",
    ]);
    expect(filterBankAisInstitutions(list, "ntsb").map((i) => i.id)).toEqual([
      "2",
    ]);
    expect(filterBankAisInstitutions(list, "37050").map((i) => i.id)).toEqual([
      "1",
    ]);
    expect(filterBankAisInstitutions(list, "  ").length).toBe(2);
  });

  it("folds Polish and French letters in bank search", () => {
    const banks = [
      {
        id: "pl-1",
        name: "PKO Bank Polski Łódź",
        bic: null,
        blz: null,
        city: "Łódź",
        logo: null,
        countries: ["PL"],
        transactionTotalDays: null,
      },
    ];
    expect(filterBankAisInstitutions(banks, "lodz").map((i) => i.id)).toEqual([
      "pl-1",
    ]);
  });

  it("folds umlauts so Muenchen matches München", () => {
    const banks = [
      {
        id: "275475",
        name: "Musterbank München eG",
        bic: "MUSTDEFFXXX",
        blz: "37040044",
        city: "München",
        logo: null,
        countries: ["DE"],
        transactionTotalDays: null,
      },
    ];
    expect(
      filterBankAisInstitutions(banks, "muenchen").map((i) => i.id),
    ).toEqual(["275475"]);
    expect(filterBankAisInstitutions(banks, "mün").map((i) => i.id)).toEqual([
      "275475",
    ]);
    expect(
      filterBankAisInstitutions(banks, "muster mün").map((i) => i.id),
    ).toEqual(["275475"]);
    expect(
      filterBankAisInstitutions(banks, `muster mu${"\u0308"}n`).map(
        (i) => i.id,
      ),
    ).toEqual(["275475"]);
    expect(
      filterBankAisInstitutions(banks, "37040044").map((i) => i.id),
    ).toEqual(["275475"]);
  });

  it("matches every word even when they are not adjacent", () => {
    const banks = [
      {
        id: "275475",
        name: "Musterbank München eG",
        bic: "MUSTDEFFXXX",
        blz: "37040044",
        city: "München",
        logo: null,
        countries: ["DE"],
        transactionTotalDays: null,
      },
      list[0],
    ];
    expect(
      filterBankAisInstitutions(banks, "muster muenchen").map((i) => i.id),
    ).toEqual(["275475"]);
    expect(
      filterBankAisInstitutions(banks, "muster eg").map((i) => i.id),
    ).toEqual(["275475"]);
    expect(
      filterBankAisInstitutions(banks, "spark bonn").map((i) => i.id),
    ).toEqual(["1"]);
  });

  it("matches compact letters without spaces or hyphens", () => {
    const banks = [
      {
        id: "275475",
        name: "Musterbank München-Mitte eG",
        bic: "MUSTDEFFXXX",
        blz: "37040044",
        city: "München",
        logo: null,
        countries: ["DE"],
        transactionTotalDays: null,
      },
    ];
    expect(
      filterBankAisInstitutions(banks, "musterbankmuenchen").map((i) => i.id),
    ).toEqual(["275475"]);
    expect(
      filterBankAisInstitutions(banks, "muenchenmitte").map((i) => i.id),
    ).toEqual(["275475"]);
  });

  it("ranks a name prefix ahead of a later substring", () => {
    const banks = [
      {
        id: "later",
        name: "Landesbank Sparkasse",
        bic: null,
        blz: null,
        city: null,
        logo: null,
        countries: ["DE"],
        transactionTotalDays: "90",
      },
      list[0],
    ];
    expect(filterBankAisInstitutions(banks, "spark").map((i) => i.id)).toEqual([
      "1",
      "later",
    ]);
  });
});

describe("bankAisCatalogSearchQuery", () => {
  it("sends the longest distinctive token, not a generic Bank word", () => {
    expect(bankAisCatalogSearchQuery("vr bank muenchen")).toBe("münchen");
    expect(bankAisCatalogSearchQuery("vr bank")).toBe("vr");
    expect(bankAisCatalogSearchQuery("Deutsche Bank")).toBe("deutsche");
    expect(bankAisCatalogSearchQuery("n26")).toBe("n26");
  });

  it("keeps ä/ö/ü so finAPI can find München", () => {
    expect(bankAisCatalogSearchQuery("vr mün")).toBe("mün");
    expect(bankAisCatalogSearchQuery("vr Mün")).toBe("mün");
    expect(bankAisCatalogSearchQuery(`vr mu${"\u0308"}n`)).toBe("mün");
  });
});

describe("bankAisHubPresentation", () => {
  const now = new Date("2026-08-13T12:00:00.000Z");

  it("is idle when missing or revoked", () => {
    expect(bankAisHubPresentation(null, now).kind).toBe("none");
    expect(
      bankAisHubPresentation(row({ id: "r", status: "revoked" }), now).kind,
    ).toBe("none");
  });

  it("warns when consent is near or past expiry", () => {
    expect(
      bankAisHubPresentation(
        row({ id: "soon", accessExpiresAt: "2026-08-20T00:00:00.000Z" }),
        now,
      ).kind,
    ).toBe("reauth");
    expect(
      bankAisHubPresentation(
        row({ id: "exp", accessExpiresAt: "2026-08-01T00:00:00.000Z" }),
        now,
      ).kind,
    ).toBe("expired");
  });

  it("marks a healthy link", () => {
    expect(bankAisHubPresentation(row({ id: "ok" }), now)).toEqual({
      kind: "linked",
      tone: "ok",
    });
  });

  it("asks for renew after a Holen sign-in stop and keeps the feed", () => {
    const signedIn = row({ id: "sca", lastError: "bankais.sign_in" });
    expect(bankAisHubPresentation(signedIn, now)).toEqual({
      kind: "signIn",
      tone: "warn",
    });
    expect(bankAisRemoteIsLiveFeed(signedIn, now)).toBe(true);
    expect(bankAisVendorGroupAttentionKind([signedIn], now)).toBe("signIn");
    expect(
      bankAisHubPresentation(
        row({
          id: "tape",
          remoteKind: "depot",
          lastError: "bankais.depot.tape:empty|bankais.sign_in",
        }),
        now,
      ).kind,
    ).toBe("signIn");
  });

  it("keeps Connected when lastError is an internal leftover", () => {
    expect(
      bankAisHubPresentation(
        row({
          id: "ok",
          lastError:
            "Unable to make a module from invalid JSON: expected `,` or `}` at line 144 column 7",
        }),
        now,
      ),
    ).toEqual({ kind: "linked", tone: "ok" });
  });

  it("does not say Connected when a real sync error is stored", () => {
    expect(
      bankAisHubPresentation(
        row({ id: "bad", lastError: "Bank did not return bookings" }),
        now,
      ),
    ).toEqual({ kind: "error", tone: "warn" });
  });

  it("keeps a linked consent on the Holen whisper after a tape lastError", () => {
    const linkedTape = row({
      id: "depot",
      remoteKind: "depot",
      lastError: bankAisDepotHolenLastError({
        rebuildFailed: false,
        unmapped: 0,
        mappedTxCount: 0,
        vendorRowCount: 2,
        vendorHoldingCount: 2,
      }),
    });
    expect(bankAisHubPresentation(linkedTape, now).kind).toBe("linked");
    expect(bankAisRemoteIsLiveFeed(linkedTape, now)).toBe(true);
    expect(
      bankAisRemoteIsLiveFeed(
        row({ id: "broken", status: "error", remoteKind: "depot" }),
        now,
      ),
    ).toBe(false);
  });
});

describe("bankAisVendorGroupProductLabels", () => {
  it("prefers product names and skips duplicates", () => {
    expect(
      bankAisVendorGroupProductLabels(
        [
          { remoteDisplayName: "Girokonto", remoteKind: "cash" },
          { remoteDisplayName: "Visa", remoteKind: "card" },
          { remoteDisplayName: "girokonto", remoteKind: "cash" },
          { remoteDisplayName: null, remoteKind: "depot" },
        ],
        (kind) =>
          kind === "depot" ? "Depot" : kind === "cash" ? "Giro" : null,
      ),
    ).toEqual(["Girokonto", "Visa", "Depot"]);
  });
});

describe("bankAisVendorGroupHolderLabels", () => {
  it("keeps distinct owners and skips blanks", () => {
    expect(
      bankAisVendorGroupHolderLabels([
        { remoteHolderName: "Nina Beispiel" },
        { remoteHolderName: "Nina Beispiel" },
        { remoteHolderName: "Max Beispiel" },
        { remoteHolderName: "  " },
      ]),
    ).toEqual(["Nina Beispiel", "Max Beispiel"]);
  });
});

describe("formatBankAisReturnSyncBankMeta", () => {
  it("shows owner and the single IBAN, not a product dump", () => {
    expect(
      formatBankAisReturnSyncBankMeta([
        {
          remoteHolderName: "Nina Beispiel",
          ibanMasked: "DE33••••3307",
        },
        {
          remoteHolderName: "Nina Beispiel",
          ibanMasked: "DE33••••3307",
        },
      ]),
    ).toBe("Nina Beispiel · DE33••••3307");
  });

  it("omits IBANs when a login has more than one", () => {
    expect(
      bankAisVendorGroupUniqueIban([
        { ibanMasked: "DE52••••0043" },
        { ibanMasked: "DE32••••0044" },
      ]),
    ).toBeNull();
    expect(
      formatBankAisReturnSyncBankMeta([
        {
          remoteHolderName: "Nina Beispiel",
          ibanMasked: "DE52••••0043",
        },
        {
          remoteHolderName: "Max Beispiel",
          ibanMasked: "DE00••••0042",
        },
      ]),
    ).toBe("Nina Beispiel · Max Beispiel");
  });
});

describe("bankAisDisplayBankName", () => {
  it("keeps a short brand and parks the legal clause", () => {
    expect(
      bankAisDisplayBankName("Revolut Bank, Zweigniederlassung Deutschland"),
    ).toEqual({
      short: "Revolut Bank",
      legal: "Revolut Bank, Zweigniederlassung Deutschland",
    });
    expect(bankAisDisplayBankName("Revolut")).toEqual({
      short: "Revolut",
      legal: null,
    });
    expect(bankAisDisplayBankName("  ")).toEqual({ short: "", legal: null });
    expect(bankAisDisplayBankName("Deutsche Bank AG")).toEqual({
      short: "Deutsche Bank",
      legal: "Deutsche Bank AG",
    });
  });
});

describe("formatBankAisSyncWhisper", () => {
  const now = new Date("2026-09-16T08:05:00.000Z");

  it("uses just-now under three minutes", () => {
    expect(
      formatBankAisSyncWhisper("2026-09-16T08:03:30.000Z", now, "de-DE", {
        justNow: "Eben",
      }),
    ).toBe("Eben");
  });

  it("falls back to date+time when older", () => {
    expect(
      formatBankAisSyncWhisper("2026-09-16T06:00:00.000Z", now, "de-DE", {
        justNow: "Eben",
      }),
    ).toMatch(/2026/);
  });
});

describe("formatBankAisIntegrationsIdentity", () => {
  it("collapses three Inhaber to a count", () => {
    expect(
      formatBankAisIntegrationsIdentity({
        connections: [
          { remoteHolderName: "Max Beispiel", ibanMasked: "DE11••••1111" },
          { remoteHolderName: "Nina Beispiel", ibanMasked: "DE22••••2222" },
          { remoteHolderName: "Paul Zimmer", ibanMasked: "DE33••••3333" },
        ],
        peopleCount: (n) => `${n} Personen`,
      }),
    ).toBe("3 Personen");
  });
});

describe("formatBankAisIntegrationsRowMeta", () => {
  it("puts identity before last-sync and skips remote counts", () => {
    expect(
      formatBankAisIntegrationsRowMeta({
        connections: [
          {
            remoteHolderName: "Max Beispiel",
            ibanMasked: "LT21••••5518",
          },
          {
            remoteHolderName: "Max Beispiel",
            ibanMasked: "LT21••••5518",
          },
        ],
        syncedAt: "Abgeglichen 18.08.2026, 08:00",
      }),
    ).toBe("Max Beispiel · LT21••••5518 · Abgeglichen 18.08.2026, 08:00");
  });

  it("prefers attention over last-sync", () => {
    expect(
      formatBankAisIntegrationsRowMeta({
        connections: [
          { remoteHolderName: "Nina Beispiel", ibanMasked: "DE33••••3307" },
        ],
        attentionLabel: "Zugang erneuern",
        syncedAt: "Abgeglichen 18.08.2026, 08:00",
      }),
    ).toBe("Nina Beispiel · DE33••••3307 · Zugang erneuern");
  });
});

describe("summarizeBankAisAccountRemotes", () => {
  it("collapses same-IBAN twins so the hub mark stays a single link", () => {
    expect(
      summarizeBankAisAccountRemotes([
        {
          ibanMasked: "DE33••••3307",
          remoteKind: "cash",
          remoteHolderName: "Nina Beispiel",
          remoteDisplayName: "Girokonto",
        },
        {
          ibanMasked: "DE33••••3307",
          remoteKind: "cash",
          remoteHolderName: "Nina Beispiel",
          remoteDisplayName: "Girokonto",
        },
      ]),
    ).toEqual({ count: 1, labels: ["Girokonto"] });
  });

  it("keeps distinct products on one host", () => {
    expect(
      summarizeBankAisAccountRemotes([
        {
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
          remoteHolderName: "Nina Beispiel",
          remoteDisplayName: "Kontokorrent",
        },
        {
          ibanMasked: "DE35••••0043",
          remoteKind: "card",
          remoteHolderName: "Nina Beispiel",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toEqual({
      count: 2,
      labels: ["Kontokorrent", "Kreditkartenkonto"],
    });
  });
});

describe("collapseBankAisDisplayRemotes", () => {
  it("keeps one row when two remotes share IBAN, holder, and kind", () => {
    expect(
      collapseBankAisDisplayRemotes([
        {
          ibanMasked: "DE33••••3307",
          remoteKind: "cash" as const,
          remoteHolderName: "Nina Beispiel",
          remoteDisplayName: null,
        },
        {
          ibanMasked: "DE33••••3307",
          remoteKind: "cash" as const,
          remoteHolderName: "Nina Beispiel",
          remoteDisplayName: null,
        },
      ]),
    ).toHaveLength(1);
  });
});

describe("formatBankAisVendorGroupActionLabel", () => {
  it("keeps two same-brand consents distinct", () => {
    expect(
      formatBankAisVendorGroupActionLabel("Revolut", [
        { remoteHolderName: "Max Beispiel" },
      ]),
    ).toBe("Revolut · Max Beispiel");
    expect(
      formatBankAisVendorGroupActionLabel("Revolut", [
        { remoteHolderName: "Nina Beispiel" },
      ]),
    ).toBe("Revolut · Nina Beispiel");
  });
});

describe("bankAisVendorGroupNeedsRenew", () => {
  it("is true when any remote in the login needs attention", () => {
    const now = new Date("2026-08-13T12:00:00.000Z");
    expect(
      bankAisVendorGroupNeedsRenew(
        [row({ id: "ok" }), row({ id: "bad", status: "error" })],
        now,
      ),
    ).toBe(true);
    expect(
      bankAisVendorGroupAttentionKind(
        [row({ id: "ok" }), row({ id: "bad", status: "error" })],
        now,
      ),
    ).toBe("error");
    expect(bankAisVendorGroupNeedsRenew([row({ id: "ok" })], now)).toBe(false);
    expect(
      bankAisVendorGroupNeedsRenew(
        [
          row({
            id: "depot",
            remoteKind: "depot",
            lastError: bankAisDepotHolenLastError({
              rebuildFailed: false,
              unmapped: 0,
              mappedTxCount: 0,
              vendorHoldingCount: 2,
            }),
          }),
        ],
        now,
      ),
    ).toBe(false);
  });
});

describe("accountCanHostBankAis", () => {
  it("lists only the matching Westara type for each bank product", () => {
    expect(accountCanHostBankAis("bank_cash")).toBe(true);
    expect(accountCanHostBankAis("other")).toBe(true);
    expect(accountCanHostBankAis("btc_wallet")).toBe(false);
    expect(accountCanHostBankAis("bank_portfolio")).toBe(false);
    expect(accountCanHostBankAis("bank_portfolio", "depot")).toBe(true);
    expect(accountCanHostBankAis("bank_cash", "depot")).toBe(false);
    expect(accountCanHostBankAis("other", "loan")).toBe(true);
    expect(accountCanHostBankAis("bank_cash", "loan")).toBe(false);
    expect(accountCanHostBankAis("bank_cash", "cash")).toBe(true);
    expect(accountCanHostBankAis("other", "cash")).toBe(false);
    expect(accountCanHostBankAis("bank_cash", "card")).toBe(true);
    expect(accountCanHostBankAis("other", "card")).toBe(false);
  });

  it("filters assign-picker rows by remote kind", () => {
    const rows = [
      { id: "giro", accountType: "bank_cash" },
      { id: "depot", accountType: "bank_portfolio" },
      { id: "loan", accountType: "other" },
    ];
    expect(
      accountsForBankAisRemotePicker(rows, "cash").map((row) => row.id),
    ).toEqual(["giro"]);
    expect(
      accountsForBankAisRemotePicker(rows, "depot").map((row) => row.id),
    ).toEqual(["depot"]);
    expect(
      accountsForBankAisRemotePicker(rows, "loan").map((row) => row.id),
    ).toEqual(["loan"]);
  });
});

describe("bankAisTogglePrimaryConnectChoice", () => {
  it("lets Giro and Wertpapiere sit on together", () => {
    expect(
      bankAisTogglePrimaryConnectChoice(
        { wantCash: true, wantDepot: false },
        "depot",
        false,
      ),
    ).toEqual({ wantCash: true, wantDepot: true });
    expect(
      bankAisTogglePrimaryConnectChoice(
        { wantCash: true, wantDepot: true },
        "cash",
        false,
      ),
    ).toEqual({ wantCash: false, wantDepot: true });
    expect(
      bankAisTogglePrimaryConnectChoice(
        { wantCash: false, wantDepot: true },
        "depot",
        false,
      ),
    ).toEqual({ wantCash: false, wantDepot: true });
    expect(
      bankAisTogglePrimaryConnectChoice(
        { wantCash: true, wantDepot: false },
        "cash",
        true,
      ),
    ).toEqual({ wantCash: false, wantDepot: false });
  });
});

describe("resolveAisPreferredAccountMode", () => {
  it("attaches the first remote the pre-selected host can actually take", () => {
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "depot-1",
        preferredAccountType: "bank_portfolio",
        remoteKind: "depot",
      }),
    ).toBe("preferred");
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "depot-1",
        preferredAccountType: "bank_portfolio",
        remoteKind: "cash",
      }),
    ).toBe("defer");
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "depot-1",
        preferredAccountType: "bank_portfolio",
        remoteKind: "depot",
        preferredConsumed: true,
      }),
    ).toBe("defer");
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "cash-1",
        preferredAccountType: "bank_cash",
        remoteKind: "cash",
      }),
    ).toBe("preferred");
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "cash-1",
        preferredAccountType: "bank_cash",
        remoteKind: "savings",
      }),
    ).toBe("defer");
    expect(resolveAisPreferredAccountMode({ preferredAccountId: null })).toBe(
      "defer",
    );
  });

  it("still links a preferred unlabeled depot when AIS names the Inhaber", () => {
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "depot-1",
        preferredAccountType: "bank_portfolio",
        preferredOwner: null,
        remoteKind: "depot",
        holderName: "Nina Beispiel",
      }),
    ).toBe("preferred");
    expect(
      resolveAisPreferredAccountMode({
        preferredAccountId: "depot-1",
        preferredAccountType: "bank_portfolio",
        preferredOwner: "Max Beispiel",
        remoteKind: "depot",
        holderName: "Nina Beispiel",
      }),
    ).toBe("defer");
  });
});

describe("bankAisPreferredHostTakesRemote", () => {
  it("keeps Giro and depot on their own shells", () => {
    expect(bankAisPreferredHostTakesRemote("bank_portfolio", "depot")).toBe(
      true,
    );
    expect(bankAisPreferredHostTakesRemote("bank_portfolio", "cash")).toBe(
      false,
    );
    expect(bankAisPreferredHostTakesRemote("bank_cash", "cash")).toBe(true);
    expect(bankAisPreferredHostTakesRemote("bank_cash", "savings")).toBe(false);
    expect(bankAisPreferredHostTakesRemote("bank_cash", "depot")).toBe(false);
    expect(bankAisPreferredHostTakesRemote("bank_cash", "card")).toBe(true);
    expect(bankAisPreferredHostTakesRemote("loan", "loan")).toBe(true);
    expect(bankAisPreferredHostTakesRemote("membership", "membership")).toBe(
      true,
    );
    expect(bankAisPreferredHostTakesRemote("other", "membership")).toBe(true);
    expect(bankAisPreferredHostTakesRemote("bank_cash", "loan")).toBe(false);
  });
});

describe("BANK_AIS_SAFETY_HELP_HREF", () => {
  it("deep-links the live-connect safety FAQ", () => {
    expect(BANK_AIS_SAFETY_HELP_ITEM).toBe("security-open-banking");
    expect(BANK_AIS_SAFETY_HELP_HREF).toBe("/help?item=security-open-banking");
  });

  it("deep-links assign, fetch, and troubleshoot guides", () => {
    expect(BANK_AIS_ASSIGN_HELP_ITEM).toBe("ais-assign");
    expect(BANK_AIS_ASSIGN_HELP_HREF).toBe("/help?item=ais-assign");
    expect(BANK_AIS_FETCH_HELP_ITEM).toBe("ais-fetch");
    expect(BANK_AIS_FETCH_HELP_HREF).toBe("/help?item=ais-fetch");
    expect(BANK_AIS_ADD_MORE_HELP_ITEM).toBe("ais-add-more");
    expect(BANK_AIS_ADD_MORE_HELP_HREF).toBe("/help?item=ais-add-more");
    expect(BANK_AIS_CATEGORIES_HELP_ITEM).toBe("ais-categories");
    expect(BANK_AIS_CATEGORIES_HELP_HREF).toBe("/help?item=ais-categories");
    expect(BANK_AIS_DISCONNECT_HELP_ITEM).toBe("ais-disconnect");
    expect(BANK_AIS_DISCONNECT_HELP_HREF).toBe("/help?item=ais-disconnect");
    expect(BANK_AIS_TROUBLESHOOT_HELP_ITEM).toBe("ais-troubleshoot");
    expect(BANK_AIS_TROUBLESHOOT_HELP_HREF).toBe("/help?item=ais-troubleshoot");
  });
});

describe("BANK_AIS_PICKER_RENDER_CAP", () => {
  it("caps the connect list at 80 rows", () => {
    expect(BANK_AIS_PICKER_RENDER_CAP).toBe(80);
  });
});

describe("buildBankAisMapDraft", () => {
  it("skips extras once one remote already holds a cash row", () => {
    const draft = buildBankAisMapDraft([
      { id: "a", accountId: "acct-1" },
      { id: "b", accountId: null },
    ]);
    expect(draft.a).toEqual({ action: "link", accountId: "acct-1" });
    expect(draft.b).toEqual({ action: "skip", accountId: null });
  });
});

describe("buildBankAisMapDraftWithCash", () => {
  it("links an unmapped remote to existing cash by last4", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "a",
          accountId: null,
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
        },
        {
          id: "b",
          accountId: null,
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
        },
      ],
      [
        { id: "cash-0043", ibanLast4: "0043" },
        { id: "cash-0042", ibanLast4: "0042" },
      ],
    );
    expect(draft.a).toEqual({ action: "link", accountId: "cash-0043" });
    expect(draft.b).toEqual({ action: "link", accountId: "cash-0042" });
  });

  it("keeps a persisted Giro link when an unmapped twin is listed first", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "kontokorrent",
          accountId: null,
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "giro",
          accountId: "cash-0043",
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
          remoteDisplayName: "Girokonto",
        },
      ],
      [{ id: "cash-0043", name: "Giro", ibanLast4: "0043" }],
    );
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-0043" });
    expect(draft.kontokorrent).toEqual({ action: "skip", accountId: null });
  });

  it("skips a cash remote when the only last4 match is already taken", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "de06",
          accountId: null,
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
        },
        {
          id: "de17",
          accountId: null,
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
        },
      ],
      [{ id: "cash-0042", name: "Giro", ibanLast4: "0042" }],
    );
    expect(draft.de06).toEqual({ action: "link", accountId: "cash-0042" });
    expect(draft.de17).toEqual({ action: "skip", accountId: null });
    expect(
      bankAisMapTakenCashName({
        ibanMasked: "DE00••••0042",
        kind: "cash",
        cash: [{ id: "cash-0042", name: "Giro", ibanLast4: "0042" }],
        takenIds: bankAisMapTakenAccountIds(draft, "de17"),
      }),
    ).toBe("Giro");
  });

  it("keeps both persisted remotes on the same cash host", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "a",
          accountId: "cash-0042",
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
        },
        {
          id: "b",
          accountId: "cash-0042",
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
        },
      ],
      [{ id: "cash-0042", ibanLast4: "0042" }],
    );
    expect(draft.a).toEqual({ action: "link", accountId: "cash-0042" });
    expect(draft.b).toEqual({ action: "link", accountId: "cash-0042" });
  });

  it("keeps an official card and Giro that already share a cash host", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "card",
          accountId: "cash-1",
          ibanMasked: "DE06••••0042",
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
        {
          id: "giro",
          accountId: "cash-1",
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
      ],
      [
        {
          id: "cash-1",
          name: "Kontokorrent",
          ibanLast4: "0042",
          accountType: "bank_cash",
        },
      ],
    );
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-1" });
    expect(draft.card).toEqual({ action: "link", accountId: "cash-1" });
  });

  it("leaves link empty when several cash rows share the last4", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "remote",
          accountId: null,
          ibanMasked: "DE32••••0044",
          remoteKind: "cash",
        },
      ],
      [
        { id: "a", ibanLast4: "0044" },
        { id: "b", ibanLast4: "0044" },
        { id: "c", ibanLast4: "0044" },
      ],
    );
    expect(draft.remote).toEqual({ action: "link", accountId: null });
  });

  it("creates a Kreditkartenkonto instead of last4-gluing it onto Giro", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "giro",
          accountId: null,
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          accountId: null,
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ],
      [
        {
          id: "cash-1",
          name: "Kontokorrent",
          ibanLast4: "0042",
          accountType: "bank_cash",
        },
      ],
    );
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-1" });
    expect(draft.card).toEqual({ action: "create", accountId: null });
  });

  it("creates a card that is still persisted on the Giro row", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "giro",
          accountId: "cash-1",
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          accountId: "cash-1",
          ibanMasked: "DE06••••0042",
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ],
      [
        {
          id: "cash-1",
          name: "Kontokorrent",
          ibanLast4: "0042",
          accountType: "bank_cash",
        },
      ],
    );
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-1" });
    expect(draft.card).toEqual({ action: "create", accountId: null });
  });

  it("creates a savings remote instead of skipping the giro last4", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "giro",
          accountId: "cash-1",
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
        },
        {
          id: "save",
          accountId: null,
          ibanMasked: "DE52••••0043",
          remoteKind: "savings",
        },
      ],
      [{ id: "cash-1", ibanLast4: "0043" }],
    );
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-1" });
    expect(draft.save).toEqual({ action: "create", accountId: null });
  });

  it("does not pin a Giro onto an already-linked depot at the same bank", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "depot",
          accountId: "depot-1",
          ibanMasked: null,
          remoteKind: "depot",
        },
        {
          id: "giro",
          accountId: "depot-1",
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
        },
      ],
      [
        { id: "depot-1", accountType: "bank_portfolio" },
        { id: "cash-1", ibanLast4: "3000", accountType: "bank_cash" },
      ],
    );
    expect(draft.depot).toEqual({ action: "link", accountId: "depot-1" });
    expect(draft.giro).toEqual({ action: "create", accountId: null });
  });

  it("reconnects from a revoked AIS row at the same bank", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "live",
          accountId: null,
          ibanMasked: "DE06••••0042",
          remoteKind: "savings",
          remoteDisplayName: "Termineinlage",
          providerAccountId: "99",
          institutionId: "VR",
        },
      ],
      [{ id: "term-1", name: "Termineinlage", accountType: "bank_cash" }],
      {
        revoked: [
          {
            status: "revoked",
            accountId: "term-1",
            providerAccountId: "99",
            remoteKind: "savings",
            institutionId: "VR",
            updatedAt: "2026-08-01T00:00:00.000Z",
          },
        ],
      },
    );
    expect(draft.live).toEqual({ action: "link", accountId: "term-1" });
  });

  it("preselects Termineinlage when Giro shares the last 4", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "save",
          accountId: null,
          ibanMasked: "DE06••••0042",
          remoteKind: "savings",
          remoteDisplayName: "Termineinlage",
          remoteHolderName: "Max Beispiel",
        },
      ],
      [
        {
          id: "giro",
          name: "VR Bank Cash · MB · 0042",
          ibanLast4: "0042",
          accountType: "bank_cash",
          ownerLabel: "Max Beispiel",
        },
        {
          id: "term",
          name: "Termineinlage",
          ibanLast4: "0042",
          accountType: "bank_cash",
          ownerLabel: "Max Beispiel",
        },
      ],
    );
    expect(draft.save).toEqual({ action: "link", accountId: "term" });
  });

  it("links an unmapped SECURITY remote onto a unique unused depot", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "giro",
          accountId: "cash-1",
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
        },
        {
          id: "depot",
          accountId: null,
          ibanMasked: null,
          remoteKind: "depot",
          remoteDisplayName: "DirektDepot",
          remoteHolderName: "Nina Beispiel",
        },
      ],
      [
        { id: "cash-1", accountType: "bank_cash", ibanLast4: "0042" },
        {
          id: "depot-1",
          accountType: "bank_portfolio",
          ownerLabel: "Nina Beispiel",
        },
      ],
    );
    expect(draft.giro).toEqual({ action: "link", accountId: "cash-1" });
    expect(draft.depot).toEqual({ action: "link", accountId: "depot-1" });
  });

  it("creates an unmapped Giro after a depot login instead of skip", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "depot",
          accountId: "depot-1",
          remoteKind: "depot",
        },
        {
          id: "giro",
          accountId: null,
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
        },
      ],
      [{ id: "depot-1", accountType: "bank_portfolio" }],
    );
    expect(draft.giro).toEqual({ action: "create", accountId: null });
  });

  it("creates a named other-Inhaber remote instead of linking last4 cash", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "vollmacht",
          accountId: null,
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
          remoteHolderName: "Anna Berger",
        },
      ],
      [{ id: "cash-1", ibanLast4: "0043", ownerLabel: "Max Beispiel" }],
    );
    expect(draft.vollmacht).toEqual({ action: "create", accountId: null });
  });

  it("creates the actor's remotes as own when the feed majority is a Vollmacht spouse", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "max-giro",
          accountId: null,
          ibanMasked: "DE00••••0042",
          remoteKind: "cash",
          remoteHolderName: "Max Beispiel",
        },
        {
          id: "max-save",
          accountId: null,
          ibanMasked: "DE06••••1111",
          remoteKind: "savings",
          remoteHolderName: "Max Beispiel",
        },
        {
          id: "nina-giro",
          accountId: null,
          ibanMasked: "DE52••••0043",
          remoteKind: "cash",
          remoteHolderName: "Nina Beispiel",
        },
      ],
      [],
      { actorHolders: ["Nina Beispiel"] },
    );
    expect(draft["nina-giro"]).toEqual({ action: "create", accountId: null });
    expect(draft["max-giro"]).toEqual({ action: "create", accountId: null });
    expect(draft["max-save"]).toEqual({ action: "create", accountId: null });
  });

  it("skips a membership remote even when it is the only unmapped one", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "share",
          accountId: null,
          ibanMasked: null,
          remoteKind: "membership",
        },
      ],
      [],
    );
    expect(draft.share).toEqual({ action: "skip", accountId: null });
  });

  it("pins the clicked Manual row onto a matching unmatched remote", () => {
    expect(
      bankAisPreferredMapRemoteId({
        remotes: [
          { id: "depot", accountId: "depot-1", remoteKind: "depot" },
          { id: "card", accountId: null, remoteKind: "card" },
        ],
        cash: [
          { id: "depot-1", accountType: "bank_portfolio" },
          { id: "card-1", accountType: "bank_cash" },
        ],
        preferredAccountId: "card-1",
      }),
    ).toBe("card");
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "depot",
          accountId: "depot-1",
          remoteKind: "depot",
        },
        {
          id: "card",
          accountId: null,
          remoteKind: "card",
        },
      ],
      [
        { id: "depot-1", accountType: "bank_portfolio" },
        { id: "card-1", accountType: "bank_cash" },
      ],
      { preferredAccountId: "card-1" },
    );
    expect(draft.depot).toEqual({ action: "link", accountId: "depot-1" });
    expect(draft.card).toEqual({ action: "link", accountId: "card-1" });
  });
});

describe("resolveUnmappedBankAisMapDraft", () => {
  it("skips when the only last4 cash is already taken", () => {
    expect(
      resolveUnmappedBankAisMapDraft({
        ibanMasked: "DE00••••0042",
        kind: "cash",
        cash: [{ id: "cash-0042", ibanLast4: "0042" }],
        takenIds: new Set(["cash-0042"]),
        householdAlreadyLinked: true,
      }),
    ).toEqual({ action: "skip", accountId: null });
  });

  it("does not auto-pick among several last4 twins", () => {
    expect(
      resolveUnmappedBankAisMapDraft({
        ibanMasked: "DE32••••0044",
        kind: "cash",
        cash: [
          { id: "a", ibanLast4: "0044" },
          { id: "b", ibanLast4: "0044" },
          { id: "c", ibanLast4: "0044" },
        ],
        takenIds: new Set(),
        householdAlreadyLinked: false,
      }),
    ).toEqual({ action: "link", accountId: null });
  });
});

describe("bankAisMapShouldSuggestMerge", () => {
  it("suggests merge when several cash rows share one full IBAN", () => {
    expect(
      bankAisMapShouldSuggestMerge(
        [
          { iban: "DE89370400440532013000" },
          { iban: "DE89 3704 0044 0532 0130 00" },
          { iban: null },
        ],
        "cash",
      ),
    ).toBe(true);
  });

  it("does not suggest merge for savings or card remotes", () => {
    expect(
      bankAisMapShouldSuggestMerge(
        [
          { iban: "DE89370400440532013000" },
          { iban: "DE89 3704 0044 0532 0130 00" },
        ],
        "savings",
      ),
    ).toBe(false);
  });

  it("does not suggest merge when last4 matches but full IBANs differ", () => {
    expect(
      bankAisMapShouldSuggestMerge([
        { iban: "DE06111111110000000042" },
        { iban: "DE00222222220000000042" },
      ]),
    ).toBe(false);
  });

  it("does not suggest merge when only the last 4 are known", () => {
    expect(
      bankAisMapShouldSuggestMerge([
        { iban: null },
        { iban: null },
        { iban: "DE52••••0042" },
      ]),
    ).toBe(false);
    expect(
      bankAisMapShouldSuggestMerge([
        { iban: "DE89370400440532013000" },
        { iban: null },
        { iban: null },
      ]),
    ).toBe(false);
  });
});

describe("bankAisMapTakenByIban", () => {
  it("names the other remote already using this cash row", () => {
    expect(
      bankAisMapTakenByIban({
        accountId: "cash-0042",
        exceptRowId: "de17",
        draft: {
          de06: { action: "link", accountId: "cash-0042" },
          de17: { action: "link", accountId: null },
        },
        remotes: [
          { id: "de06", ibanMasked: "DE06••••0042" },
          { id: "de17", ibanMasked: "DE00••••0042" },
        ],
      }),
    ).toBe("DE06••••0042");
  });
});

describe("bankAisActualsHref", () => {
  it("opens Actuals for the year", () => {
    expect(bankAisActualsHref()).toBe("/budget/spend?month=all");
  });
});

describe("bankAisRulesSuggestIdsFromEvent", () => {
  it("reads transaction ids from the custom event", () => {
    const event = new CustomEvent("captain:bank-ais-rules-suggest", {
      detail: { transactionIds: [" a ", "", 1, "b"] },
    });
    expect(bankAisRulesSuggestIdsFromEvent(event)).toEqual(["a", "b"]);
  });
});

describe("findAisDuplicateCashSibling", () => {
  // Synthetic test IBAN (L-33).
  const GIRO = "DE89370400440532013000";
  it("finds the other cash row with the same full IBAN", () => {
    expect(
      findAisDuplicateCashSibling({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", name: "VR Bank Cash", iban: GIRO, ibanLast4: "3000" },
          { id: "twin", name: "VR Bank · 3000", iban: GIRO, ibanLast4: "3000" },
        ],
      }),
    ).toEqual({ id: "twin", name: "VR Bank · 3000" });
  });

  it("does not offer a merge on a shared last-4 alone", () => {
    expect(
      findAisDuplicateCashSibling({
        accountId: "keep",
        ibanLast4: "0043",
        cash: [
          { id: "keep", name: "A", ibanLast4: "0043" },
          { id: "twin", name: "B", ibanLast4: "0043" },
        ],
      }),
    ).toBeNull();
  });

  it("never offers sub-products of one bank login for the Giro merge", () => {
    const login = [{ remoteKind: "cash", vendorKey: "new" }];
    expect(
      findAisDuplicateCashSiblings({
        accountId: "old-giro",
        iban: GIRO,
        cash: [
          {
            id: "old-giro",
            name: "Kontokorrent · 3000",
            iban: GIRO,
            aisLinks: [{ remoteKind: "cash", vendorKey: "old" }],
          },
          { id: "new-giro", name: "Kontokorrent", iban: GIRO, aisLinks: login },
          {
            id: "new-spar",
            name: "Sparkonto",
            iban: GIRO,
            aisLinks: [{ remoteKind: "savings", vendorKey: "new" }],
          },
          {
            id: "new-card",
            name: "Kreditkartenkonto",
            iban: GIRO,
            aisLinks: [{ remoteKind: "card", vendorKey: "new" }],
          },
        ],
      }),
    ).toEqual([{ id: "new-giro", name: "Kontokorrent" }]);
  });

  it("hides unique merge when two other cash rows share the IBAN", () => {
    expect(
      findAisDuplicateCashSibling({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", name: "A", iban: GIRO },
          { id: "b", name: "B", iban: GIRO },
          { id: "c", name: "C", iban: GIRO },
        ],
      }),
    ).toBeNull();
  });

  it("lists every full-IBAN twin for the N-way picker", () => {
    expect(
      findAisDuplicateCashSiblings({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", name: "A", iban: GIRO },
          { id: "b", name: "B", iban: GIRO },
          { id: "c", name: "C", iban: GIRO },
        ],
      }),
    ).toEqual([
      { id: "b", name: "B" },
      { id: "c", name: "C" },
    ]);
  });

  it("formats merge-row meta as a mid-dot list", () => {
    expect(
      formatBankAisMergeRowMeta({
        thisAccount: true,
        hasBankLink: true,
        actualsCount: 12,
        activityCount: 0,
        labels: {
          thisAccount: "This account",
          bank: "Bank linked",
          actuals: (n) => `${n} Actuals`,
          activity: (n) => `${n} Activity`,
          empty: "Empty",
        },
      }),
    ).toBe("This account · Bank linked · 12 Actuals");
  });

  it("hides merge when full IBANs disagree", () => {
    expect(
      findAisDuplicateCashSibling({
        accountId: "keep",
        iban: "DE89370400440532011100",
        ibanLast4: "1100",
        cash: [
          {
            id: "keep",
            name: "N26",
            iban: "DE89370400440532011100",
            ibanLast4: "1100",
          },
          {
            id: "sparkasse",
            name: "Sparkasse",
            iban: "DE52123456780000001100",
            ibanLast4: "1100",
          },
        ],
      }),
    ).toBeNull();
  });

  it("hides merge when native currencies disagree", () => {
    expect(
      findAisDuplicateCashSibling({
        accountId: "keep",
        iban: GIRO,
        currency: "EUR",
        cash: [
          {
            id: "keep",
            name: "EUR Giro",
            iban: GIRO,
            nativeCurrency: "EUR",
          },
          {
            id: "chf",
            name: "CHF Giro",
            iban: GIRO,
            nativeCurrency: "CHF",
          },
        ],
      }),
    ).toBeNull();
  });
});

describe("firstFreeBankAisCashId", () => {
  it("does not auto-pick a cash row already held by another remote", () => {
    expect(
      firstFreeBankAisCashId(
        [{ id: "acct-1" }, { id: "acct-2" }],
        {
          a: { action: "link", accountId: "acct-1" },
          b: { action: "skip", accountId: null },
        },
        "b",
      ),
    ).toBe("acct-2");
    expect(
      firstFreeBankAisCashId(
        [{ id: "acct-1" }],
        { a: { action: "link", accountId: "acct-1" } },
        "b",
      ),
    ).toBeNull();
  });
});

describe("defaultBankAisMapAction", () => {
  it("keeps an existing link and skips extras when one row is already mapped", () => {
    expect(
      defaultBankAisMapAction({
        accountId: "acct-1",
        householdAlreadyLinked: true,
      }),
    ).toBe("link");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: true,
      }),
    ).toBe("skip");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: false,
      }),
    ).toBe("create");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: true,
        kind: "savings",
      }),
    ).toBe("create");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: true,
        kind: "card",
      }),
    ).toBe("create");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: true,
        kind: "depot",
      }),
    ).toBe("create");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: true,
        kind: "loan",
      }),
    ).toBe("create");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: false,
        kind: "membership",
      }),
    ).toBe("skip");
    expect(
      defaultBankAisMapAction({
        accountId: null,
        householdAlreadyLinked: false,
        kind: "unknown",
        otherHolder: true,
      }),
    ).toBe("skip");
  });
});

describe("bankAisMapKindRank", () => {
  it("orders Giro, Sparen, Karte, Depot, Bauspar, Kredit, Mitgliedschaft, Unklar", () => {
    expect(
      (
        [
          "unknown",
          "membership",
          "loan",
          "bausparen",
          "depot",
          "card",
          "savings",
          "cash",
        ] as const
      ).map(bankAisMapKindRank),
    ).toEqual([7, 6, 5, 4, 3, 2, 1, 0]);
    expect(bankAisMapKindRank(null)).toBe(7);
  });
});

describe("bankAisCardPlasticSkipIds", () => {
  it("skips the plastic when the billing account is on the same holder", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "bill",
          accountId: null,
          remoteKind: "card",
          remoteProductCode: "KREDITKARTENKONTO",
          remoteDisplayName: "Kartenkonto",
          ibanMasked: "DE89••••1234",
          remoteHolderName: "Ada Lovelace",
        },
        {
          id: "plastic",
          accountId: null,
          remoteKind: "card",
          remoteProductCode: "KREDITKARTE",
          remoteDisplayName: "Visa Gold",
          remoteHolderName: "Ada Lovelace",
        },
      ],
      [],
    );
    expect(draft.bill).toEqual({ action: "create", accountId: null });
    expect(draft.plastic).toEqual({ action: "skip", accountId: null });
  });

  it("keeps two credit cards that both have an IBAN", () => {
    const ids = bankAisCardPlasticSkipIds([
      {
        id: "a",
        remoteKind: "card",
        remoteProductCode: "KREDITKARTE",
        ibanMasked: "DE11••••1111",
        remoteHolderName: "Ada",
      },
      {
        id: "b",
        remoteKind: "card",
        remoteProductCode: "KREDITKARTE",
        ibanMasked: "DE22••••2222",
        remoteHolderName: "Ada",
      },
    ]);
    expect([...ids]).toEqual([]);
  });

  it("does not skip when neither card has an IBAN", () => {
    const ids = bankAisCardPlasticSkipIds([
      {
        id: "a",
        remoteKind: "card",
        remoteProductCode: "KREDITKARTE",
        remoteHolderName: "Ada",
      },
      {
        id: "b",
        remoteKind: "card",
        remoteProductCode: "KREDITKARTE",
        remoteHolderName: "Ada",
      },
    ]);
    expect([...ids]).toEqual([]);
  });

  it("leaves a debit card named on SONSTIGEKARTE as cash", () => {
    const draft = buildBankAisMapDraftWithCash(
      [
        {
          id: "debit",
          accountId: null,
          remoteKind: "unknown",
          remoteProductCode: "SONSTIGEKARTE",
          remoteDisplayName: "Visa Debit",
          remoteHolderName: "Ada",
        },
      ],
      [],
    );
    expect(draft.debit?.action).toBe("create");
  });
});

describe("bankAisConnectionForAccount", () => {
  it("finds the row for a Captain account", () => {
    const rows = [
      row({ id: "a", accountId: "acct-1" }),
      row({ id: "b", accountId: "acct-2" }),
    ];
    expect(bankAisConnectionForAccount(rows, "acct-2")?.id).toBe("b");
    expect(bankAisConnectionForAccount(rows, "missing")).toBeNull();
  });

  it("prefers a live link over a leftover pending renew", () => {
    const rows = [
      row({ id: "pending", accountId: "acct-1", status: "pending" }),
      row({ id: "live", accountId: "acct-1", status: "linked" }),
    ];
    expect(bankAisConnectionForAccount(rows, "acct-1")?.id).toBe("live");
    expect(
      bankAisConnectionsForAccount(rows, "acct-1").map((item) => item.id),
    ).toEqual(["live", "pending"]);
  });
});

describe("bank AIS requisition ref", () => {
  const connectionId = "2c1f4d5e-8a7b-4c3d-9e0f-1a2b3c4d5e6f";

  it("round-trips connection id and return surface", () => {
    const ref = buildBankAisRequisitionRef({
      connectionId,
      returnTo: "actuals",
    });
    expect(parseBankAisRequisitionRef(ref)).toEqual({
      connectionId,
      returnTo: "actuals",
    });
  });

  it("ignores foreign refs", () => {
    expect(parseBankAisRequisitionRef("vendor-abc")).toEqual({
      connectionId: null,
      returnTo: "integrations",
    });
  });

  it("stamps ref onto the callback URL", () => {
    const href = withBankAisCallbackRef(
      "https://app.westara.io/api/bank-ais/callback",
      {
        connectionId,
        returnTo: "accounts",
      },
    );
    expect(href).toContain("ref=captain.");
    expect(
      parseBankAisRequisitionRef(new URL(href).searchParams.get("ref")),
    ).toEqual({
      connectionId,
      returnTo: "accounts",
    });
  });
});

describe("buildBankAisActualsWhisper", () => {
  const now = new Date("2026-08-13T12:00:00.000Z");

  it("hides when nothing is live", () => {
    expect(
      buildBankAisActualsWhisper(
        [
          row({ id: "p", status: "pending" }),
          row({ id: "r", status: "revoked" }),
        ],
        now,
      ),
    ).toBeNull();
  });

  it("disables Holen when that provider is not in syncProviders", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "live",
          accountId: "cash-1",
          provider: "finapi",
          institutionName: "Sparkasse",
          lastSyncedAt: "2026-08-12T06:12:00.000Z",
        }),
      ],
      now,
      ["banksapi"],
    );
    expect(whisper).toMatchObject({
      bankLabel: "Sparkasse",
      canSync: false,
      connectionIds: [],
    });
  });

  it("names a single live bank and prefers syncable", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "live",
          accountId: "cash-1",
          institutionName: "Sparkasse",
          lastSyncedAt: "2026-08-12T06:12:00.000Z",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankLabel: "Sparkasse",
      bankCount: 1,
      canSync: true,
      connectionId: "live",
      connectionIds: ["live"],
    });
  });

  it("counts live bank logins, not remotes on the same login", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "giro",
          accountId: "cash-giro",
          institutionName: "Sparkasse",
          lastSyncedAt: "2026-08-12T06:12:00.000Z",
        }),
        row({
          id: "tagesgeld",
          accountId: "cash-save",
          institutionName: "Sparkasse",
          lastSyncedAt: "2026-08-11T06:12:00.000Z",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankLabel: "Sparkasse",
      bankCount: 1,
      canSync: true,
      connectionIds: ["giro", "tagesgeld"],
    });
  });

  it("counts two consents at the same brand as two banks", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "rev-de",
          accountId: "cash-de",
          vendorConnectionId: "3000005",
          requisitionId: "3000005",
          institutionId: "280703",
          institutionName: "Revolut",
          remoteHolderName: "Nina Beispiel",
        }),
        row({
          id: "rev-lt",
          accountId: "cash-lt",
          vendorConnectionId: "3000003",
          requisitionId: "3000003",
          institutionId: "280026",
          institutionName: "Revolut",
          remoteHolderName: "Max Beispiel",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankLabel: null,
      bankCount: 2,
      connectionIds: ["rev-de", "rev-lt"],
    });
  });

  it("fetches every mapped remote, not only the newest", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "old",
          accountId: "cash-old",
          lastSyncedAt: "2026-08-01T06:00:00.000Z",
        }),
        row({
          id: "new",
          accountId: "cash-new",
          lastSyncedAt: "2026-08-12T06:12:00.000Z",
        }),
        row({
          id: "open",
          accountId: null,
          lastSyncedAt: "2026-08-12T08:00:00.000Z",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: true,
      connectionId: "old",
      connectionIds: ["old", "new"],
    });
  });

  it("hides Istwerte holen until remotes are assigned", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "open",
          accountId: null,
          lastSyncedAt: "2026-08-12T06:12:00.000Z",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: false,
      connectionId: null,
      connectionIds: [],
    });
  });

  it("ignores depot remotes on the Actuals line", () => {
    const whisper = buildBankAisActualsWhisper(
      [
        row({
          id: "giro",
          accountId: "cash-1",
          remoteKind: "cash",
        }),
        row({
          id: "depot",
          accountId: "depot-1",
          remoteKind: "depot",
          lastSyncedAt: "2026-08-12T09:00:00.000Z",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: true,
      connectionIds: ["giro"],
    });
  });

  it("hides when only securities are linked", () => {
    expect(
      buildBankAisActualsWhisper(
        [
          row({
            id: "depot",
            accountId: "depot-1",
            remoteKind: "depot",
          }),
        ],
        now,
      ),
    ).toBeNull();
  });
});

describe("buildBankAisLogbookWhisper", () => {
  const now = new Date("2026-08-13T12:00:00.000Z");

  it("hides when only cash is linked", () => {
    expect(
      buildBankAisLogbookWhisper(
        [
          row({
            id: "giro",
            accountId: "cash-1",
            remoteKind: "cash",
          }),
        ],
        now,
      ),
    ).toBeNull();
  });

  it("syncs only mapped depot remotes", () => {
    const whisper = buildBankAisLogbookWhisper(
      [
        row({
          id: "giro",
          accountId: "cash-1",
          remoteKind: "cash",
        }),
        row({
          id: "depot",
          accountId: "depot-1",
          remoteKind: "depot",
          lastSyncedAt: null,
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: true,
      connectionIds: ["depot"],
    });
  });

  it("keeps mapped VR depots when last Holen stored a positions-only tape note", () => {
    const tapeError = bankAisDepotHolenLastError({
      rebuildFailed: false,
      unmapped: 0,
      mappedTxCount: 0,
      vendorRowCount: 2,
      vendorHoldingCount: 2,
    });
    const whisper = buildBankAisLogbookWhisper(
      [
        row({
          id: "vr-mb",
          accountId: "depot-mb",
          remoteKind: "depot",
          institutionId: "VR_MUSTERSTADT",
          institutionName: "VR Bank",
          remoteHolderName: "Max Beispiel",
          lastError: tapeError,
        }),
        row({
          id: "vr-nb",
          accountId: "depot-nb",
          remoteKind: "depot",
          institutionId: "VR_MUSTERSTADT",
          institutionName: "VR Bank",
          remoteHolderName: "Nina Beispiel",
          vendorConnectionId: "3000005",
          requisitionId: "3000005",
          lastError: tapeError,
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 2,
      canSync: true,
      connectionIds: ["vr-mb", "vr-nb"],
    });
  });

  it("hides a broken consent, not a tape note", () => {
    expect(
      buildBankAisLogbookWhisper(
        [
          row({
            id: "dead",
            accountId: "depot-1",
            remoteKind: "depot",
            status: "error",
            lastError: "Consent expired — reconnect your bank",
          }),
        ],
        now,
      ),
    ).toBeNull();
  });
});

describe("buildBankAisAccountsWhisper", () => {
  const now = new Date("2026-08-13T12:00:00.000Z");

  it("hides when nothing is live", () => {
    expect(
      buildBankAisAccountsWhisper(
        [
          row({ id: "p", status: "pending" }),
          row({ id: "r", status: "revoked" }),
        ],
        now,
      ),
    ).toBeNull();
  });

  it("fetches mapped cash and depot remotes together", () => {
    const whisper = buildBankAisAccountsWhisper(
      [
        row({
          id: "giro",
          accountId: "cash-1",
          remoteKind: "cash",
        }),
        row({
          id: "depot",
          accountId: "depot-1",
          remoteKind: "depot",
          lastSyncedAt: null,
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: true,
      connectionIds: ["giro", "depot"],
    });
  });

  it("shows a depot-only feed", () => {
    const whisper = buildBankAisAccountsWhisper(
      [
        row({
          id: "depot",
          accountId: "depot-1",
          remoteKind: "depot",
          lastSyncedAt: null,
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: true,
      connectionIds: ["depot"],
    });
  });

  it("hides Holen until remotes are assigned", () => {
    const whisper = buildBankAisAccountsWhisper(
      [
        row({
          id: "open",
          accountId: null,
          lastSyncedAt: "2026-08-12T06:12:00.000Z",
        }),
      ],
      now,
    );
    expect(whisper).toMatchObject({
      bankCount: 1,
      canSync: false,
      connectionId: null,
      connectionIds: [],
    });
  });
});

describe("accountsHeaderChipSkipsRefresh", () => {
  it("drops the chip refresh only when Konten gold Holen is the action", () => {
    expect(
      accountsHeaderChipSkipsRefresh({
        surface: "accounts",
        phase: "sync",
        bankCanSync: true,
        goldConnect: true,
      }),
    ).toBe(true);
    expect(
      accountsHeaderChipSkipsRefresh({
        surface: "accounts",
        phase: "sync",
        bankCanSync: true,
        goldConnect: false,
      }),
    ).toBe(false);
    expect(
      accountsHeaderChipSkipsRefresh({
        surface: "accounts",
        phase: "connect",
        bankCanSync: false,
        goldConnect: true,
      }),
    ).toBe(false);
    expect(
      accountsHeaderChipSkipsRefresh({
        surface: "actuals",
        phase: "sync",
        bankCanSync: true,
        goldConnect: true,
      }),
    ).toBe(false);
  });
});

describe("bankAisSyncCtaTone", () => {
  it("picks bookings, depot, or mixed bank labels", () => {
    expect(bankAisSyncCtaTone({ cashIds: ["giro"], depotIds: [] })).toBe(
      "actuals",
    );
    expect(bankAisSyncCtaTone({ cashIds: [], depotIds: ["depot"] })).toBe(
      "depot",
    );
    expect(bankAisSyncCtaTone({ cashIds: ["giro"], depotIds: ["depot"] })).toBe(
      "bank",
    );
  });
});

describe("bankAisConnectRescueSource", () => {
  it("attributes setup and integrations pickers", () => {
    expect(bankAisConnectRescueSource("setup")).toBe("setup_open_banking");
    expect(bankAisConnectRescueSource("actuals")).toBe("setup_open_banking");
    expect(bankAisConnectRescueSource("integrations")).toBe(
      "integrations_open_banking",
    );
  });
});

describe("pickBankAisFirstRunConnection", () => {
  it("returns null when there is no live login", () => {
    expect(pickBankAisFirstRunConnection([])).toBeNull();
  });

  it("prefers assign, then first cash fetch, then a pending login", () => {
    expect(
      pickBankAisFirstRunConnection([
        row({
          id: "mapped",
          accountId: "cash-1",
          lastSyncedAt: null,
          requisitionId: "req-1",
        }),
        row({
          id: "open",
          accountId: null,
          lastSyncedAt: null,
          requisitionId: "req-1",
          providerAccountId: "acc-2",
        }),
      ])?.id,
    ).toBe("open");
    expect(
      pickBankAisFirstRunConnection([
        row({
          id: "s1",
          accountId: "cash-1",
          lastSyncedAt: null,
        }),
      ])?.id,
    ).toBe("s1");
    expect(
      pickBankAisFirstRunConnection([
        row({
          id: "p1",
          status: "pending",
          accountId: null,
          lastSyncedAt: null,
        }),
      ])?.id,
    ).toBe("p1");
  });
});

describe("bankAisSyncToastDescription", () => {
  const lines = {
    grokLine: "Grok placed the new bookings",
    integrityBalanced: "Statement check balanced",
    integrityGap: "Statement check needs a look",
  };

  it("stays quiet unless the statement check needs a look", () => {
    expect(
      bankAisSyncToastDescription({
        created: 4,
        categorizeSource: "grok",
        integrityStatus: "balanced",
        ...lines,
      }),
    ).toBeUndefined();
    expect(
      bankAisSyncToastDescription({
        created: 4,
        categorizeSource: "local",
        ...lines,
      }),
    ).toBeUndefined();
    expect(
      bankAisSyncToastDescription({
        created: 4,
        integrityStatus: "gap",
        ...lines,
      }),
    ).toBe("Statement check needs a look");
  });
});

describe("bankAisConsentRefreshMissingScopes", () => {
  it("rejects a confirmed sign-in that names no account type", () => {
    expect(bankAisConsentRefreshMissingScopes({ consentRefresh: true })).toBe(
      true,
    );
    expect(
      bankAisConsentRefreshMissingScopes({
        consentRefresh: true,
        scopes: ["card"],
      }),
    ).toBe(false);
    expect(
      bankAisConsentRefreshMissingScopes({ consentRefresh: false, scopes: [] }),
    ).toBe(false);
  });
});

describe("bankAisAddedScopeSplit", () => {
  it("toasts only the types that arrived", () => {
    expect(
      bankAisAddedScopeSplit({
        requested: ["card", "depot"],
        absentScopes: ["depot"],
      }),
    ).toEqual({ connected: ["card"], absent: ["depot"] });
    expect(
      bankAisAddedScopeSplit({
        requested: ["card"],
        unavailable: true,
      }),
    ).toEqual({ connected: [], absent: ["card"] });
    expect(
      bankAisAddedScopeSplit({
        requested: ["cash"],
      }),
    ).toEqual({ connected: ["cash"], absent: [] });
  });
});

describe("bankAisHolenLocksVendorGroup", () => {
  it("locks only the login whose accounts are fetching", () => {
    expect(bankAisHolenLocksVendorGroup(["a"], ["b"])).toBe(false);
    expect(bankAisHolenLocksVendorGroup(["a", "c"], ["c", "d"])).toBe(true);
    expect(bankAisHolenLocksVendorGroup([], ["a"])).toBe(false);
  });
});

describe("bankAisHolenUsesPositionsToast", () => {
  it("qualifies Holen whenever the SECURITY tape is incomplete", () => {
    expect(
      bankAisHolenUsesPositionsToast({
        depotTape: "positions_filled",
        createdActuals: 0,
      }),
    ).toBe(true);
    expect(
      bankAisHolenUsesPositionsToast({
        depotTape: "positions_only",
        createdActuals: 3,
      }),
    ).toBe(true);
    expect(
      bankAisHolenUsesPositionsToast({
        depotTape: "rebuild_failed",
        createdActuals: 0,
      }),
    ).toBe(false);
  });
});

describe("buildBankAisSyncToastTitle", () => {
  const copy = {
    actuals: (n: number) => `${n} bookings in Actuals`,
    actualsAccount: (n: number, account: string) =>
      `${n} bookings in Actuals · ${account}`,
    logbook: (n: number) => `${n} in Activity`,
    logbookAccount: (n: number, account: string) =>
      `${n} in Activity · ${account}`,
    mixed: (a: number, l: number) => `${a} in Actuals · ${l} in Activity`,
    current: "Up to date",
    currentAccounts: (a: number) => `Up to date · ${a} accounts`,
    failedSuffix: (f: number) => ` · ${f} failed`,
    failedOnly: (f: number) => `${f} failed`,
    alreadyOn: (account: string) => `Already on ${account}`,
  };

  it("names Actuals vs Logbook and the host when every new row is on one account", () => {
    expect(
      buildBankAisSyncToastTitle(
        {
          createdActuals: 3,
          createdLogbook: 0,
          accounts: 1,
          failed: 0,
          hostAccountName: "MB · VR Bank Cash · 0042",
        },
        copy,
      ),
    ).toBe("3 bookings in Actuals · MB · VR Bank Cash · 0042");
    expect(
      buildBankAisSyncToastTitle(
        {
          createdActuals: 0,
          createdLogbook: 1,
          accounts: 1,
          failed: 0,
          hostAccountName: "MB · VR Portfolio",
        },
        copy,
      ),
    ).toBe("1 in Activity · MB · VR Portfolio");
    expect(
      buildBankAisSyncToastTitle(
        { createdActuals: 12, createdLogbook: 0, accounts: 8, failed: 0 },
        copy,
      ),
    ).toBe("12 bookings in Actuals");
  });

  it("splits mixed Istwerte and Logbook without listing hosts", () => {
    expect(
      buildBankAisSyncToastTitle(
        {
          createdActuals: 3,
          createdLogbook: 1,
          accounts: 15,
          failed: 0,
          hostAccountName: "MB · VR Portfolio",
        },
        copy,
      ),
    ).toBe("3 in Actuals · 1 in Activity");
  });

  it("stays quiet when everything was already in Actuals", () => {
    expect(
      buildBankAisSyncToastTitle({ created: 0, accounts: 8, failed: 0 }, copy),
    ).toBe("Up to date · 8 accounts");
    expect(
      buildBankAisSyncToastTitle({ created: 0, accounts: 1, failed: 0 }, copy),
    ).toBe("Up to date");
  });

  it("names the sibling host when Holen skipped a leftover twin", () => {
    expect(
      buildBankAisSyncToastTitle(
        {
          created: 0,
          accounts: 3,
          failed: 0,
          alreadyOnAccountName: "Giro Nina",
        },
        copy,
      ),
    ).toBe("Already on Giro Nina");
  });

  it("appends a fail count without skip noise", () => {
    expect(
      buildBankAisSyncToastTitle(
        { createdActuals: 12, createdLogbook: 0, accounts: 7, failed: 1 },
        copy,
      ),
    ).toBe("12 bookings in Actuals · 1 failed");
    expect(
      buildBankAisSyncToastTitle(
        { createdActuals: 3, createdLogbook: 1, accounts: 15, failed: 2 },
        copy,
      ),
    ).toBe("3 in Actuals · 1 in Activity · 2 failed");
    expect(
      buildBankAisSyncToastTitle({ created: 0, accounts: 0, failed: 2 }, copy),
    ).toBe("2 failed");
  });
});

describe("defaultBankAisCountryFromLocale", () => {
  it("follows every product locale’s format region and leaves funnel leftovers on DE", () => {
    expect(defaultBankAisCountryFromLocale("de")).toBe("DE");
    expect(defaultBankAisCountryFromLocale("en")).toBe("DE");
    expect(defaultBankAisCountryFromLocale("en-US")).toBe("DE");
    expect(defaultBankAisCountryFromLocale("es")).toBe("ES");
    expect(defaultBankAisCountryFromLocale("es-ES")).toBe("ES");
    expect(defaultBankAisCountryFromLocale("fr")).toBe("FR");
    expect(defaultBankAisCountryFromLocale("fr-FR")).toBe("FR");
    expect(defaultBankAisCountryFromLocale("el")).toBe("GR");
    expect(defaultBankAisCountryFromLocale("el-GR")).toBe("GR");
    expect(defaultBankAisCountryFromLocale("ru")).toBe("DE");
    expect(defaultBankAisCountryFromLocale("it")).toBe("IT");
    expect(defaultBankAisCountryFromLocale("it-IT")).toBe("IT");
    expect(defaultBankAisCountryFromLocale("pt")).toBe("PT");
    expect(defaultBankAisCountryFromLocale("pt-PT")).toBe("PT");
    expect(defaultBankAisCountryFromLocale("da")).toBe("DK");
    expect(defaultBankAisCountryFromLocale("da-DK")).toBe("DK");
    expect(defaultBankAisCountryFromLocale("nl")).toBe("NL");
    expect(defaultBankAisCountryFromLocale("nl-NL")).toBe("NL");
    expect(defaultBankAisCountryFromLocale("pl")).toBe("PL");
    expect(defaultBankAisCountryFromLocale("pl-PL")).toBe("PL");
    expect(defaultBankAisCountryFromLocale("sv")).toBe("DE");
  });
});

describe("bankAisGroupSearchQuery", () => {
  it("strips the country suffix and special-cases VR", () => {
    expect(bankAisGroupSearchQuery("Sparkasse (DE)")).toBe("Sparkasse");
    expect(bankAisGroupSearchQuery("DKB (DE)")).toBe("DKB");
    expect(bankAisGroupSearchQuery("Volks- und Raiffeisenbanken (DE)")).toBe(
      "Volksbank",
    );
  });
});

describe("bankAisCountryFromGroupName", () => {
  it("reads the trailing country and treats XX as missing", () => {
    expect(bankAisCountryFromGroupName("Sparkasse (DE)")).toBe("DE");
    expect(bankAisCountryFromGroupName("Alpha Bank (GR)")).toBe("GR");
    expect(bankAisCountryFromGroupName("Revolut")).toBeNull();
    expect(bankAisCountryFromGroupName("PayPal (XX)")).toBeNull();
  });
});

describe("mixBankAisVariety", () => {
  function inst(
    id: string,
    name: string,
    countries: string[] = [],
  ): Parameters<typeof mixBankAisVariety>[0][number] {
    return {
      id,
      name,
      bic: null,
      blz: null,
      city: null,
      logo: null,
      countries,
      transactionTotalDays: null,
    };
  }

  it("keeps DE + unlocated for a DE home and drops other countries", () => {
    const mixed = mixBankAisVariety(
      [
        inst("de-1", "Sparkasse (DE)"),
        inst("fr-1", "Crédit Agricole (FR)"),
        inst("intl-1", "Revolut"),
        inst("de-2", "DKB (DE)"),
      ],
      { homeCountry: "DE" },
    );
    expect(mixed.map((row) => row.id)).toEqual(["de-1", "de-2", "intl-1"]);
    expect(
      bankAisVarietyBucket(inst("fr-1", "Crédit Agricole (FR)"), "DE"),
    ).toBe("other");
  });

  it("puts GR first, then unlocated, then DE, for a Greek home", () => {
    const mixed = mixBankAisVariety(
      [
        inst("de-1", "Sparkasse (DE)"),
        inst("gr-1", "Alpha Bank (GR)"),
        inst("intl-1", "Revolut"),
        inst("fr-1", "BNP (FR)"),
        inst("gr-2", "Piraeus (GR)"),
      ],
      { homeCountry: "GR" },
    );
    expect(mixed.map((row) => row.id)).toEqual([
      "gr-1",
      "gr-2",
      "intl-1",
      "de-1",
    ]);
  });
});

describe("rankBankAisSearchResults", () => {
  function inst(
    id: string,
    name: string,
  ): Parameters<typeof rankBankAisSearchResults>[0][number] {
    return {
      id,
      name,
      bic: null,
      blz: null,
      city: null,
      logo: null,
      countries: [],
      transactionTotalDays: null,
    };
  }

  it("keeps every country and sorts home, then unlocated, then DE, then the rest", () => {
    const ranked = rankBankAisSearchResults(
      [
        inst("fr-1", "BNP (FR)"),
        inst("de-1", "Sparkasse (DE)"),
        inst("intl-1", "Revolut"),
        inst("gr-1", "Alpha Bank (GR)"),
      ],
      "GR",
    );
    expect(ranked.map((row) => row.id)).toEqual([
      "gr-1",
      "intl-1",
      "de-1",
      "fr-1",
    ]);
  });
});

describe("isBankAisInstitutionGroup", () => {
  it("only treats group: ids as companies", () => {
    expect(isBankAisInstitutionGroup({ id: "group:2" })).toBe(true);
    expect(isBankAisInstitutionGroup({ id: "26603" })).toBe(false);
  });
});

describe("bankAisInstitutionSearchIsWide", () => {
  it("opens the EU catalog from two characters", () => {
    expect(bankAisInstitutionSearchIsWide("")).toBe(false);
    expect(bankAisInstitutionSearchIsWide("v")).toBe(false);
    expect(bankAisInstitutionSearchIsWide("vr")).toBe(true);
  });
});

describe("bankAisInstitutionPickerMeta", () => {
  it("hides the home country on the popular list", () => {
    expect(
      bankAisInstitutionPickerMeta(
        { blz: "10050000", city: "Berlin", countries: ["DE"] },
        { homeCountry: "DE" },
      ),
    ).toBe("10050000 · Berlin");
  });

  it("shows country when searching every catalog", () => {
    expect(
      bankAisInstitutionPickerMeta(
        { blz: null, city: "Wien", countries: ["AT"] },
        { alwaysShowCountry: true, homeCountry: "DE" },
      ),
    ).toBe("Wien · AT");
  });
});

describe("bank AIS scope queue is not stored", () => {
  const connectionId = "2c1f4d5e-8a7b-4c3d-9e0f-1a2b3c4d5e6f";

  beforeEach(() => {
    installMemorySessionStorage();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("clears a leftover second-form queue and does not write one", () => {
    window.sessionStorage.setItem(
      `westara.bank-ais.scope-queue.${connectionId}`,
      JSON.stringify(["depot", "card"]),
    );
    window.sessionStorage.setItem(
      `westara.bank-ais.also-depot.${connectionId}`,
      "1",
    );
    window.sessionStorage.setItem(
      `westara.bank-ais.scope-origin.${connectionId}`,
      "origin-login",
    );
    clearStoredBankAisScopeQueue(connectionId);
    expect(
      window.sessionStorage.getItem(
        `westara.bank-ais.scope-queue.${connectionId}`,
      ),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(
        `westara.bank-ais.also-depot.${connectionId}`,
      ),
    ).toBeNull();
    expect(
      window.sessionStorage.getItem(
        `westara.bank-ais.scope-origin.${connectionId}`,
      ),
    ).toBeNull();
    expect(window.sessionStorage.length).toBe(0);
  });
});
