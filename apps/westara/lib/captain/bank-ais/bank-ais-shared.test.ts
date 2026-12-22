import { describe, expect, it } from "vitest";
import { generateBankAisDepotImportHash } from "@/lib/captain/bank-ais/bank-ais-depot-shared";
import {
  accountCanAppearInBankAisMap,
  accountsForBankAisRemotePicker,
  aisAccountsWithUntrustedIban,
  aisBookedSyncNeedsCaptainAccount,
  aisVendorReadyPollDecision,
  BANK_AIS_MAP_SKIPPED,
  BANK_AIS_SYNC_STALE_MS,
  BankAisAlreadyLinkedError,
  bankAisAccountCanHostRemoteKind,
  bankAisAccountHashKey,
  bankAisAccountHasLiveRemote,
  bankAisAccountHubConnectionStatus,
  bankAisAccountTypeFeedsActuals,
  bankAisActualsCreatedIds,
  bankAisAddMoreScopes,
  bankAisAddMoreScopesForAccountType,
  bankAisAddScopeAfterUserForm,
  bankAisAddScopeFinishedWithoutForm,
  bankAisAddScopeNeedsFreshImport,
  bankAisAddScopePendingMarker,
  bankAisAddScopeShouldSkipSameLoginUpdate,
  bankAisAddScopeSilentResult,
  bankAisCanRelinkRevoked,
  bankAisCanRemap,
  bankAisCashCousinGroupKey,
  bankAisCashHashesAreSameRemote,
  bankAisCashHolenLastError,
  bankAisCashRemoteKey,
  bankAisCurrenciesConflict,
  bankAisDisplayError,
  bankAisDuplicateLinksByAccount,
  bankAisFirstAutoOpenMapRemoteId,
  bankAisFirstMapRemoteId,
  bankAisFullIbansConflict,
  bankAisGroupMayRematch,
  bankAisGroupNeedsAccountMap,
  bankAisHolenConnectionIds,
  bankAisHostBlocksActualsSync,
  bankAisHostKindForScope,
  bankAisHostsReservedForOtherRemotes,
  bankAisIbanLast4,
  bankAisImportedHashIsWipable,
  bankAisImportHashesAreRelated,
  bankAisIsAbandonedIncompleteConsent,
  bankAisIsAddScopePendingMarker,
  bankAisIsInternalLastError,
  bankAisIsLegacyMisclassifiedRemote,
  bankAisIsSameVendorGroup,
  bankAisIsSignInMarker,
  bankAisLastErrorCanHoldAddScopePending,
  bankAisLastErrorWithoutPendingScopes,
  bankAisLastErrorWithPendingAdd,
  bankAisLastErrorWithPendingAdds,
  bankAisLastErrorWithScopeAbsent,
  bankAisLastErrorWithSignIn,
  bankAisLegacyImportHash,
  bankAisLinkedScopes,
  bankAisLiveGroupRelinkTargetId,
  bankAisLiveVendorGroupForInstitution,
  bankAisManualHubBankAction,
  bankAisMapSheetConnections,
  bankAisMayIbanAutoMatch,
  bankAisNeedsAccountMap,
  bankAisNeedsCallbackComplete,
  bankAisNeedsReauthSoon,
  bankAisNormalizedFullMask,
  bankAisPersistableLastError,
  bankAisPlanConnectScopes,
  bankAisPlanInstitutionConnect,
  bankAisProviderAllowsHolen,
  bankAisRelatedImportHashes,
  bankAisRelinkHasAction,
  bankAisRelinkOffer,
  bankAisRelinkTargetForManualAccount,
  bankAisRemoteFeedsActuals,
  bankAisRemoteFeedsLogbook,
  bankAisRemoteIsGluedOntoCashHost,
  bankAisRemoteKindToCaptainType,
  bankAisRemotesGluedOntoCashHost,
  bankAisRemotesShareCashHost,
  bankAisRemoveScopeRowRevoked,
  bankAisRenewScopes,
  bankAisSavingsFlagForKind,
  bankAisScopeAbsentMarker,
  bankAisScopeAlreadyLinked,
  bankAisScopesNotOnLogin,
  bankAisScopesToAdd,
  bankAisShouldAutoCreateSoleRemote,
  bankAisShouldKeepConsentOnCallbackFailure,
  bankAisShouldRevokeSibling,
  bankAisSkippedProductNeedsMap,
  bankAisSortAddMoreScopesForAccount,
  bankAisStoredHashSetHasCousin,
  bankAisSyncDestinationForRemote,
  bankAisToolbarFetchIds,
  bankAisVendorGroupAddMoreTargetId,
  bankAisVendorGroupHasRelinkableRevoked,
  bankAisVendorGroupHasRemoteKind,
  bankAisVendorGroupRowsForDisconnect,
  bankAisVendorRef,
  bankAisWipeAccountKeys,
  bankAisWipeAccountKeysForHost,
  generateBankAisImportHash,
  groupBankAisVendorGroups,
  hideSupersededBankAisVendorGroups,
  isBankAisAccessExpired,
  isBankAisContentImportHash,
  isBankAisDepotImportHash,
  isBankAisImportHash,
  isBankAisPublicVendorSessionId,
  isBankAisVendorConnectionRef,
  listAisDuplicateAccountSiblings,
  listAisIbanSiblings,
  listBankAisOriginSiblings,
  listBankAisReturnSyncBanks,
  listBankAisVendorGroupIds,
  maskIban,
  matchCaptainAccountForAisRemote,
  matchRevokedAisAccount,
  mergeBankAisConnectionRows,
  normalizeAisMergeDropIds,
  parseBankAisAddScopePending,
  parseBankAisAddScopesPending,
  parseBankAisProvider,
  parseBankAisScopeAbsent,
  parseBankAisScopesAbsent,
  pickUniqueAisIbanSibling,
  planBankAisRemoveScopes,
  resolveBankAisSetupProgress,
  resolveBankAisToolbarState,
  selectBankAisWipableRows,
} from "@/lib/captain/bank-ais/bank-ais-shared";

describe("maskIban", () => {
  it("keeps country and last 4", () => {
    expect(maskIban("DE89 3704 0044 0532 0130 00")).toBe("DE89••••3000");
  });

  it("returns null for empty", () => {
    expect(maskIban(null)).toBeNull();
    expect(maskIban("")).toBeNull();
  });
});

describe("parseBankAisProvider", () => {
  it("keeps Phase 1 ids and treats unknown as legacy", () => {
    expect(parseBankAisProvider("finapi")).toBe("finapi");
    expect(parseBankAisProvider("banksapi")).toBe("banksapi");
    expect(parseBankAisProvider("gocardless")).toBe("gocardless");
    expect(parseBankAisProvider("nope")).toBe("gocardless");
  });
});

describe("bankAisVendorRef", () => {
  it("prefers the permanent vendor connection", () => {
    expect(
      bankAisVendorRef({
        vendorConnectionId: "42",
        requisitionId: "wf-1",
      }),
    ).toBe("42");
    expect(
      bankAisVendorRef({ vendorConnectionId: null, requisitionId: "wf-1" }),
    ).toBe("wf-1");
  });
});

describe("isBankAisVendorConnectionRef", () => {
  it("accepts finAPI numeric ids and BANKSapi UUIDs", () => {
    expect(isBankAisVendorConnectionRef("3000005")).toBe(true);
    expect(
      isBankAisVendorConnectionRef("629e4510-5331-47d4-9bad-8902039ff762"),
    ).toBe(true);
    expect(isBankAisVendorConnectionRef("wf-1")).toBe(false);
    expect(isBankAisVendorConnectionRef("")).toBe(false);
  });
});

describe("aisVendorReadyPollDecision", () => {
  it("treats missing or in-progress status as pending", () => {
    expect(aisVendorReadyPollDecision(null)).toBe("pending");
    expect(aisVendorReadyPollDecision({ status: "in_progress" })).toBe(
      "pending",
    );
    expect(aisVendorReadyPollDecision({ status: "active" })).toBe("ready");
    expect(aisVendorReadyPollDecision({ status: "error" })).toBe("abort");
  });
});

describe("bankAisNeedsAccountMap", () => {
  it("asks for a map only on linked remotes without a Captain row", () => {
    expect(
      bankAisNeedsAccountMap({
        status: "linked",
        accountId: null,
        lastError: null,
      }),
    ).toBe(true);
    expect(
      bankAisNeedsAccountMap({
        status: "linked",
        accountId: "acct-1",
        lastError: null,
      }),
    ).toBe(false);
    expect(
      bankAisNeedsAccountMap({
        status: "linked",
        accountId: null,
        lastError: BANK_AIS_MAP_SKIPPED,
      }),
    ).toBe(false);
    expect(bankAisCanRemap({ status: "linked", accountId: null })).toBe(true);
    expect(
      bankAisGroupNeedsAccountMap([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toBe(true);
    expect(
      bankAisFirstMapRemoteId([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toBe("card");
    expect(
      bankAisGroupNeedsAccountMap([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toBe(false);
    expect(
      bankAisGroupMayRematch([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toBe(true);
    expect(
      bankAisFirstAutoOpenMapRemoteId([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toBeNull();
    expect(
      bankAisSkippedProductNeedsMap({
        status: "linked",
        accountId: null,
        lastError: BANK_AIS_MAP_SKIPPED,
        remoteKind: "cash",
        remoteDisplayName: "Kreditkartenkonto",
      }),
    ).toBe(true);
    expect(
      bankAisSkippedProductNeedsMap({
        status: "linked",
        accountId: null,
        lastError: BANK_AIS_MAP_SKIPPED,
        remoteKind: "cash",
        remoteDisplayName: "Kontokorrent",
      }),
    ).toBe(false);
    expect(
      bankAisSkippedProductNeedsMap({
        status: "linked",
        accountId: null,
        lastError: BANK_AIS_MAP_SKIPPED,
        remoteKind: "card",
        remoteDisplayName: "Kreditkartenkonto",
      }),
    ).toBe(false);
    expect(
      bankAisIsLegacyMisclassifiedRemote({
        remoteKind: "cash",
        remoteDisplayName: "Kreditkartenkonto",
      }),
    ).toBe(true);
    expect(
      bankAisIsLegacyMisclassifiedRemote({
        remoteKind: "card",
        remoteDisplayName: "Kreditkartenkonto",
      }),
    ).toBe(false);
    expect(
      bankAisGroupNeedsAccountMap([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
          lastError: null,
        },
        {
          id: "card",
          status: "linked",
          accountId: null,
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
          lastError: BANK_AIS_MAP_SKIPPED,
        },
      ]),
    ).toBe(false);
    expect(
      bankAisGroupMayRematch([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
          lastError: null,
        },
        {
          id: "card",
          status: "linked",
          accountId: null,
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
          lastError: BANK_AIS_MAP_SKIPPED,
        },
      ]),
    ).toBe(true);
    expect(
      bankAisGroupNeedsAccountMap([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
          lastError: null,
        },
        {
          id: "card",
          status: "linked",
          accountId: null,
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
          lastError: BANK_AIS_MAP_SKIPPED,
        },
      ]),
    ).toBe(false);
    expect(bankAisDisplayError(BANK_AIS_MAP_SKIPPED)).toBeNull();
    expect(bankAisDisplayError("Skipped")).toBeNull();
    expect(
      bankAisAccountHasLiveRemote(
        [
          {
            status: "linked",
            accountId: "cash-1",
          },
          {
            status: "revoked",
            accountId: "cash-1",
          },
        ],
        "cash-1",
      ),
    ).toBe(true);
    expect(
      bankAisAccountHasLiveRemote(
        [
          {
            status: "revoked",
            accountId: "cash-1",
          },
          {
            status: "linked",
            accountId: null,
          },
        ],
        "cash-1",
      ),
    ).toBe(false);
  });
});

describe("bankAis internal lastError", () => {
  const jsonModule =
    "Unable to make a module from invalid JSON: expected `,` or `}` at line 144 column 7";

  it("hides Next compile leftovers from the hub", () => {
    expect(bankAisIsInternalLastError(jsonModule)).toBe(true);
    expect(bankAisDisplayError(jsonModule)).toBeNull();
    expect(bankAisPersistableLastError(jsonModule)).toBeNull();
    expect(bankAisDisplayError("Consent expired — reconnect your bank")).toBe(
      "Consent expired — reconnect your bank",
    );
    expect(bankAisDisplayError("bankais.depot.tape:positions_only")).toBeNull();
    expect(bankAisPersistableLastError("finAPI timeout")).toBe(
      "finAPI timeout",
    );
    expect(
      bankAisPersistableLastError("finAPI timeout DE89 3704 0044 0532 0130 00"),
    ).toBe("finAPI timeout [account]");
    expect(
      bankAisPersistableLastError("ACCOUNT_AGGREGATION_SYNC_PAUSED"),
    ).toBeNull();
    expect(
      bankAisPersistableLastError("ACCOUNT_AGGREGATION_CONNECTS_PAUSED"),
    ).toBeNull();
  });

  it("does not show Check bank link when AIS is still linked", () => {
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "error",
        aisStatus: "linked",
        aisLastError: jsonModule,
      }),
    ).toBe("connected");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "error",
        aisStatus: "linked",
        aisLastError: null,
      }),
    ).toBe("connected");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "error",
        aisStatus: "linked",
        aisLastError: "Bank did not return bookings",
      }),
    ).toBe("error");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "error",
        aisStatus: "expired",
        aisLastError: null,
      }),
    ).toBe("error");
  });

  it("drops the green link when a linked remote cannot sync", () => {
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "connected",
        aisStatus: "linked",
        aisLastError: "BANKSAPI_HTTP_402",
      }),
    ).toBe("error");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "connected",
        aisStatus: "linked",
        aisLastError: "Bank did not return bookings",
      }),
    ).toBe("error");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "connected",
        aisStatus: "error",
        aisLastError: null,
      }),
    ).toBe("error");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "connected",
        aisStatus: "linked",
        aisLastError: null,
      }),
    ).toBe("connected");
    expect(
      bankAisAccountHubConnectionStatus({
        connectionStatus: "connected",
        aisStatus: "linked",
        aisLastError: "BANKSAPI_HTTP_402",
        otherLiveBook: true,
      }),
    ).toBe("connected");
  });
});

describe("groupBankAisVendorGroups", () => {
  function row(
    patch: Partial<{
      id: string;
      vendorConnectionId: string | null;
      requisitionId: string;
      institutionName: string | null;
      status: "linked" | "error" | "revoked" | "expired";
      lastSyncedAt: string | null;
      remoteDisplayName: string | null;
      remoteKind: "cash" | "card" | "depot";
      disconnectScheduledAt: string | null;
    }>,
  ) {
    return {
      id: "a",
      vendorConnectionId: "42",
      requisitionId: "wf-1",
      institutionName: "VR Bank",
      status: "linked" as const,
      lastSyncedAt: "2026-08-14T20:46:00.000Z",
      remoteDisplayName: "Girokonto",
      remoteKind: "cash" as const,
      ...patch,
    };
  }

  it("includeDisconnected keeps a revoked login after vendor DELETE", () => {
    const groups = groupBankAisVendorGroups(
      [row({ id: "old", status: "revoked" })],
      { includeDisconnected: true },
    );
    expect(groups).toHaveLength(1);
    expect(groups[0]?.id).toBe("old");
  });

  it("keeps a revoked login while vendor DELETE is still outstanding", () => {
    const groups = groupBankAisVendorGroups([
      row({
        id: "old",
        status: "revoked",
        disconnectScheduledAt: "2026-09-19T10:00:00.000Z",
      }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0]?.id).toBe("old");
  });

  it("collapses remotes on one vendor login and drops revoked", () => {
    const groups = groupBankAisVendorGroups([
      row({ id: "giro", remoteDisplayName: "Girokonto" }),
      row({ id: "visa", remoteDisplayName: "Visa", remoteKind: "card" }),
      row({ id: "old", status: "revoked" }),
      row({
        id: "rev",
        vendorConnectionId: "99",
        requisitionId: "wf-rev",
        institutionName: "Revolut",
        lastSyncedAt: "2026-08-14T21:04:00.000Z",
        remoteDisplayName: "Personal",
      }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[0]?.connections.map((item) => item.id)).toEqual([
      "giro",
      "visa",
    ]);
    expect(groups[0]?.institutionName).toBe("VR Bank");
    expect(groups[1]?.institutionName).toBe("Revolut");
    expect(
      listBankAisVendorGroupIds(
        [
          row({ id: "giro" }),
          row({ id: "visa" }),
          row({
            id: "rev",
            vendorConnectionId: "99",
            requisitionId: "wf-rev",
          }),
        ],
        "giro",
      ),
    ).toEqual(["giro", "visa"]);
  });

  it("keeps a leftover error login as its own bank", () => {
    const groups = groupBankAisVendorGroups([
      row({ id: "live", lastSyncedAt: "2026-08-14T20:49:00.000Z" }),
      row({
        id: "stale",
        vendorConnectionId: "7",
        requisitionId: "wf-old",
        status: "error",
        lastSyncedAt: null,
      }),
    ]);
    expect(groups).toHaveLength(2);
    expect(groups[1]?.id).toBe("stale");
  });
});

describe("listBankAisReturnSyncBanks", () => {
  function row(
    patch: Partial<{
      id: string;
      vendorConnectionId: string | null;
      requisitionId: string;
      institutionId: string;
      institutionName: string | null;
      remoteHolderName: string | null;
      status: "linked" | "error" | "revoked" | "expired";
      lastSyncedAt: string | null;
      remoteDisplayName: string | null;
      remoteKind: "cash" | "card" | "depot";
    }>,
  ) {
    return {
      id: "a",
      vendorConnectionId: "42",
      requisitionId: "wf-1",
      institutionName: "VR Bank",
      status: "linked" as const,
      lastSyncedAt: "2026-08-14T20:46:00.000Z",
      remoteDisplayName: "Girokonto",
      remoteKind: "cash" as const,
      ...patch,
    };
  }

  it("lists each live bank once and keeps the just-connected login first", () => {
    const connections = [
      row({
        id: "rev-de-1",
        vendorConnectionId: "3000005",
        requisitionId: "3000005",
        institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
        remoteDisplayName: null,
      }),
      row({
        id: "rev-de-2",
        vendorConnectionId: "3000005",
        requisitionId: "3000005",
        institutionName: "Revolut Bank, Zweigniederlassung Deutschland",
        remoteDisplayName: null,
      }),
      row({
        id: "rev-lt-1",
        vendorConnectionId: "3000003",
        requisitionId: "3000003",
        institutionName: "Revolut",
        remoteDisplayName: null,
      }),
      row({
        id: "rev-lt-2",
        vendorConnectionId: "3000003",
        requisitionId: "3000003",
        institutionName: "Revolut",
        remoteDisplayName: null,
      }),
      row({
        id: "vr-giro",
        vendorConnectionId: "3000004",
        requisitionId: "3000004",
        institutionName: "Musterbank eG",
        remoteDisplayName: "Kontokorrent",
      }),
      row({
        id: "vr-old",
        vendorConnectionId: "3000002",
        requisitionId: "3000002",
        institutionName: "Musterbank eG",
        status: "revoked",
      }),
    ];
    const banks = listBankAisReturnSyncBanks(connections, "rev-de-2");
    expect(banks.map((group) => group.institutionName)).toEqual([
      "Revolut Bank, Zweigniederlassung Deutschland",
      "Revolut",
      "Musterbank eG",
    ]);
    expect(banks[0]?.connections).toHaveLength(2);
  });

  it("keeps two same-brand consents when one login is in error", () => {
    const banks = listBankAisReturnSyncBanks(
      [
        row({
          id: "rev-de",
          vendorConnectionId: "3000005",
          requisitionId: "3000005",
          institutionId: "280703",
          institutionName: "Revolut",
          remoteHolderName: "Nina Beispiel",
        }),
        row({
          id: "rev-lt",
          vendorConnectionId: "3000003",
          requisitionId: "3000003",
          institutionId: "280026",
          institutionName: "Revolut",
          remoteHolderName: "Max Beispiel",
          status: "error",
        }),
      ],
      "rev-de",
    );
    expect(banks.map((group) => group.id)).toEqual(["rev-de", "rev-lt"]);
  });
});

describe("listBankAisOriginSiblings", () => {
  it("returns empty when the origin id is missing from inventory", () => {
    expect(
      listBankAisOriginSiblings(
        [
          {
            id: "vr",
            status: "linked" as const,
            vendorConnectionId: "1",
            requisitionId: "1",
          },
        ],
        "just-connected",
      ),
    ).toEqual([]);
    expect(
      listBankAisOriginSiblings(
        [
          {
            id: "vr",
            status: "linked" as const,
            vendorConnectionId: "1",
            requisitionId: "1",
          },
        ],
        null,
      ),
    ).toEqual([]);
  });
});

describe("hideSupersededBankAisVendorGroups", () => {
  function group(row: {
    id: string;
    vendorConnectionId: string;
    institutionId?: string;
    institutionName?: string;
    status?: "linked" | "error" | "expired";
    remoteHolderName?: string | null;
  }) {
    return {
      id: row.id,
      institutionName: row.institutionName ?? "Revolut",
      lastSyncedAt: null,
      connections: [
        {
          id: row.id,
          vendorConnectionId: row.vendorConnectionId,
          requisitionId: row.vendorConnectionId,
          institutionName: row.institutionName ?? "Revolut",
          institutionId: row.institutionId,
          status: row.status ?? ("linked" as const),
          lastSyncedAt: null,
          remoteDisplayName: null,
          remoteKind: "cash" as const,
          remoteHolderName: row.remoteHolderName ?? null,
        },
      ],
    };
  }

  it("hides a leftover error login after reconnect at the same catalog bank", () => {
    const next = hideSupersededBankAisVendorGroups([
      group({
        id: "old",
        vendorConnectionId: "1",
        institutionId: "275475",
        institutionName: "VR Bank",
        status: "error",
        remoteHolderName: "Nina Beispiel",
      }),
      group({
        id: "live",
        vendorConnectionId: "2",
        institutionId: "275475",
        institutionName: "VR Bank",
        remoteHolderName: "Nina Beispiel",
      }),
    ]);
    expect(next.map((item) => item.id)).toEqual(["live"]);
  });

  it("does not hide a second consent at the same catalog bank with another owner", () => {
    const next = hideSupersededBankAisVendorGroups([
      group({
        id: "nina",
        vendorConnectionId: "1",
        institutionId: "275475",
        institutionName: "VR Bank",
        remoteHolderName: "Nina Beispiel",
      }),
      group({
        id: "max",
        vendorConnectionId: "2",
        institutionId: "275475",
        institutionName: "VR Bank",
        status: "error",
        remoteHolderName: "Max Beispiel",
      }),
    ]);
    expect(next.map((item) => item.id)).toEqual(["nina", "max"]);
  });

  it("does not hide a second consent at a different catalog bank", () => {
    const next = hideSupersededBankAisVendorGroups([
      group({
        id: "rev-de",
        vendorConnectionId: "3000005",
        institutionId: "280703",
        remoteHolderName: "Nina Beispiel",
      }),
      group({
        id: "rev-lt",
        vendorConnectionId: "3000003",
        institutionId: "280026",
        status: "error",
        remoteHolderName: "Max Beispiel",
      }),
    ]);
    expect(next.map((item) => item.id)).toEqual(["rev-de", "rev-lt"]);
  });
});

describe("mergeBankAisConnectionRows", () => {
  it("replaces one login without dropping other banks", () => {
    const current = [
      {
        id: "vr",
        status: "linked" as const,
        vendorConnectionId: "1",
        requisitionId: "1",
      },
      {
        id: "old-rev",
        status: "linked" as const,
        vendorConnectionId: "2",
        requisitionId: "2",
      },
    ];
    const next = mergeBankAisConnectionRows(current, [
      {
        id: "new-rev-1",
        status: "linked" as const,
        vendorConnectionId: "2",
        requisitionId: "2",
      },
      {
        id: "new-rev-2",
        status: "linked" as const,
        vendorConnectionId: "2",
        requisitionId: "2",
      },
    ]);
    expect(next.map((row) => row.id)).toEqual(["vr", "new-rev-1", "new-rev-2"]);
  });
});

describe("bankAisIsSameVendorGroup", () => {
  it("groups rows that share a vendor connection", () => {
    expect(
      bankAisIsSameVendorGroup(
        { id: "a", vendorConnectionId: "42", requisitionId: "wf-1" },
        { id: "b", vendorConnectionId: "42", requisitionId: "wf-2" },
      ),
    ).toBe(true);
    expect(
      bankAisIsSameVendorGroup(
        { id: "a", vendorConnectionId: "1", requisitionId: "wf-1" },
        { id: "b", vendorConnectionId: "2", requisitionId: "wf-9" },
      ),
    ).toBe(false);
  });
});

describe("bankAisNeedsCallbackComplete", () => {
  it("runs for first-link pending and in-flight re-auth", () => {
    expect(
      bankAisNeedsCallbackComplete({
        status: "pending",
        requisitionId: "wf-1",
        vendorConnectionId: null,
      }),
    ).toBe(true);
    expect(
      bankAisNeedsCallbackComplete({
        status: "linked",
        requisitionId: "42",
        vendorConnectionId: "42",
      }),
    ).toBe(false);
    expect(
      bankAisNeedsCallbackComplete({
        status: "linked",
        requisitionId: "wf-reauth",
        vendorConnectionId: "42",
      }),
    ).toBe(true);
    expect(
      bankAisNeedsCallbackComplete({
        status: "revoked",
        requisitionId: "wf-1",
        vendorConnectionId: "42",
      }),
    ).toBe(false);
  });
});

describe("isBankAisPublicVendorSessionId", () => {
  it("accepts web-form tokens and rejects numeric bank connection ids", () => {
    expect(
      isBankAisPublicVendorSessionId("31c508d8-51da-11eb-ae93-0242ac130002"),
    ).toBe(true);
    expect(isBankAisPublicVendorSessionId("42")).toBe(false);
    expect(isBankAisPublicVendorSessionId("")).toBe(false);
  });
});

describe("bankAisShouldKeepConsentOnCallbackFailure", () => {
  it("keeps a durable vendor connection and first-link pending can fail", () => {
    expect(
      bankAisShouldKeepConsentOnCallbackFailure({
        status: "linked",
        vendorConnectionId: "42",
      }),
    ).toBe(true);
    expect(
      bankAisShouldKeepConsentOnCallbackFailure({
        status: "expired",
        vendorConnectionId: "42",
      }),
    ).toBe(true);
    expect(
      bankAisShouldKeepConsentOnCallbackFailure({
        status: "pending",
        vendorConnectionId: null,
      }),
    ).toBe(false);
  });
});

describe("bankAisIsAbandonedIncompleteConsent", () => {
  const now = new Date("2026-08-23T12:00:00.000Z");

  it("treats an unmapped first-form error as abandoned", () => {
    expect(
      bankAisIsAbandonedIncompleteConsent(
        {
          status: "error",
          vendorConnectionId: null,
          accountId: null,
          providerAccountId: null,
          updatedAt: "2026-08-15T19:38:53.400Z",
        },
        now,
      ),
    ).toBe(true);
  });

  it("keeps a live linked remote and a mapped error", () => {
    expect(
      bankAisIsAbandonedIncompleteConsent(
        {
          status: "linked",
          vendorConnectionId: "3000004",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        now,
      ),
    ).toBe(false);
    expect(
      bankAisIsAbandonedIncompleteConsent(
        {
          status: "error",
          vendorConnectionId: "42",
          accountId: "acc-1",
          providerAccountId: "remote-1",
        },
        now,
      ),
    ).toBe(false);
  });

  it("leaves in-flight pending, revokes stale pending", () => {
    expect(
      bankAisIsAbandonedIncompleteConsent(
        {
          status: "pending",
          vendorConnectionId: null,
          accountId: null,
          providerAccountId: null,
          updatedAt: "2026-08-23T11:30:00.000Z",
        },
        now,
      ),
    ).toBe(false);
    expect(
      bankAisIsAbandonedIncompleteConsent(
        {
          status: "pending",
          vendorConnectionId: null,
          accountId: null,
          providerAccountId: null,
          updatedAt: "2026-08-23T09:00:00.000Z",
        },
        now,
      ),
    ).toBe(true);
  });
});

describe("bankAisImportedHashIsWipable", () => {
  it("keeps CSV and other providers, and matches PA aliases exactly", () => {
    expect(
      bankAisImportedHashIsWipable("bankcsv:x", {
        provider: "finapi",
        accountKeys: [],
      }),
    ).toBe(false);
    expect(
      bankAisImportedHashIsWipable("bankais:banksapi:tx-1", {
        provider: "finapi",
        accountKeys: [],
      }),
    ).toBe(false);
    const hash = generateBankAisImportHash("finapi", "tx-99", "PA:441");
    expect(
      bankAisImportedHashIsWipable(hash, {
        provider: "finapi",
        accountKeys: ["PA:441"],
      }),
    ).toBe(true);
    expect(
      bankAisImportedHashIsWipable(hash, {
        provider: "finapi",
        accountKeys: ["441"],
      }),
    ).toBe(true);
    expect(
      bankAisImportedHashIsWipable(hash, {
        provider: "finapi",
        accountKeys: ["PA:999"],
      }),
    ).toBe(false);
    expect(
      bankAisImportedHashIsWipable(hash, {
        provider: "finapi",
        accountKeys: ["PA:1441"],
      }),
    ).toBe(false);
    expect(
      bankAisImportedHashIsWipable("bankais:content:abc", {
        provider: "finapi",
        accountKeys: ["PA:441"],
      }),
    ).toBe(true);
    const last4Hash = generateBankAisImportHash("finapi", "tx-2", "1100");
    expect(
      bankAisImportedHashIsWipable(last4Hash, {
        provider: "finapi",
        accountKeys: ["1100"],
      }),
    ).toBe(true);
    expect(
      bankAisImportedHashIsWipable(hash, {
        provider: "finapi",
        accountKeys: ["1100"],
      }),
    ).toBe(false);
    expect(
      bankAisImportedHashIsWipable(
        generateBankAisImportHash("finapi", "tx-pa-last4", "PA:1100"),
        { provider: "finapi", accountKeys: ["1100"] },
      ),
    ).toBe(false);
    expect(
      bankAisImportedHashIsWipable("bankais:finapi:tx-99", {
        provider: "finapi",
        accountKeys: ["PA:441"],
      }),
    ).toBe(true);
    expect(
      bankAisImportedHashIsWipable(hash, {
        provider: "finapi",
        accountKeys: [],
      }),
    ).toBe(false);
    const depot = generateBankAisDepotImportHash("finapi", "pos:9", "PA:441");
    expect(
      bankAisImportedHashIsWipable(depot, {
        provider: "finapi",
        accountKeys: ["441"],
      }),
    ).toBe(true);
    expect(
      bankAisImportedHashIsWipable(depot, {
        provider: "finapi",
        accountKeys: ["PA:1441"],
      }),
    ).toBe(false);
    expect(bankAisWipeAccountKeys({ providerAccountId: "441" })).toContain(
      "PA:441",
    );
    expect(bankAisWipeAccountKeys({ ibanMasked: "DE77••••1100" })).toContain(
      "1100",
    );
  });
});

describe("selectBankAisWipableRows", () => {
  const remotes = [
    {
      accountId: "giro-a",
      providerAccountId: "441",
      ibanMasked: "DE77••••1100",
    },
  ];

  it("keeps CSV, other-host AIS, and a sibling PA on the same host", () => {
    const rows = [
      { id: "csv", accountId: "giro-a", importHash: "bankcsv:x" },
      {
        id: "ais",
        accountId: "giro-a",
        importHash: generateBankAisImportHash("finapi", "tx-1", "PA:441"),
      },
      {
        id: "unscoped",
        accountId: "giro-a",
        importHash: "bankais:finapi:tx-legacy",
      },
      {
        id: "cousin-pa",
        accountId: "giro-a",
        importHash: generateBankAisImportHash("finapi", "tx-2", "PA:1441"),
      },
      {
        id: "pa-as-last4",
        accountId: "giro-a",
        importHash: generateBankAisImportHash(
          "finapi",
          "tx-pa-1100",
          "PA:1100",
        ),
      },
      {
        id: "last4",
        accountId: "giro-a",
        importHash: generateBankAisImportHash("finapi", "tx-last4", "1100"),
      },
      {
        id: "other-host",
        accountId: "giro-b",
        importHash: generateBankAisImportHash("finapi", "tx-3", "PA:441"),
      },
      { id: "manual", accountId: "giro-a", importHash: null },
    ];
    expect(
      selectBankAisWipableRows(rows, {
        provider: "finapi",
        remotes,
        hostIds: ["giro-a"],
      }).map((row) => row.id),
    ).toEqual(["ais", "unscoped", "last4"]);
  });

  it("does not let a keyless remote on this or another host drop other PA hashes", () => {
    const onGiroA = bankAisWipeAccountKeysForHost(
      [
        ...remotes,
        { accountId: "giro-a", providerAccountId: null, ibanMasked: null },
        { accountId: "giro-b", providerAccountId: null, ibanMasked: null },
      ],
      "giro-a",
    );
    expect(onGiroA.pa).toContain("PA:441");
    expect(
      bankAisWipeAccountKeysForHost(
        [{ accountId: "giro-b", providerAccountId: null, ibanMasked: null }],
        "giro-b",
      ),
    ).toEqual({ pa: [], last4: [] });
    expect(
      selectBankAisWipableRows(
        [
          {
            id: "other-login",
            accountId: "giro-a",
            importHash: generateBankAisImportHash("finapi", "tx-9", "PA:999"),
          },
          {
            id: "ours",
            accountId: "giro-a",
            importHash: generateBankAisImportHash("finapi", "tx-1", "PA:441"),
          },
          {
            id: "unscoped",
            accountId: "giro-a",
            importHash: "bankais:finapi:tx-legacy",
          },
        ],
        {
          provider: "finapi",
          remotes: [
            ...remotes,
            {
              accountId: "giro-a",
              providerAccountId: null,
              ibanMasked: null,
            },
          ],
          hostIds: ["giro-a"],
        },
      ).map((row) => row.id),
    ).toEqual(["ours", "unscoped"]);
  });
});

describe("bankAisVendorGroupRowsForDisconnect", () => {
  const live = {
    id: "a",
    status: "linked" as const,
    vendorConnectionId: "vc-1",
    requisitionId: "rq-1",
  };
  const sibling = {
    id: "b",
    status: "linked" as const,
    vendorConnectionId: "vc-1",
    requisitionId: "rq-1",
  };
  const revokedSibling = {
    id: "c",
    status: "revoked" as const,
    vendorConnectionId: "vc-1",
    requisitionId: "rq-1",
  };
  const otherBank = {
    id: "d",
    status: "linked" as const,
    vendorConnectionId: "vc-2",
    requisitionId: "rq-2",
  };

  it("revokes live siblings only, and wipe retries include revoked hosts", () => {
    const listed = [live, sibling, revokedSibling, otherBank];
    expect(
      bankAisVendorGroupRowsForDisconnect(live, listed).map((row) => row.id),
    ).toEqual(["a", "b"]);
    expect(
      bankAisVendorGroupRowsForDisconnect(revokedSibling, listed, {
        includeRevokedSiblings: true,
      }).map((row) => row.id),
    ).toEqual(["a", "b", "c"]);
  });
});

describe("generateBankAisImportHash", () => {
  it("prefixes bankais provider id", () => {
    expect(generateBankAisImportHash("finapi", "tx-99")).toBe(
      "bankais:finapi:tx-99",
    );
    expect(generateBankAisImportHash("finapi", "tx-99", "0043")).toBe(
      "bankais:finapi:0043:tx-99",
    );
    expect(isBankAisImportHash("bankais:finapi:tx-99")).toBe(true);
    expect(isBankAisImportHash("bankcsv:x")).toBe(false);
  });

  it("derives last4 from full and masked IBANs", () => {
    expect(bankAisIbanLast4("DE77 3704 0044 0532 0111 00")).toBe("1100");
    expect(bankAisIbanLast4("DE77••••1100")).toBe("1100");
    expect(bankAisLegacyImportHash("bankais:finapi:0043:tx-1")).toBe(
      "bankais:finapi:tx-1",
    );
  });

  it("scopes the hash key to the compact IBAN when present", () => {
    expect(bankAisAccountHashKey("DE89 3704 0044 0532 0130 00")).toBe(
      "DE89370400440532013000",
    );
    expect(bankAisAccountHashKey(null, "DE89••••3000")).toBe("3000");
    expect(
      bankAisAccountHashKey("DE89 3704 0044 0532 0130 00", "DE52••••0043"),
    ).not.toBe(
      bankAisAccountHashKey("DE52 5001 0517 0000 0000 00", "DE52••••0000"),
    );
  });

  it("uses the vendor account id so same-IBAN products do not collide", () => {
    expect(
      bankAisAccountHashKey("DE89 3704 0044 0532 0130 00", "DE89••••3000", {
        providerAccountId: "991234",
        kind: "savings",
      }),
    ).toBe("PA:991234");
    expect(
      bankAisAccountHashKey("DE89 3704 0044 0532 0130 00", null, {
        kind: "savings",
      }),
    ).toBe("DE89370400440532013000:SAVINGS");
    expect(bankAisRelatedImportHashes("bankais:finapi:PA:991234:tx-1")).toEqual(
      expect.arrayContaining([
        "bankais:finapi:PA:991234:tx-1",
        "bankais:finapi:991234:tx-1",
        "bankais:finapi:tx-1",
      ]),
    );
    expect(bankAisMayIbanAutoMatch(null)).toBe(false);
    expect(bankAisMayIbanAutoMatch("cash")).toBe(true);
  });

  it("aliases a compact-IBAN hash to last4 and unscoped forms", () => {
    const full = generateBankAisImportHash(
      "finapi",
      "tx-1",
      "DE89370400440532013000",
    );
    expect(bankAisRelatedImportHashes(full)).toEqual(
      expect.arrayContaining([
        full,
        "bankais:finapi:3000:tx-1",
        "bankais:finapi:tx-1",
      ]),
    );
  });

  it("treats PA / last-4 / unscoped hashes as the same vendor booking", () => {
    const pa = "bankais:finapi:PA:991234:3000010";
    const last4 = "bankais:finapi:0043:3000010";
    const unscoped = "bankais:finapi:3000010";
    expect(bankAisCashCousinGroupKey(pa)).toBe("finapi:3000010");
    expect(bankAisCashCousinGroupKey(last4)).toBe("finapi:3000010");
    expect(bankAisCashCousinGroupKey(unscoped)).toBe("finapi:3000010");
    expect(bankAisImportHashesAreRelated(pa, last4)).toBe(true);
    expect(bankAisImportHashesAreRelated(pa, unscoped)).toBe(true);
    expect(
      bankAisImportHashesAreRelated(pa, "bankais:finapi:PA:991234:99"),
    ).toBe(false);
    expect(
      bankAisImportHashesAreRelated(
        "bankais:finapi:PA:1:99",
        "bankais:finapi:0043:99",
      ),
    ).toBe(true);
    expect(
      bankAisImportHashesAreRelated(
        "bankais:finapi:PA:1:99",
        "bankais:finapi:PA:1:100",
      ),
    ).toBe(false);
    expect(bankAisStoredHashSetHasCousin(pa, [last4, "bankcsv:rewe"])).toBe(
      true,
    );
    expect(bankAisStoredHashSetHasCousin(pa, ["bankais:finapi:PA:9:100"])).toBe(
      false,
    );
    expect(
      bankAisImportHashesAreRelated(
        "bankais:finapi:PA:991234:99",
        "bankais:finapi:PA:991235:99",
      ),
    ).toBe(false);
    expect(
      bankAisStoredHashSetHasCousin("bankais:finapi:PA:991234:99", [
        "bankais:finapi:PA:991235:99",
      ]),
    ).toBe(false);
    expect(bankAisCashRemoteKey(pa)).toBe("finapi:pa:991234");
    expect(bankAisCashRemoteKey(last4)).toBe("finapi:key:0043");
    expect(bankAisCashHashesAreSameRemote(pa, last4)).toBe(false);
    expect(
      bankAisCashHashesAreSameRemote(pa, "bankais:finapi:PA:991234:99"),
    ).toBe(true);
    expect(
      bankAisCashHashesAreSameRemote(
        "bankais:finapi:PA:3000007:1",
        "bankais:finapi:PA:3000013:2",
      ),
    ).toBe(false);
  });

  it("does not treat content or depot hashes as cash vendor cousins", () => {
    expect(
      isBankAisContentImportHash("bankais:content:2026-02-01|-3.5|coffee"),
    ).toBe(true);
    expect(isBankAisDepotImportHash("bankais:finapi:sec:88:441")).toBe(true);
    expect(
      bankAisCashCousinGroupKey("bankais:content:2026-02-01|-3.5|coffee"),
    ).toBeNull();
    expect(bankAisCashCousinGroupKey("bankais:finapi:sec:88:441")).toBeNull();
    expect(
      bankAisImportHashesAreRelated(
        "bankais:finapi:sec:88:441",
        "bankais:finapi:441",
      ),
    ).toBe(false);
  });

  it("aliases kind-scoped IBAN hashes to last-4 and unscoped", () => {
    const kinded = generateBankAisImportHash(
      "finapi",
      "tx-9",
      "DE89370400440532013000:SAVINGS",
    );
    expect(bankAisRelatedImportHashes(kinded)).toEqual(
      expect.arrayContaining([
        kinded,
        "bankais:finapi:tx-9",
        "bankais:finapi:3000:tx-9",
        "bankais:finapi:DE89370400440532013000:tx-9",
      ]),
    );
  });
});

describe("accountsForBankAisRemotePicker", () => {
  const rows = [
    { id: "giro", accountType: "bank_cash" },
    { id: "depot", accountType: "bank_portfolio" },
    { id: "loan", accountType: "other" },
    { id: "btc", accountType: "btc_wallet" },
  ];

  it("lists only the matching Westara type for each bank product", () => {
    expect(
      accountsForBankAisRemotePicker(rows, "cash").map((row) => row.id),
    ).toEqual(["giro"]);
    expect(
      accountsForBankAisRemotePicker(rows, "depot").map((row) => row.id),
    ).toEqual(["depot"]);
    expect(
      accountsForBankAisRemotePicker(rows, "loan").map((row) => row.id),
    ).toEqual(["loan"]);
    expect(
      accountsForBankAisRemotePicker(rows, "membership").map((row) => row.id),
    ).toEqual(["loan"]);
    expect(
      accountsForBankAisRemotePicker(rows, "card").map((row) => row.id),
    ).toEqual(["giro"]);
  });
});

describe("matchCaptainAccountForAisRemote", () => {
  const cash = [
    { id: "old-0043", iban: null, ibanLast4: "0043" },
    { id: "old-0042", iban: null, ibanLast4: "0042" },
  ];

  it("matches a unique last4 and ignores taken rows", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash,
        ibanMasked: "DE52••••0043",
        kind: "cash",
      }),
    ).toBe("old-0043");
    expect(
      matchCaptainAccountForAisRemote({
        cash,
        ibanMasked: "DE52••••0043",
        kind: "cash",
        takenIds: new Set(["old-0043"]),
      }),
    ).toBeNull();
  });

  it("does not guess when two cash rows share last4 and names differ", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          { id: "a", name: "Giro", ibanLast4: "0043" },
          { id: "b", name: "Tagesgeld", ibanLast4: "0043" },
        ],
        ibanMasked: "DE52••••0043",
        kind: "cash",
        displayName: "Sparkonto",
      }),
    ).toBeNull();
  });

  it("does not last4-match when full IBANs disagree", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          {
            id: "n26",
            iban: "DE89370400440532011100",
            ibanLast4: "1100",
          },
        ],
        iban: "DE52123456780000001100",
        ibanMasked: "DE52••••1100",
        kind: "cash",
      }),
    ).toBeNull();
    expect(
      bankAisFullIbansConflict(
        "DE89 3704 0044 0532 0111 00",
        "DE52 1234 5678 0000 0011 00",
      ),
    ).toBe(true);
  });

  it("does not last4-match when currencies disagree", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [{ id: "usd", ibanLast4: "0043", nativeCurrency: "USD" }],
        ibanMasked: "DE52••••0043",
        currency: "EUR",
        kind: "cash",
      }),
    ).toBeNull();
    expect(bankAisCurrenciesConflict("EUR", "CHF")).toBe(true);
    expect(bankAisCurrenciesConflict("eur", "EUR")).toBe(false);
    expect(bankAisCurrenciesConflict("EUR", null)).toBe(false);
  });

  it("still matches a unique last4 when currency is missing", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [{ id: "old", ibanLast4: "0043" }],
        ibanMasked: "DE52••••0043",
        currency: "EUR",
        kind: "cash",
      }),
    ).toBe("old");
  });

  it("does not match a named other Inhaber onto unlabeled personal cash", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [{ id: "mine", ibanLast4: "0043", accountType: "bank_cash" }],
        ibanMasked: "DE52••••0043",
        kind: "cash",
        holderName: "Anna Berger",
      }),
    ).toBeNull();
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          {
            id: "anna",
            ibanLast4: "0043",
            accountType: "bank_cash",
            ownerLabel: "Anna Berger",
          },
        ],
        ibanMasked: "DE52••••0043",
        kind: "cash",
        holderName: "Anna Berger",
      }),
    ).toBe("anna");
  });

  it("does not last4-match savings onto a giro cash row", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [{ id: "giro", ibanLast4: "0043", accountType: "bank_cash" }],
        ibanMasked: "DE52••••0043",
        kind: "savings",
        displayName: "Termineinlage",
      }),
    ).toBeNull();
    expect(bankAisMayIbanAutoMatch("savings")).toBe(false);
    expect(bankAisMayIbanAutoMatch("card")).toBe(false);
    expect(bankAisMayIbanAutoMatch("loan")).toBe(false);
    expect(bankAisMayIbanAutoMatch("membership")).toBe(false);
    expect(bankAisMayIbanAutoMatch("cash")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("bank_portfolio", "depot")).toBe(
      true,
    );
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "depot")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("loan", "loan")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("other", "loan")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "loan")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("membership", "membership")).toBe(
      true,
    );
    expect(bankAisAccountCanHostRemoteKind("other", "membership")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "cash")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("other", "cash")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "card")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("other", "card")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("other", "savings")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "bausparen")).toBe(
      true,
    );
    expect(bankAisAccountCanHostRemoteKind("other", "bausparen")).toBe(false);
    expect(bankAisRemoteKindToCaptainType("depot")).toBe("bank_portfolio");
    expect(
      bankAisActualsCreatedIds({ destination: "logbook", createdIds: ["a"] }),
    ).toEqual([]);
    expect(
      bankAisActualsCreatedIds({ destination: "actuals", createdIds: ["a"] }),
    ).toEqual(["a"]);
    expect(bankAisRemoteFeedsActuals("depot")).toBe(false);
    expect(bankAisRemoteFeedsLogbook("depot")).toBe(true);
    expect(bankAisRemoteFeedsLogbook("cash")).toBe(false);
    expect(bankAisAccountTypeFeedsActuals("bank_portfolio")).toBe(false);
    expect(bankAisAccountTypeFeedsActuals("bank_cash")).toBe(true);
    expect(bankAisAccountTypeFeedsActuals("loan")).toBe(true);
    expect(bankAisAccountTypeFeedsActuals("other")).toBe(true);
    expect(bankAisAccountTypeFeedsActuals("membership")).toBe(false);
    expect(bankAisAccountTypeFeedsActuals("home")).toBe(false);
    expect(bankAisAccountTypeFeedsActuals("property")).toBe(false);
    expect(bankAisAccountTypeFeedsActuals("vehicle")).toBe(false);
    expect(bankAisAccountTypeFeedsActuals("valuable")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("home", "loan")).toBe(false);
    expect(bankAisAccountCanHostRemoteKind("home")).toBe(false);
    expect(accountCanAppearInBankAisMap("home")).toBe(false);
    expect(accountCanAppearInBankAisMap("valuable")).toBe(false);
    expect(bankAisHostBlocksActualsSync("home")).toBe(true);
    expect(bankAisRemoteFeedsActuals("cash")).toBe(true);
    expect(bankAisRemoteFeedsActuals("card")).toBe(true);
    expect(bankAisRemoteFeedsActuals(null)).toBe(true);
    expect(bankAisSyncDestinationForRemote("depot")).toBe("logbook");
    expect(bankAisSyncDestinationForRemote("cash")).toBe("actuals");
    expect(bankAisSyncDestinationForRemote("card")).toBe("actuals");
    expect(bankAisSyncDestinationForRemote("bausparen")).toBe("actuals");
    expect(bankAisSyncDestinationForRemote("loan")).toBe("actuals");
    expect(bankAisSyncDestinationForRemote("membership")).toBe("actuals");
    expect(bankAisSyncDestinationForRemote(null)).toBe("actuals");
    expect(bankAisHostBlocksActualsSync("bank_portfolio")).toBe(true);
    expect(bankAisHostBlocksActualsSync("bank_cash")).toBe(false);
    expect(bankAisHostBlocksActualsSync("other")).toBe(false);
    expect(bankAisRemoteKindToCaptainType("card")).toBe("credit_card");
    expect(bankAisRemoteKindToCaptainType("loan")).toBe("loan");
    expect(bankAisRemoteKindToCaptainType("membership")).toBe("membership");
    expect(bankAisRemoteKindToCaptainType("bausparen")).toBe("bank_cash");
    expect(bankAisRemoteKindToCaptainType("unknown")).toBe("other");
    expect(bankAisSavingsFlagForKind("savings")).toBe(true);
    expect(bankAisSavingsFlagForKind("bausparen")).toBe(true);
    expect(bankAisSavingsFlagForKind("cash")).toBeUndefined();
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "unknown")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("other", "unknown")).toBe(true);
    expect(bankAisAccountCanHostRemoteKind("btc_wallet", "unknown")).toBe(
      false,
    );
    expect(bankAisAccountCanHostRemoteKind("receivable", "unknown")).toBe(
      false,
    );
    expect(bankAisSyncDestinationForRemote("unknown")).toBe("actuals");
    expect(bankAisAccountCanHostRemoteKind("bank_cash", "bausparen")).toBe(
      true,
    );
    expect(bankAisHostKindForScope("depot")).toBe("depot");
    expect(bankAisHostKindForScope("cash")).toBe("cash");
    expect(bankAisHostKindForScope("card")).toBe("card");
    expect(bankAisHostKindForScope("bausparen")).toBe("bausparen");
    expect(bankAisHostKindForScope("loan")).toBe("loan");
    expect(bankAisHostKindForScope("membership")).toBe("membership");
  });

  it("picks Termineinlage by name when Giro shares the last 4", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          {
            id: "giro",
            name: "VR Bank Cash · MB · 0042",
            ibanLast4: "0042",
            accountType: "bank_cash",
            ownerLabel: "Max Beispiel",
          },
          {
            id: "save",
            name: "Termineinlage",
            ibanLast4: "0042",
            accountType: "bank_cash",
            ownerLabel: "Max Beispiel",
          },
        ],
        ibanMasked: "DE06••••0042",
        kind: "savings",
        holderName: "Max Beispiel",
        displayName: "Termineinlage",
      }),
    ).toBe("save");
  });

  it("reconnects a revoked Termineinlage at the same bank", () => {
    expect(
      matchRevokedAisAccount({
        live: {
          providerAccountId: "99",
          ibanMasked: "DE06••••0042",
          remoteKind: "savings",
          institutionId: "VR",
        },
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
        cash: [{ id: "term-1", accountType: "bank_cash" }],
      }),
    ).toBe("term-1");
  });

  it("does not pin savings onto a Giro that only shares last 4", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          {
            id: "giro",
            name: "VR Bank Cash · MB · 0042",
            ibanLast4: "0042",
            accountType: "bank_cash",
          },
        ],
        ibanMasked: "DE06••••0042",
        kind: "savings",
        displayName: "Termineinlage",
      }),
    ).toBeNull();
  });

  it("links a unique unused depot shell without IBAN", () => {
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          { id: "giro", accountType: "bank_cash", ibanLast4: "0043" },
          { id: "depot-1", accountType: "bank_portfolio" },
        ],
        kind: "depot",
        displayName: "DirektDepot",
      }),
    ).toBe("depot-1");
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          { id: "giro", accountType: "bank_cash", ibanLast4: "0043" },
          { id: "depot-1", accountType: "bank_portfolio" },
        ],
        kind: "depot",
        displayName: "DirektDepot",
        holderName: "Nina Beispiel",
      }),
    ).toBeNull();
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          {
            id: "nb",
            accountType: "bank_portfolio",
            ownerLabel: "Nina Beispiel",
          },
          {
            id: "mb",
            accountType: "bank_portfolio",
            ownerLabel: "Max Beispiel",
          },
        ],
        kind: "depot",
        holderName: "Nina Beispiel",
      }),
    ).toBe("nb");
    expect(
      matchCaptainAccountForAisRemote({
        cash: [
          {
            id: "nb",
            accountType: "bank_portfolio",
            ownerLabel: "Nina Beispiel",
          },
          {
            id: "og2",
            accountType: "bank_portfolio",
            ownerLabel: "Nina Beispiel",
          },
        ],
        kind: "depot",
        holderName: "Nina Beispiel",
      }),
    ).toBeNull();
  });

  it("does not last4-glue a Kreditkartenkonto onto Kontokorrent", () => {
    const giro = {
      id: "giro",
      name: "Kontokorrent",
      ibanLast4: "0042",
      accountType: "bank_cash",
    };
    expect(
      matchCaptainAccountForAisRemote({
        cash: [giro],
        ibanMasked: "DE06••••0042",
        kind: "cash",
        displayName: "Kontokorrent",
      }),
    ).toBe("giro");
    expect(
      matchCaptainAccountForAisRemote({
        cash: [giro],
        ibanMasked: "DE06••••0042",
        kind: "cash",
        displayName: "Kreditkartenkonto",
      }),
    ).toBeNull();
    expect(
      matchCaptainAccountForAisRemote({
        cash: [giro],
        ibanMasked: "DE06••••0042",
        kind: "card",
        displayName: "Kreditkartenkonto",
      }),
    ).toBeNull();
  });
});

describe("bankAisRemotesGluedOntoCashHost", () => {
  it("unglues a Kreditkartenkonto that shares the Giro row", () => {
    const cash = {
      id: "giro",
      status: "linked" as const,
      accountId: "cash-1",
      remoteKind: "cash" as const,
      remoteDisplayName: "Kontokorrent",
    };
    const card = {
      id: "card",
      status: "linked" as const,
      accountId: "cash-1",
      remoteKind: "cash" as const,
      remoteDisplayName: "Kreditkartenkonto",
    };
    expect(bankAisRemotesGluedOntoCashHost([cash, card])).toEqual(["card"]);
    expect(bankAisRemoteIsGluedOntoCashHost(card, [cash, card])).toBe(true);
    expect(bankAisRemoteIsGluedOntoCashHost(cash, [cash, card])).toBe(false);
    expect(
      bankAisRemotesGluedOntoCashHost([
        cash,
        {
          ...card,
          remoteKind: "card",
        },
      ]),
    ).toEqual([]);
  });

  it("leaves a card alone on its own captain row", () => {
    expect(
      bankAisRemotesGluedOntoCashHost([
        {
          id: "card",
          status: "linked",
          accountId: "card-1",
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toEqual([]);
  });

  it("does not unglue a depot that shares a row with a stray Giro", () => {
    expect(
      bankAisRemotesGluedOntoCashHost([
        {
          id: "depot",
          status: "linked",
          accountId: "depot-1",
          remoteKind: "depot",
          remoteDisplayName: "Depot",
        },
        {
          id: "giro",
          status: "linked",
          accountId: "depot-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
      ]),
    ).toEqual([]);
  });

  it("ignores revoked cash siblings", () => {
    expect(
      bankAisRemotesGluedOntoCashHost([
        {
          id: "old",
          status: "revoked",
          accountId: "cash-1",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          remoteKind: "card",
          remoteDisplayName: "Visa",
        },
      ]),
    ).toEqual([]);
  });
});

describe("bankAisHostsReservedForOtherRemotes", () => {
  it("lets a second Giro on the same IBAN reuse the host", () => {
    expect([
      ...bankAisHostsReservedForOtherRemotes(
        [
          {
            accountId: "cash-nb",
            ibanMasked: "DE33••••3307",
            remoteKind: "cash",
            remoteHolderName: "Nina Beispiel",
          },
        ],
        {
          ibanMasked: "DE33••••3307",
          kind: "cash",
          holderName: "Nina Beispiel",
        },
      ),
    ]).toEqual([]);
  });

  it("keeps a card host reserved when the incoming remote is Giro", () => {
    expect([
      ...bankAisHostsReservedForOtherRemotes(
        [
          {
            accountId: "card-nb",
            ibanMasked: "DE35••••0043",
            remoteKind: "card",
            remoteHolderName: "Nina Beispiel",
          },
        ],
        {
          ibanMasked: "DE52••••0043",
          kind: "cash",
          holderName: "Nina Beispiel",
        },
      ),
    ]).toEqual(["card-nb"]);
  });

  it("keeps Termineinlage reserved when Giro only shares last-4", () => {
    expect(bankAisNormalizedFullMask("DE33••••3307")).toBe("DE33••••3307");
    expect(bankAisNormalizedFullMask("3307")).toBeNull();
    expect(
      bankAisRemotesShareCashHost(
        { ibanMasked: "DE33••••3307" },
        { ibanMasked: "DE12••••3307" },
      ),
    ).toBe(false);
    expect([
      ...bankAisHostsReservedForOtherRemotes(
        [
          {
            accountId: "cash-term",
            ibanMasked: "DE12••••3307",
            remoteKind: "cash",
            remoteHolderName: "Nina Beispiel",
          },
        ],
        {
          ibanMasked: "DE33••••3307",
          kind: "cash",
          holderName: "Nina Beispiel",
        },
      ),
    ]).toEqual(["cash-term"]);
  });
});

describe("bankAisShouldRevokeSibling", () => {
  it("keeps a live card when Giro is linked on the same row", () => {
    expect(
      bankAisShouldRevokeSibling({
        status: "linked",
        providerAccountId: "card-9",
        keepProviderAccountId: "giro-1",
      }),
    ).toBe(false);
    expect(
      bankAisShouldRevokeSibling({
        status: "pending",
        providerAccountId: "old",
        keepProviderAccountId: "giro-1",
      }),
    ).toBe(true);
    expect(
      bankAisShouldRevokeSibling({
        status: "linked",
        providerAccountId: "giro-1",
        keepProviderAccountId: "giro-1",
      }),
    ).toBe(true);
  });
});

describe("bankAisAddScopeNeedsFreshImport", () => {
  it("opens a new SECURITY import when the cash login has no depot", () => {
    expect(
      bankAisAddScopeNeedsFreshImport("depot", [
        {
          status: "linked",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
      ]),
    ).toBe(true);
    expect(
      bankAisAddScopeNeedsFreshImport("depot", [
        {
          status: "linked",
          remoteKind: "depot",
          remoteDisplayName: "DirektDepot",
        },
      ]),
    ).toBe(false);
  });
});

describe("planBankAisRemoveScopes", () => {
  const live = [
    { id: "giro", remoteKind: "cash" as const, providerAccountId: "1" },
    { id: "depot", remoteKind: "depot" as const, providerAccountId: "2" },
  ];

  it("refuses while the bank connection or categorization is not ready", () => {
    expect(
      planBankAisRemoveScopes({
        ready: false,
        categorizationPending: false,
        live,
        vendorAccountIds: ["1", "2"],
        scopes: ["depot"],
      }).refusal,
    ).toBe("busy");
    expect(
      planBankAisRemoveScopes({
        ready: true,
        categorizationPending: true,
        live,
        vendorAccountIds: ["1", "2"],
        scopes: ["depot"],
      }).refusal,
    ).toBe("busy");
  });

  it("refuses the last Westara type and the last vendor account", () => {
    expect(
      planBankAisRemoveScopes({
        ready: true,
        categorizationPending: false,
        live,
        vendorAccountIds: ["1", "2"],
        scopes: ["cash", "depot"],
      }).refusal,
    ).toBe("last_type");
    expect(
      planBankAisRemoveScopes({
        ready: true,
        categorizationPending: false,
        live,
        vendorAccountIds: ["2"],
        scopes: ["depot"],
      }).refusal,
    ).toBe("last_account");
  });

  it("keeps earlier deletes when a later account delete fails", () => {
    const plan = planBankAisRemoveScopes({
      ready: true,
      categorizationPending: false,
      live,
      vendorAccountIds: ["1", "2", "3"],
      scopes: ["depot"],
    });
    expect(plan.refusal).toBeNull();
    expect(plan.targets.map((row) => row.connectionId)).toEqual(["depot"]);
    const withUnknown = planBankAisRemoveScopes({
      ready: true,
      categorizationPending: false,
      live: [
        ...live,
        { id: "unclear", remoteKind: "unknown", providerAccountId: "9" },
      ],
      vendorAccountIds: ["1", "2", "9"],
      scopes: ["cash"],
    });
    expect(withUnknown.refusal).toBeNull();
    expect(withUnknown.targets.map((row) => row.connectionId)).toEqual([
      "giro",
    ]);
    expect(
      planBankAisRemoveScopes({
        ready: true,
        categorizationPending: false,
        live: [
          { id: "giro", remoteKind: "cash", providerAccountId: "1" },
          { id: "unclear", remoteKind: "unknown", providerAccountId: "9" },
        ],
        vendorAccountIds: ["1", "9"],
        scopes: ["cash"],
      }).refusal,
    ).toBe("last_type");
    expect(bankAisRemoveScopeRowRevoked("gone")).toBe(true);
    expect(bankAisRemoveScopeRowRevoked("deleted")).toBe(true);
    expect(bankAisRemoveScopeRowRevoked("failed")).toBe(false);
    expect(bankAisRemoveScopeRowRevoked("busy")).toBe(false);
  });
});

describe("bankAisAddScopeShouldSkipSameLoginUpdate", () => {
  it("never starts a second import for a leftover type", () => {
    for (const requested of ["cash", "card", "depot", "membership"] as const) {
      for (const login of [false, true, null] as const) {
        expect(
          bankAisAddScopeShouldSkipSameLoginUpdate({
            requested,
            loginIsPaymentInterfaceOnly: login,
            sameLoginUpdateAlreadyTried: true,
          }),
        ).toBe(false);
      }
    }
  });

  it("stamps a missing type only after a finished FinTS ask or a finished form", () => {
    expect(
      bankAisAddScopeFinishedWithoutForm({
        linked: false,
        ready: true,
      }),
    ).toBe("consent_cannot_add");
    expect(
      bankAisAddScopeFinishedWithoutForm({
        linked: false,
        ready: false,
      }),
    ).toBe("still_importing");
    expect(
      bankAisAddScopeFinishedWithoutForm({
        linked: true,
        ready: true,
      }),
    ).toBe("linked");
  });

  it("hides the pending marker from hub chrome and keeps it persistable", () => {
    const marker = bankAisAddScopePendingMarker("card");
    expect(marker).toBe("bankais.add_scope:card");
    expect(parseBankAisAddScopePending(marker)).toBe("card");
    expect(bankAisIsAddScopePendingMarker(marker)).toBe(true);
    expect(bankAisDisplayError(marker)).toBeNull();
    expect(bankAisPersistableLastError(marker)).toBe(marker);
    expect(bankAisLastErrorCanHoldAddScopePending(null)).toBe(true);
    expect(bankAisLastErrorCanHoldAddScopePending(BANK_AIS_MAP_SKIPPED)).toBe(
      false,
    );
    expect(bankAisLastErrorCanHoldAddScopePending(marker)).toBe(true);
    const absent = bankAisScopeAbsentMarker(
      "membership",
      new Date("2026-09-21T12:00:00.000Z"),
    );
    expect(absent).toBe("bankais.scope_absent:membership:2026-09-21");
    expect(parseBankAisScopeAbsent(absent)).toBe("membership");
    expect(parseBankAisScopeAbsent("bankais.scope_absent:membership")).toBe(
      "membership",
    );
    expect(bankAisDisplayError(absent)).toBeNull();
    expect(bankAisPersistableLastError(absent)).toBe(absent);
    expect(bankAisLastErrorCanHoldAddScopePending(absent)).toBe(true);
    expect(bankAisScopesNotOnLogin([{ lastError: absent }])).toEqual([
      "membership",
    ]);
    const combined = bankAisLastErrorWithPendingAdd(absent, "card");
    expect(parseBankAisAddScopePending(combined)).toBe("card");
    expect(parseBankAisAddScopesPending(combined)).toEqual(["card"]);
    const both = bankAisLastErrorWithPendingAdds(absent, ["card", "depot"]);
    expect(parseBankAisAddScopesPending(both)).toEqual(["card", "depot"]);
    expect(bankAisLastErrorWithoutPendingScopes(both, ["card", "depot"])).toBe(
      absent,
    );
    expect(parseBankAisScopesAbsent(combined)).toEqual(["membership"]);
    expect(
      bankAisLastErrorWithScopeAbsent(
        combined,
        "depot",
        new Date("2026-09-22T00:00:00.000Z"),
      ),
    ).toContain("bankais.scope_absent:membership:2026-09-21");
    const refused = "bankais.scope_absent:card:2026-09-22";
    expect(
      bankAisCashHolenLastError({
        previous: `bankais.download_failed:9|${refused}`,
        fetchedRowCount: 2,
      }),
    ).toBe(refused);
    expect(
      bankAisCashHolenLastError({
        previous: `bankais.download_failed:9|${refused}`,
        fetchedRowCount: 0,
      }),
    ).toBe(`bankais.download_failed:9|${refused}`);
    expect(bankAisDisplayError("bankais.sign_in")).toBeNull();
    expect(
      bankAisDisplayError("Bank did not return bookings|bankais.sign_in"),
    ).toBe("Bank did not return bookings");
    expect(
      bankAisLastErrorWithSignIn("bankais.scope_absent:card:2026-09-22", true),
    ).toBe("bankais.scope_absent:card:2026-09-22|bankais.sign_in");
    expect(
      bankAisIsSignInMarker(
        bankAisLastErrorWithSignIn(
          "bankais.scope_absent:card:2026-09-22|bankais.sign_in",
          false,
        ),
      ),
    ).toBe(false);
    expect(
      bankAisLastErrorWithScopeAbsent(
        "bankais.download_failed:9",
        "card",
        new Date("2026-09-22T00:00:00.000Z"),
      ),
    ).toContain("bankais.download_failed:9");
    expect(bankAisLastErrorWithoutPendingScopes(combined, ["card"])).toBe(
      absent,
    );
    expect(
      bankAisScopesToAdd(
        ["cash", "card"],
        [{ status: "linked", remoteKind: "cash" }],
      ),
    ).toEqual(["card"]);
  });

  it("does not open another import after a silent membership update", () => {
    expect(
      bankAisAddScopeSilentResult({
        requested: "membership",
        linked: false,
      }),
    ).toBe("needs_sign_in");
    expect(
      bankAisAddScopeSilentResult({
        requested: "membership",
        linked: true,
      }),
    ).toBe("linked");
    expect(
      bankAisAddScopeSilentResult({ requested: "card", linked: false }),
    ).toBe("needs_sign_in");
    expect(
      bankAisAddScopeSilentResult({ requested: "depot", linked: false }),
    ).toBe("needs_sign_in");
    expect(
      bankAisAddScopeAfterUserForm({ requested: "depot", linked: false }),
    ).toBe("absent");
    expect(
      bankAisAddScopeAfterUserForm({ requested: "depot", linked: true }),
    ).toBe("linked");
  });
});

describe("bankAis leftover scopes", () => {
  it("offers leftover clusters after a cash login", () => {
    const cash = {
      status: "linked" as const,
      remoteKind: "cash" as const,
      remoteDisplayName: "Kontokorrent",
      vendorConnectionId: "42",
    };
    const depot = {
      status: "linked" as const,
      remoteKind: "depot" as const,
      remoteDisplayName: "Depot",
      vendorConnectionId: "42",
    };
    const card = {
      status: "linked" as const,
      remoteKind: "card" as const,
      remoteDisplayName: "Kreditkartenkonto",
      vendorConnectionId: "42",
    };
    expect(bankAisAddMoreScopes([cash]).includes("depot")).toBe(true);
    expect(bankAisAddMoreScopes([cash, depot]).includes("depot")).toBe(false);
    expect(
      bankAisAddMoreScopes([{ ...cash, vendorConnectionId: null }]).includes(
        "depot",
      ),
    ).toBe(false);
    expect(bankAisVendorGroupHasRemoteKind([cash, depot], "depot")).toBe(true);
    expect(bankAisAddMoreScopes([cash])).toEqual([
      "depot",
      "card",
      "bausparen",
      "loan",
      "membership",
    ]);
    expect(bankAisAddMoreScopes([cash, depot, card])).toEqual([
      "bausparen",
      "loan",
      "membership",
    ]);
    expect(
      bankAisAddMoreScopes([
        {
          ...cash,
          lastError: "bankais.scope_absent:membership",
        },
      ]),
    ).toEqual(["depot", "card", "bausparen", "loan"]);
    expect(bankAisAddMoreScopes([depot])).toEqual([
      "cash",
      "card",
      "bausparen",
      "loan",
      "membership",
    ]);
    expect(
      bankAisAddMoreScopes([{ ...cash, supportedScopes: ["cash"] }]),
    ).toEqual([]);
    expect(
      bankAisAddMoreScopes([
        {
          ...cash,
          remoteDisplayName: "Kreditkartenkonto",
          supportedScopes: [
            "cash",
            "depot",
            "card",
            "bausparen",
            "loan",
            "membership",
          ],
        },
      ]).includes("card"),
    ).toBe(false);
    expect(
      bankAisVendorGroupAddMoreTargetId([
        { id: "err", status: "error", vendorConnectionId: "42" },
        { id: "ok", status: "linked", vendorConnectionId: "42" },
      ]),
    ).toBe("ok");
    expect(
      bankAisVendorGroupAddMoreTargetId([
        { id: "err", status: "error", vendorConnectionId: "42" },
      ]),
    ).toBeNull();
    expect(bankAisScopeAlreadyLinked([cash], "bausparen")).toBe(false);
    expect(
      bankAisScopeAlreadyLinked(
        [
          {
            status: "linked",
            remoteKind: "bausparen",
            remoteDisplayName: "Bausparen",
          },
        ],
        "bausparen",
      ),
    ).toBe(true);
    expect(bankAisScopeAlreadyLinked([card], "card")).toBe(true);
    expect(bankAisLinkedScopes([cash, depot])).toEqual(["cash", "depot"]);
    expect(bankAisLinkedScopes([card])).toEqual(["card"]);
    expect(bankAisLinkedScopes([])).toEqual([]);
    expect(bankAisRenewScopes([cash, depot])).toEqual(["cash", "depot"]);
    expect(bankAisRenewScopes([depot])).toEqual(["depot"]);
    expect(bankAisRenewScopes([])).toEqual(["cash"]);
    expect(bankAisPlanConnectScopes(["cash", "card", "cash"]).first).toBe(
      "cash",
    );
    expect(bankAisPlanConnectScopes(["cash", "card"]).queue).toEqual(["card"]);
    expect(bankAisPlanConnectScopes(["card", "loan"]).first).toBe("card");
    expect(bankAisPlanConnectScopes(["card", "loan"]).queue).toEqual(["loan"]);
    expect(bankAisPlanConnectScopes(["membership"]).first).toBe("membership");
    expect(bankAisPlanConnectScopes(["membership"]).queue).toEqual([]);
    expect(bankAisPlanConnectScopes(["depot", "card"]).first).toBe("depot");
    expect(bankAisPlanConnectScopes(["depot", "cash"]).first).toBe("cash");
    expect(bankAisPlanConnectScopes(["depot", "cash"]).queue).toEqual([
      "depot",
    ]);
  });

  it("diverts leftover types onto the live login instead of a second import", () => {
    const cash = {
      id: "ok",
      status: "linked" as const,
      institutionId: "123",
      provider: "finapi" as const,
      vendorConnectionId: "42",
      requisitionId: "wf-1",
      remoteKind: "cash" as const,
      remoteDisplayName: "Giro",
      supportedScopes: null,
    };
    expect(
      bankAisLiveVendorGroupForInstitution([cash], { institutionId: "123" }),
    ).toEqual([cash]);
    expect(
      bankAisLiveVendorGroupForInstitution([cash], {
        institutionId: "123",
        provider: "banksapi",
      }),
    ).toEqual([]);
    expect(
      bankAisPlanInstitutionConnect({
        selected: ["cash", "depot"],
        liveGroup: [cash],
      }),
    ).toMatchObject({
      mode: "add-more",
      first: "depot",
      queue: [],
      alreadyOn: ["cash"],
      targetConnectionId: "ok",
    });
    expect(
      bankAisPlanInstitutionConnect({
        selected: ["cash"],
        liveGroup: [cash],
      }),
    ).toMatchObject({
      mode: "already-on",
      first: null,
      alreadyOn: ["cash"],
      addMoreScopes: expect.arrayContaining(["depot", "card"]),
      targetConnectionId: "ok",
    });
    expect(
      bankAisPlanInstitutionConnect({
        selected: ["card", "loan"],
        liveGroup: [],
      }),
    ).toMatchObject({
      mode: "import",
      first: "card",
      queue: ["loan"],
      targetConnectionId: null,
    });
    const err = new BankAisAlreadyLinkedError("ok", ["depot", "card"]);
    expect(err.code).toBe("SCOPE_ALREADY_LINKED");
    expect(err.connectionId).toBe("ok");
    expect(err.missingScopes).toEqual(["depot", "card"]);
  });
});

describe("bankAisRelinkTargetForManualAccount", () => {
  const vr = "Musterbank eG";
  const depot = {
    id: "depot-live",
    status: "linked" as const,
    vendorConnectionId: "42",
    requisitionId: "wf-1",
    institutionName: vr,
    ibanMasked: "DE11••••9900",
    accountId: "depot-1",
  };
  const cashRevoked = {
    id: "cash-revoked",
    status: "revoked" as const,
    vendorConnectionId: "42",
    requisitionId: "wf-1",
    institutionName: vr,
    ibanMasked: "DE00••••0042",
    accountId: "giro-1",
  };

  it("points Manual rows at the leftover live login", () => {
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "giro-1",
          accountType: "bank_cash",
          institutionName: vr,
          ibanLast4: "0042",
        },
        connections: [depot, cashRevoked],
      }),
    ).toEqual({ connectionId: "depot-live", mode: "map" });
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "card-1",
          accountType: "bank_cash",
          institutionName: vr,
        },
        connections: [depot, cashRevoked],
      }),
    ).toEqual({ connectionId: "depot-live", mode: "map" });
  });

  it("skips rows that are already live-linked", () => {
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "depot-1",
          accountType: "bank_portfolio",
          hasBankLink: true,
          institutionName: vr,
        },
        connections: [depot, cashRevoked],
      }),
    ).toBeNull();
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "depot-1",
          accountType: "bank_portfolio",
          connectionStatus: "connected",
          institutionName: vr,
        },
        connections: [depot, cashRevoked],
      }),
    ).toBeNull();
  });

  it("prefers IBAN when two live logins share a bank name", () => {
    const other = {
      ...depot,
      id: "other-live",
      vendorConnectionId: "99",
      requisitionId: "wf-2",
      ibanMasked: "DE22••••1234",
      accountId: "other-1",
    };
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "giro-1",
          accountType: "bank_cash",
          institutionName: vr,
          ibanLast4: "0042",
        },
        connections: [depot, other, cashRevoked],
      }),
    ).toEqual({ connectionId: "depot-live", mode: "map" });
  });

  it("does not start a second connect from petty cash with no bank identity", () => {
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "box-1",
          accountType: "bank_cash",
          institutionName: null,
        },
        connections: [depot],
      }),
    ).toBeNull();
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "btc-1",
          accountType: "btc_wallet",
          institutionName: vr,
        },
        connections: [depot],
      }),
    ).toBeNull();
  });

  it("opens Add more when the live login never imported this type", () => {
    const card = {
      ...depot,
      id: "card-live",
      remoteKind: "card" as const,
      accountId: "card-1",
      ibanMasked: "DE00••••0042",
    };
    const depotOnly = {
      ...depot,
      remoteKind: "depot" as const,
    };
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "giro-1",
          accountType: "bank_cash",
          institutionName: vr,
          ibanLast4: "0042",
        },
        connections: [depotOnly, card],
      }),
    ).toEqual({ connectionId: "depot-live", mode: "add-more" });
    expect(
      bankAisRelinkTargetForManualAccount({
        account: {
          id: "share-1",
          accountType: "other",
          institutionName: vr,
          ibanLast4: "0042",
        },
        connections: [depotOnly, card],
      }),
    ).toEqual({ connectionId: "depot-live", mode: "add-more" });
  });

  it("keeps the matched login without Link or Connect when nothing is left", () => {
    const card = {
      ...depot,
      id: "card-live",
      remoteKind: "card" as const,
      accountId: "card-1",
      ibanMasked: "DE00••••0042",
      supportedScopes: ["depot", "card"] as const,
    };
    const depotOnly = {
      ...depot,
      remoteKind: "depot" as const,
      supportedScopes: ["depot", "card"] as const,
    };
    const giro = bankAisRelinkTargetForManualAccount({
      account: {
        id: "giro-1",
        accountType: "bank_cash",
        institutionName: vr,
        ibanLast4: "0042",
      },
      connections: [depotOnly, card],
    });
    expect(giro).toEqual({ connectionId: "depot-live", mode: null });
    expect(bankAisRelinkHasAction(giro)).toBe(false);
    expect(bankAisManualHubBankAction(giro)).toBe("none");
    const share = bankAisRelinkTargetForManualAccount({
      account: {
        id: "share-1",
        accountType: "other",
        institutionName: vr,
        ibanLast4: "0042",
      },
      connections: [depotOnly, card],
    });
    expect(share).toEqual({ connectionId: "depot-live", mode: null });
    expect(bankAisManualHubBankAction(share)).toBe("none");
    expect(bankAisManualHubBankAction(null)).toBe("connect");
    expect(
      bankAisManualHubBankAction({
        connectionId: "depot-live",
        mode: "add-more",
      }),
    ).toBe("link");
  });
});

describe("bankAisAddMoreScopesForAccountType", () => {
  it("keeps cash leftovers off a membership row", () => {
    expect(
      bankAisAddMoreScopesForAccountType("loan", [
        "cash",
        "loan",
        "membership",
      ]),
    ).toEqual(["loan"]);
    expect(
      bankAisAddMoreScopesForAccountType("membership", ["cash", "membership"]),
    ).toEqual(["membership"]);
    expect(
      bankAisAddMoreScopesForAccountType("other", ["cash", "membership"]),
    ).toEqual(["membership"]);
    expect(
      bankAisAddMoreScopesForAccountType("bank_cash", ["cash", "membership"]),
    ).toEqual(["cash"]);
    expect(
      bankAisAddMoreScopesForAccountType("bank_portfolio", ["cash"]),
    ).toEqual([]);
    expect(
      bankAisSortAddMoreScopesForAccount(["membership", "cash"], "bank_cash"),
    ).toEqual(["cash", "membership"]);
  });
});

describe("bankAisRelinkOffer", () => {
  it("prefers assign when a revoked product can be restored", () => {
    expect(
      bankAisRelinkOffer({
        accountType: "bank_cash",
        group: [
          {
            id: "depot-live",
            status: "linked",
            vendorConnectionId: "42",
            requisitionId: "wf-1",
            institutionName: "VR",
            ibanMasked: null,
            accountId: "depot-1",
            providerAccountId: "pa-d",
            remoteKind: "depot",
            remoteDisplayName: "Depot",
            lastError: null,
          },
          {
            id: "cash-revoked",
            status: "revoked",
            vendorConnectionId: "42",
            requisitionId: "wf-1",
            institutionName: "VR",
            ibanMasked: "DE00••••0042",
            accountId: "giro-1",
            providerAccountId: "pa-c",
            remoteKind: "cash",
            remoteDisplayName: "Giro",
            lastError: null,
          },
        ],
      }),
    ).toBe("map");
  });
});

describe("bankAisMapSheetConnections", () => {
  it("keeps revoked siblings of the live login on rematch", () => {
    const live = {
      id: "depot",
      status: "linked" as const,
      vendorConnectionId: "42",
      requisitionId: "wf-1",
      accountId: "depot-1",
      providerAccountId: "pa-d",
    };
    const revoked = {
      id: "giro",
      status: "revoked" as const,
      vendorConnectionId: "42",
      requisitionId: "wf-1",
      accountId: null,
      providerAccountId: null,
    };
    const other = {
      id: "old",
      status: "revoked" as const,
      vendorConnectionId: "7",
      requisitionId: "wf-old",
    };
    expect(
      bankAisMapSheetConnections([live, revoked, other], "depot", false),
    ).toEqual([live]);
    expect(
      bankAisMapSheetConnections([live, revoked, other], "depot", true).map(
        (row) => row.id,
      ),
    ).toEqual(["depot", "giro"]);
    expect(
      listBankAisOriginSiblings([live, revoked], "depot", {
        includeRevokedSiblings: true,
      }).map((row) => row.id),
    ).toEqual(["depot", "giro"]);
    expect(listBankAisOriginSiblings([live, revoked], "depot")).toEqual([live]);
    expect(
      bankAisCanRelinkRevoked({
        status: "revoked",
        accountId: "giro-1",
      }),
    ).toBe(true);
    expect(
      bankAisCanRelinkRevoked({
        status: "revoked",
        accountId: "giro-1",
        disconnectScheduledAt: "2026-09-19T10:00:00.000Z",
      }),
    ).toBe(false);
    expect(
      bankAisGroupMayRematch([
        { id: "depot", status: "linked", accountId: "depot-1" },
        {
          id: "giro",
          status: "revoked",
          accountId: "giro-1",
          providerAccountId: "pa-1",
        },
      ]),
    ).toBe(true);
    expect(
      bankAisVendorGroupHasRelinkableRevoked(live, [
        live,
        { ...revoked, accountId: "giro-1" },
      ]),
    ).toBe(true);
    expect(
      bankAisLiveGroupRelinkTargetId([
        {
          ...live,
          accountId: "depot-1",
          providerAccountId: "pa-d",
        },
        {
          ...revoked,
          accountId: "giro-1",
          providerAccountId: "pa-g",
        },
      ]),
    ).toBe("depot");
    expect(
      bankAisLiveGroupRelinkTargetId([
        {
          ...live,
          accountId: "depot-1",
          providerAccountId: "pa-d",
        },
      ]),
    ).toBeNull();
  });
});

describe("bankAisShouldAutoCreateSoleRemote", () => {
  it("creates a sole cash remote and skips membership", () => {
    expect(
      bankAisShouldAutoCreateSoleRemote({
        createCaptainAccounts: true,
        remoteCount: 1,
        existingAccountId: null,
        kind: "cash",
      }),
    ).toBe(true);
    expect(
      bankAisShouldAutoCreateSoleRemote({
        createCaptainAccounts: true,
        remoteCount: 1,
        existingAccountId: null,
        kind: "depot",
      }),
    ).toBe(true);
    expect(
      bankAisShouldAutoCreateSoleRemote({
        createCaptainAccounts: true,
        remoteCount: 1,
        existingAccountId: null,
        kind: "membership",
      }),
    ).toBe(false);
    expect(
      bankAisShouldAutoCreateSoleRemote({
        createCaptainAccounts: true,
        remoteCount: 1,
        existingAccountId: null,
        kind: "unknown",
      }),
    ).toBe(false);
    expect(
      bankAisShouldAutoCreateSoleRemote({
        createCaptainAccounts: true,
        remoteCount: 3,
        existingAccountId: null,
        kind: "cash",
      }),
    ).toBe(false);
  });
});

describe("pickUniqueAisIbanSibling", () => {
  // Synthetic IBANs only (L-33) — test vectors, no customer data.
  const GIRO = "DE89370400440532013000";
  const OTHER = "DE52123456780000013000";

  it("returns the only full-IBAN twin", () => {
    expect(
      pickUniqueAisIbanSibling({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", iban: GIRO, ibanLast4: "3000" },
          { id: "twin", iban: GIRO, ibanLast4: "3000" },
        ],
      })?.id,
    ).toBe("twin");
  });

  it("never pairs on a last-4 alone", () => {
    expect(
      pickUniqueAisIbanSibling({
        accountId: "keep",
        ibanLast4: "0043",
        cash: [
          { id: "keep", ibanLast4: "0043" },
          { id: "twin", ibanLast4: "0043" },
        ],
      }),
    ).toBeNull();
    expect(
      pickUniqueAisIbanSibling({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", iban: GIRO, ibanLast4: "3000" },
          { id: "last4-only", ibanLast4: "3000" },
        ],
      }),
    ).toBeNull();
  });

  it("returns null when two other rows share the full IBAN", () => {
    expect(
      pickUniqueAisIbanSibling({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", iban: GIRO },
          { id: "a", iban: GIRO },
          { id: "b", iban: GIRO },
        ],
      }),
    ).toBeNull();
  });

  it("lists every full-IBAN twin when more than one extra exists", () => {
    expect(
      listAisDuplicateAccountSiblings({
        accountId: "keep",
        iban: GIRO,
        cash: [
          { id: "keep", iban: GIRO },
          { id: "a", iban: GIRO },
          { id: "b", iban: GIRO },
        ],
      }).map((row) => row.id),
    ).toEqual(["a", "b"]);
  });

  it("returns null when full IBANs disagree", () => {
    expect(
      pickUniqueAisIbanSibling({
        accountId: "keep",
        iban: GIRO,
        ibanLast4: "3000",
        cash: [
          { id: "keep", iban: GIRO, ibanLast4: "3000" },
          { id: "other", iban: OTHER, ibanLast4: "3000" },
        ],
      }),
    ).toBeNull();
  });

  it("returns null when native currencies disagree", () => {
    expect(
      pickUniqueAisIbanSibling({
        accountId: "keep",
        iban: GIRO,
        currency: "EUR",
        cash: [
          { id: "keep", iban: GIRO, nativeCurrency: "EUR" },
          { id: "twin", iban: GIRO, nativeCurrency: "CHF" },
        ],
      }),
    ).toBeNull();
  });

  it("keeps the legacy last-4 helper for map-sheet hints only", () => {
    expect(
      listAisIbanSiblings({
        accountId: "keep",
        ibanLast4: "0044",
        cash: [
          { id: "keep", ibanLast4: "0044" },
          { id: "a", ibanLast4: "0044" },
        ],
      }).map((row) => row.id),
    ).toEqual(["a"]);
  });
});

describe("listAisDuplicateAccountSiblings · provider switch regression", () => {
  // Synthetic: one Volksbank login (new provider) exposes 5 products that all
  // report the Giro IBAN, plus the old provider's Giro row. L-33: no real data.
  const GIRO = "DE89370400440532013000";
  const newLogin = "vendor-new";
  const oldLogin = "vendor-old";
  const link = (remoteKind: string, vendorKey: string) => [
    { remoteKind, vendorKey },
  ];
  const cash = [
    { id: "new-giro", iban: GIRO, aisLinks: link("cash", newLogin) },
    { id: "new-card", iban: GIRO, aisLinks: link("card", newLogin) },
    { id: "new-savings", iban: GIRO, aisLinks: link("savings", newLogin) },
    { id: "new-term", iban: GIRO, aisLinks: link("savings", newLogin) },
    { id: "new-shares", iban: GIRO, aisLinks: link("membership", newLogin) },
    { id: "old-giro", iban: GIRO, aisLinks: link("cash", oldLogin) },
  ];

  it("offers only the old Giro as twin of the new Giro", () => {
    expect(
      listAisDuplicateAccountSiblings({ accountId: "new-giro", cash }).map(
        (row) => row.id,
      ),
    ).toEqual(["old-giro"]);
    expect(
      listAisDuplicateAccountSiblings({ accountId: "old-giro", cash }).map(
        (row) => row.id,
      ),
    ).toEqual(["new-giro"]);
  });

  it("never offers a sub-product that carries the parent IBAN", () => {
    for (const id of ["new-card", "new-savings", "new-term", "new-shares"]) {
      expect(listAisDuplicateAccountSiblings({ accountId: id, cash })).toEqual(
        [],
      );
    }
    expect(aisAccountsWithUntrustedIban(cash)).toEqual(
      new Set(["new-card", "new-savings", "new-term", "new-shares"]),
    );
  });

  it("distrusts the IBAN when two checking rows of one login share it", () => {
    const twoGiro = [
      { id: "a", iban: GIRO, aisLinks: link("cash", newLogin) },
      { id: "b", iban: GIRO, aisLinks: link("cash", newLogin) },
      { id: "old", iban: GIRO, aisLinks: link("cash", oldLogin) },
    ];
    expect(
      listAisDuplicateAccountSiblings({ accountId: "old", cash: twoGiro }),
    ).toEqual([]);
    expect(
      pickUniqueAisIbanSibling({ accountId: "a", cash: twoGiro }),
    ).toBeNull();
  });

  it("never pairs two products of the same bank login", () => {
    expect(
      listAisDuplicateAccountSiblings({
        accountId: "x",
        cash: [
          { id: "x", iban: GIRO, aisLinks: link("cash", newLogin) },
          { id: "y", iban: "DE52123456780000013000", aisLinks: [] },
          {
            id: "z",
            iban: GIRO,
            aisLinks: [
              { remoteKind: "cash", vendorKey: oldLogin },
              { remoteKind: "cash", vendorKey: newLogin },
            ],
          },
        ],
      }),
    ).toEqual([]);
  });

  it("requires overlapping product kinds when both rows are linked", () => {
    expect(
      listAisDuplicateAccountSiblings({
        accountId: "giro",
        cash: [
          { id: "giro", iban: GIRO, aisLinks: link("cash", oldLogin) },
          { id: "spar", iban: GIRO, aisLinks: link("savings", newLogin) },
        ],
      }),
    ).toEqual([]);
  });

  it("still pairs a CSV/manual row (no link) with the linked Giro", () => {
    expect(
      listAisDuplicateAccountSiblings({
        accountId: "csv",
        cash: [
          { id: "csv", iban: GIRO },
          { id: "bank", iban: GIRO, aisLinks: link("cash", newLogin) },
        ],
      }).map((row) => row.id),
    ).toEqual(["bank"]);
  });

  it("builds links from live connections only", () => {
    const map = bankAisDuplicateLinksByAccount([
      {
        id: "c1",
        accountId: "acc",
        status: "linked",
        remoteKind: "cash",
        vendorConnectionId: "v1",
        requisitionId: "r1",
      },
      {
        id: "c2",
        accountId: "acc",
        status: "revoked",
        remoteKind: "cash",
        vendorConnectionId: "v-old",
        requisitionId: "r2",
      },
      {
        id: "c3",
        accountId: null,
        status: "linked",
        remoteKind: "cash",
        vendorConnectionId: null,
        requisitionId: "r3",
      },
    ]);
    expect(map.get("acc")).toEqual([{ remoteKind: "cash", vendorKey: "v1" }]);
    expect(map.size).toBe(1);
  });
});

describe("normalizeAisMergeDropIds", () => {
  it("dedupes, skips keep, and folds both payload shapes", () => {
    expect(
      normalizeAisMergeDropIds({
        keepAccountId: "keep",
        dropAccountId: "keep",
        dropAccountIds: ["a", "a", "keep", "b"],
      }),
    ).toEqual(["a", "b"]);
  });
});

describe("consent expiry", () => {
  const now = new Date("2026-07-15T12:00:00.000Z");

  it("detects expired access", () => {
    expect(isBankAisAccessExpired("2026-07-01T00:00:00.000Z", now)).toBe(true);
    expect(isBankAisAccessExpired("2026-08-01T00:00:00.000Z", now)).toBe(false);
  });

  it("warns within reauth window", () => {
    expect(bankAisNeedsReauthSoon("2026-07-20T00:00:00.000Z", now, 14)).toBe(
      true,
    );
    expect(bankAisNeedsReauthSoon("2026-09-01T00:00:00.000Z", now, 14)).toBe(
      false,
    );
  });
});

describe("bankAisHolenConnectionIds", () => {
  it("keeps ids when syncProviders is omitted", () => {
    expect(
      bankAisHolenConnectionIds(
        ["a", "b"],
        [
          { id: "a", provider: "finapi" },
          { id: "b", provider: "banksapi" },
        ],
        undefined,
      ),
    ).toEqual(["a", "b"]);
  });

  it("drops remotes whose provider is paused", () => {
    expect(bankAisProviderAllowsHolen("finapi", ["banksapi"])).toBe(false);
    expect(
      bankAisHolenConnectionIds(
        ["giro", "depot", "banks"],
        [
          { id: "giro", provider: "finapi" },
          { id: "depot", provider: "finapi" },
          { id: "banks", provider: "banksapi" },
        ],
        ["banksapi"],
      ),
    ).toEqual(["banks"]);
  });
});

describe("resolveBankAisToolbarState", () => {
  const now = new Date("2026-08-14T12:00:00.000Z");

  it("starts at connect when nothing is linked", () => {
    expect(resolveBankAisToolbarState([], now).phase).toBe("connect");
    expect(
      resolveBankAisToolbarState(
        [
          {
            id: "p",
            status: "pending",
            accountId: null,
            lastError: null,
            lastSyncedAt: null,
          },
        ],
        now,
      ).phase,
    ).toBe("connect");
  });

  it("asks to assign a skipped Kreditkartenkonto", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          lastSyncedAt: null,
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ],
      now,
    );
    expect(state.phase).toBe("map");
    expect(state.remapConnectionId).toBe("card");
  });

  it("gold Zuweisen for a confirmed card skip, no auto-open", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          lastSyncedAt: null,
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ],
      now,
    );
    expect(state.phase).toBe("map");
    expect(state.remapConnectionId).toBe("card");
    expect(state.canRemapSkipped).toBe(true);
    expect(
      bankAisFirstAutoOpenMapRemoteId([
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ]),
    ).toBeNull();
  });

  it("keeps Istwerte holen when two remotes share a Westara row", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "card",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ],
      now,
    );
    expect(state.phase).toBe("healthy");
    expect(state.remapConnectionId).toBe("giro");
  });

  it("asks to assign a Kreditkartenkonto still glued onto Giro", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "cash",
          remoteDisplayName: "Kontokorrent",
        },
        {
          id: "card",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "cash",
          remoteDisplayName: "Kreditkartenkonto",
        },
      ],
      now,
    );
    expect(state.phase).toBe("map");
    expect(state.remapConnectionId).toBe("card");
    expect(state.remapOpenCount).toBe(1);
  });

  it("asks to assign remotes before a fetch", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "open",
          status: "linked",
          accountId: null,
          lastError: null,
          lastSyncedAt: null,
        },
        {
          id: "ready",
          status: "linked",
          accountId: "acct-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T08:00:00.000Z",
        },
      ],
      now,
    );
    expect(state.phase).toBe("map");
    expect(state.remapConnectionId).toBe("open");
    expect(state.remapOpenCount).toBe(1);
    expect(state.syncConnectionIds).toEqual(["ready"]);
  });

  it("fetches actuals after assign when never synced or stale", () => {
    expect(
      resolveBankAisToolbarState(
        [
          {
            id: "a",
            status: "linked",
            accountId: "acct-1",
            lastError: null,
            lastSyncedAt: null,
          },
        ],
        now,
      ).phase,
    ).toBe("sync");
    expect(
      resolveBankAisToolbarState(
        [
          {
            id: "a",
            status: "linked",
            accountId: "acct-1",
            lastError: null,
            lastSyncedAt: new Date(
              now.getTime() - BANK_AIS_SYNC_STALE_MS - 1,
            ).toISOString(),
          },
        ],
        now,
      ).phase,
    ).toBe("sync");
  });

  it("fetches when any mapped remote is stale, even if another is fresh", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "fresh",
          status: "linked",
          accountId: "acct-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
        },
        {
          id: "stale",
          status: "linked",
          accountId: "acct-2",
          lastError: null,
          lastSyncedAt: new Date(
            now.getTime() - BANK_AIS_SYNC_STALE_MS - 1,
          ).toISOString(),
        },
      ],
      now,
    );
    expect(state.phase).toBe("sync");
  });

  it("does not fetch depot remotes for Actuals; Logbook fetch stays separate", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "giro",
          status: "linked",
          accountId: "cash-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
          remoteKind: "cash",
        },
        {
          id: "depot",
          status: "linked",
          accountId: "depot-1",
          lastError: null,
          lastSyncedAt: null,
          remoteKind: "depot",
        },
      ],
      now,
    );
    expect(state.syncConnectionIds).toEqual(["giro"]);
    expect(state.logbookSyncConnectionIds).toEqual(["depot"]);
    expect(state.phase).toBe("sync");
    expect(bankAisToolbarFetchIds(state)).toEqual(["giro", "depot"]);
  });

  it("goes quiet after a fresh fetch; skipped remotes stay in overflow", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "a",
          status: "linked",
          accountId: "acct-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
        },
        {
          id: "skip",
          status: "linked",
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          lastSyncedAt: null,
        },
      ],
      now,
    );
    expect(state.phase).toBe("map");
    expect(state.remapConnectionId).toBe("skip");
    expect(state.canRemapSkipped).toBe(true);
  });

  it("offers Zuweisen when every remote was skipped", () => {
    const state = resolveBankAisToolbarState(
      [
        {
          id: "skip",
          status: "linked",
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          lastSyncedAt: null,
        },
      ],
      now,
    );
    expect(state.phase).toBe("map");
    expect(state.remapConnectionId).toBe("skip");
    expect(state.canRemapSkipped).toBe(true);
  });
});

describe("resolveBankAisSetupProgress", () => {
  it("ticks connected → assigned → first fetch", () => {
    expect(resolveBankAisSetupProgress([])).toEqual({
      connected: false,
      mapped: false,
      synced: false,
    });
    expect(
      resolveBankAisSetupProgress([
        {
          status: "linked",
          accountId: null,
          lastError: null,
          lastSyncedAt: null,
        },
      ]),
    ).toEqual({ connected: true, mapped: false, synced: false });
    expect(
      resolveBankAisSetupProgress([
        {
          status: "linked",
          accountId: "acct-1",
          lastError: null,
          lastSyncedAt: null,
        },
      ]),
    ).toEqual({ connected: true, mapped: true, synced: false });
    expect(
      resolveBankAisSetupProgress([
        {
          status: "linked",
          accountId: "acct-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
        },
      ]),
    ).toEqual({ connected: true, mapped: true, synced: true });
  });

  it("does not tick Istwerte until every mapped remote has a fetch", () => {
    expect(
      resolveBankAisSetupProgress([
        {
          status: "linked",
          accountId: "acct-1",
          lastError: null,
          lastSyncedAt: "2026-08-14T10:00:00.000Z",
        },
        {
          status: "linked",
          accountId: "acct-2",
          lastError: null,
          lastSyncedAt: null,
        },
      ]),
    ).toEqual({ connected: true, mapped: true, synced: false });
  });

  it("completes assign+fetch when every remote was skipped", () => {
    expect(
      resolveBankAisSetupProgress([
        {
          status: "linked",
          accountId: null,
          lastError: BANK_AIS_MAP_SKIPPED,
          lastSyncedAt: null,
        },
      ]),
    ).toEqual({ connected: true, mapped: true, synced: true });
  });
});

describe("aisBookedSyncNeedsCaptainAccount", () => {
  it("fails closed when booked rows have no Captain account", () => {
    expect(aisBookedSyncNeedsCaptainAccount(3, null)).toBe(true);
    expect(aisBookedSyncNeedsCaptainAccount(1, "")).toBe(true);
    expect(aisBookedSyncNeedsCaptainAccount(2, "   ")).toBe(true);
  });

  it("allows persist when a Captain account is linked", () => {
    expect(aisBookedSyncNeedsCaptainAccount(4, "acct-1")).toBe(false);
  });

  it("lets empty booked windows succeed without an account", () => {
    expect(aisBookedSyncNeedsCaptainAccount(0, null)).toBe(false);
    expect(aisBookedSyncNeedsCaptainAccount(0, "acct-1")).toBe(false);
  });
});
