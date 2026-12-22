import "server-only";

import { logger } from "@/lib/logger";
import { ensurePlatformRuntimeSettingsLoaded } from "@/lib/ops/platform-runtime-settings";

/**
 * Bank AIS connect: institution list, first Web Form, and renew / add-scope.
 */

import { and, eq } from "drizzle-orm";
import {
  assertAggregationNewConnects,
  assertAggregationSync,
  requireAccountAggregationAdapter,
  requireNewConnectAggregationAdapter,
} from "@/lib/captain/account-aggregation/account-aggregation";
import { recordAggregationConsentEvent } from "@/lib/captain/account-aggregation/account-aggregation-consent";
import {
  ACCOUNT_AGGREGATION_NOT_CONFIGURED,
  type AggregationConnectScope,
  aggregationConnectScopeFromAccountType,
  isAggregationProviderId,
  parseAggregationConnectScope,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import { sanitizeInstitutionLogoUrl } from "@/lib/captain/bank-ais/bank-ais-account-identity-shared";
import { withBankAisCallbackSignature } from "@/lib/captain/bank-ais/bank-ais-callback-guard";
import { waitForAisVendorReady } from "@/lib/captain/bank-ais/bank-ais-connection-maintain";
import {
  assertBankOpenBanking,
  assertCanWriteLedgerRow,
  listBankAisConnections,
  loadScopedBankAisConnection,
  mapStoredBankAisConnection,
  stampBankAisVendorCacheReady,
  updateConnection,
} from "@/lib/captain/bank-ais/bank-ais-connection-store";
import {
  insertMissingAisRemotes,
  markBankAisConnectionsRevoked,
} from "@/lib/captain/bank-ais/bank-ais-remote-rows";
import {
  BankAisAlreadyLinkedError,
  type BankAisConnectionRow,
  bankAisAddMoreScopes,
  bankAisAddScopeFinishedWithoutForm,
  bankAisAddScopeNeedsFreshImport,
  bankAisHostKindForScope,
  bankAisIsSameVendorGroup,
  bankAisIsSignInMarker,
  bankAisLastErrorWithAddPlan,
  bankAisLastErrorWithAddPlanRunning,
  bankAisLastErrorWithoutAddPlan,
  bankAisLastErrorWithPendingAdds,
  bankAisLastErrorWithScopeAbsent,
  bankAisLastErrorWithSignIn,
  bankAisLiveVendorGroupForInstitution,
  bankAisRenewScopes,
  bankAisScopesToAdd,
  bankAisVendorGroupAddMoreTargetId,
  bankAisVendorRef,
  isBankAisVendorConnectionRef,
  isBanksapiDirectInstitution,
  parseBankAisScopeAbsent,
  parseBankAisScopesAbsent,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import {
  accountCanHostBankAis,
  type BankAisReturnTo,
  withBankAisCallbackRef,
} from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { accounts, bankAisConnections } from "@/lib/db/domain-schema";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { authSecret } from "@/lib/env";
import {
  assertLedgerWriteUserId,
  ledgerUserIdPredicate,
  resolveHouseholdLedgerScope,
  withHouseholdLedgerDb,
  withHouseholdLedgerWrite,
} from "@/lib/household/ledger-scope";
import {
  canWriteHouseholdLedgerRow,
  type HouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

function signedBankAisCallbackUri(
  redirectUrl: string,
  input: { connectionId: string; returnTo: BankAisReturnTo },
): string {
  return withBankAisCallbackSignature(
    withBankAisCallbackRef(redirectUrl, input),
    input.connectionId,
    authSecret(),
  );
}

export async function startBankAisRequisition(
  actorUserId: string,
  input: {
    institutionId: string;
    institutionName?: string | null;
    institutionLogoUrl?: string | null;
    redirectUrl: string;
    userLanguage?: string;
    /** Pre-link the first provider account to this Captain cash row. */
    accountId?: string | null;
    returnTo?: BankAisReturnTo;
    connectScope?: AggregationConnectScope | null;
    connectScopes?: AggregationConnectScope[] | null;
    provider?: string | null;
    forceFreshImport?: boolean;
    preferDeepBankInterfaces?: boolean;
    customerIp?: string | null;
    userAgent?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  connectionId: string;
  link: string | null;
  completed?: boolean;
  unavailable?: boolean;
  needsSignIn?: boolean;
  pendingRemove?: boolean;
  stillImporting?: boolean;
  consentCannotAdd?: boolean;
  vendorUnavailable?: boolean;
}> {
  await assertBankOpenBanking(actorUserId);
  await ensurePlatformRuntimeSettingsLoaded();
  const adapter = requireNewConnectAggregationAdapter(
    isAggregationProviderId(input.provider) ? input.provider : null,
  );

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const userId = assertLedgerWriteUserId(scope);
  const householdId =
    scope.householdId ??
    (await getPrimaryHouseholdForUser(scope.actorUserId))?.id;
  if (!householdId) throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);

  let accountId = input.accountId?.trim() || null;
  let accountType: string | null = null;
  if (accountId) {
    const found = await withHouseholdLedgerDb(scope, async (db) => {
      const [row] = await db
        .select({
          id: accounts.id,
          userId: accounts.userId,
          accountType: accounts.accountType,
        })
        .from(accounts)
        .where(
          and(
            eq(accounts.id, accountId as string),
            ledgerUserIdPredicate(accounts.userId, scope.filterUserIds),
          ),
        )
        .limit(1);
      return row ?? null;
    });
    if (!found) throw new Error("CAPTAIN_ACCOUNT_NOT_FOUND");
    if (
      !canWriteHouseholdLedgerRow({
        actorUserId: scope.actorUserId,
        actorRole: scope.role,
        rowUserId: found.userId,
        filter: scope.filter,
      }) ||
      found.userId !== userId
    ) {
      throw new Error("CAPTAIN_ACCOUNT_NOT_FOUND");
    }
    accountType = found.accountType;
  }

  const requested = parseAggregationConnectScope(input.connectScope);
  const fromAccount = aggregationConnectScopeFromAccountType(accountType);
  const connectScope = requested ?? fromAccount;
  if (
    accountId &&
    !accountCanHostBankAis(accountType, bankAisHostKindForScope(connectScope))
  ) {
    accountId = null;
  }

  const listedForDelete = await listBankAisConnections(
    actorUserId,
    personFilter,
  );
  const vendorChoosesBank = isBanksapiDirectInstitution(input.institutionId);
  const deletePending =
    !vendorChoosesBank &&
    listedForDelete.some(
      (row) =>
        row.institutionId.trim() === input.institutionId.trim() &&
        row.provider === adapter.provider &&
        Boolean(row.disconnectScheduledAt),
    );
  if (deletePending) {
    logger.info("bank_ais.connect_blocked_pending_delete", {
      institutionId: input.institutionId.slice(0, 12),
    });
    const held = listedForDelete.find((row) => row.disconnectScheduledAt);
    return {
      connectionId: held?.id ?? "",
      link: null,
      completed: false,
      pendingRemove: true,
    };
  }

  // A live login takes leftover types on that login. A second import is not
  // how a missing type is added. Membership never opens another VR-NetKey.
  // BANKSapi chooses the bank inside its form, so this start is always new.
  if (
    !vendorChoosesBank &&
    (!input.forceFreshImport || connectScope === "membership")
  ) {
    const existing = listedForDelete.filter((row) => row.status !== "revoked");
    const group = bankAisLiveVendorGroupForInstitution(existing, {
      institutionId: input.institutionId,
      provider: adapter.provider,
    });
    const targetId = bankAisVendorGroupAddMoreTargetId(group);
    if (targetId) {
      const selected =
        input.connectScopes && input.connectScopes.length > 0
          ? input.connectScopes
          : connectScope
            ? [connectScope]
            : [];
      const leftover = bankAisScopesToAdd(selected, group);
      if (leftover.length === 0) {
        throw new BankAisAlreadyLinkedError(
          targetId,
          bankAisAddMoreScopes(group),
        );
      }
      return startBankAisReauth(
        actorUserId,
        targetId,
        {
          redirectUrl: input.redirectUrl,
          userLanguage: input.userLanguage,
          returnTo: input.returnTo,
          connectScope: leftover[0],
          connectScopes: leftover,
          customerIp: input.customerIp,
          userAgent: input.userAgent,
        },
        personFilter,
      );
    }
  }

  if (vendorChoosesBank) {
    const staleShellIds = listedForDelete
      .filter(
        (row) =>
          row.status === "pending" &&
          row.provider === "banksapi" &&
          isBanksapiDirectInstitution(row.institutionId) &&
          !row.accountId &&
          !row.providerAccountId,
      )
      .map((row) => row.id);
    await markBankAisConnectionsRevoked(userId, staleShellIds);
  }

  const connectionId = crypto.randomUUID();
  const returnTo = input.returnTo ?? "integrations";
  const locale = input.userLanguage?.toLowerCase() === "en" ? "en" : "de";
  const redirectUri = signedBankAisCallbackUri(input.redirectUrl, {
    connectionId,
    returnTo,
  });
  let session: Awaited<ReturnType<typeof adapter.createConnectionSession>>;
  try {
    session = await adapter.createConnectionSession({
      householdId,
      userId,
      institutionId: input.institutionId,
      redirectUri,
      locale,
      accountId,
      returnTo,
      connectScope,
      connectScopes:
        input.connectScopes && input.connectScopes.length > 0
          ? input.connectScopes
          : connectScope
            ? [connectScope]
            : undefined,
      customerIp: input.customerIp,
      userAgent: input.userAgent,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : "";
    if (message === "FINAPI_BANK_CONNECTION_EXISTS") {
      const existing = (
        await listBankAisConnections(actorUserId, personFilter)
      ).filter((row) => row.status !== "revoked");
      const group = bankAisLiveVendorGroupForInstitution(existing, {
        institutionId: input.institutionId,
        provider: adapter.provider,
      });
      const targetId = bankAisVendorGroupAddMoreTargetId(group);
      if (targetId) {
        const selected =
          input.connectScopes && input.connectScopes.length > 0
            ? input.connectScopes
            : connectScope
              ? [connectScope]
              : [];
        const leftover = bankAisScopesToAdd(selected, group);
        if (leftover.length === 0) {
          throw new BankAisAlreadyLinkedError(
            targetId,
            bankAisAddMoreScopes(group),
          );
        }
        return startBankAisReauth(
          actorUserId,
          targetId,
          {
            redirectUrl: input.redirectUrl,
            userLanguage: input.userLanguage,
            returnTo,
            connectScope: leftover[0],
            connectScopes: leftover,
            customerIp: input.customerIp,
            userAgent: input.userAgent,
          },
          personFilter,
        );
      }
      throw new Error("BANK_AIS_ADD_SCOPE_NO_FORM");
    }
    throw err;
  }

  if (!session.sessionId || !session.authorizeUrl) {
    throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  }

  const accessExpiresAt = new Date();
  accessExpiresAt.setUTCDate(accessExpiresAt.getUTCDate() + 90);

  const connection = await withHouseholdLedgerWrite(scope, async (db) => {
    const [row] = await db
      .insert(bankAisConnections)
      .values({
        id: connectionId,
        userId,
        accountId,
        provider: adapter.provider,
        institutionId: input.institutionId,
        institutionName: input.institutionName?.trim().slice(0, 200) || null,
        institutionLogoUrl: sanitizeInstitutionLogoUrl(
          input.institutionLogoUrl,
        ),
        requisitionId: session.sessionId,
        status: "pending",
        accessExpiresAt,
      })
      .returning();
    if (!row) throw new Error("CONNECTION_INSERT_FAILED");
    return mapStoredBankAisConnection(row, scope.householdId);
  });

  await recordAggregationConsentEvent({
    userId,
    connectionId: connection.id,
    event: "session_started",
    provider: adapter.provider,
  });

  return { connectionId: connection.id, link: session.authorizeUrl };
}

type BankAisReauthResult = {
  connectionId: string;
  link: string | null;
  completed: boolean;
  unavailable?: boolean;
  needsSignIn?: boolean;
  stillImporting?: boolean;
  consentCannotAdd?: boolean;
  vendorUnavailable?: boolean;
  absentScopes?: AggregationConnectScope[];
};

/**
 * One backgroundUpdate for every ticked type. The Web Form chooses the interface.
 */
async function runBankAisAddLegs(input: {
  userId: string;
  householdId: string;
  target: BankAisConnectionRow;
  group: BankAisConnectionRow[];
  adapter: ReturnType<typeof requireAccountAggregationAdapter>;
  redirectUri: string;
  locale: "en" | "de";
  returnTo: BankAisReturnTo;
  vendorConnectionId: string;
  customerIp?: string | null;
  userAgent?: string | null;
  scopes: AggregationConnectScope[];
  consentRefresh?: boolean;
}): Promise<BankAisReauthResult> {
  const connectionId = input.target.id;
  const legs = [{ scopes: input.scopes }];
  if (!input.adapter.createUpdateSession || input.scopes.length === 0) {
    return { connectionId, link: null, completed: false, needsSignIn: true };
  }
  let lastError = input.target.lastError ?? null;
  let remotes = input.group;
  for (let index = 0; index < legs.length; index += 1) {
    const leg = legs[index];
    if (!leg) continue;
    const rest = legs.slice(index + 1).flatMap((item) => item.scopes);
    const already = leg.scopes.every(
      (scope) => !bankAisAddScopeNeedsFreshImport(scope, remotes),
    );
    if (already) {
      lastError = bankAisLastErrorWithoutAddPlan(lastError);
      await updateConnection(input.userId, connectionId, { lastError });
      continue;
    }
    if (rest.length > 0) {
      lastError = bankAisLastErrorWithAddPlanRunning(lastError, rest);
      await updateConnection(input.userId, connectionId, { lastError });
    }
    let session: Awaited<
      ReturnType<NonNullable<typeof input.adapter.createUpdateSession>>
    >;
    try {
      session = await input.adapter.createUpdateSession({
        householdId: input.householdId,
        userId: input.userId,
        institutionId: input.target.institutionId,
        redirectUri: input.redirectUri,
        locale: input.locale,
        accountId: input.target.accountId,
        returnTo: input.returnTo,
        vendorConnectionId: input.vendorConnectionId,
        customerIp: input.customerIp,
        userAgent: input.userAgent,
        connectScope: leg.scopes[0],
        connectScopes: leg.scopes,
        consentRefresh: input.consentRefresh === true,
      });
    } catch (err) {
      logger.warn("bank_ais.add_scope_update_failed", {
        connectionId,
        message: err instanceof Error ? err.message : "unknown",
      });
      await updateConnection(input.userId, connectionId, {
        lastError: bankAisLastErrorWithoutAddPlan(lastError),
      });
      return {
        connectionId,
        link: null,
        completed: false,
        vendorUnavailable: true,
      };
    }
    logger.info("bank_ais.add_scopes", {
      connectionId: connectionId.slice(0, 8),
      scopes: leg.scopes,
      outcome: session.updateOutcome ?? "finished",
      hasForm: Boolean(session.authorizeUrl),
    });
    if (session.updateOutcome === "pending") {
      if (rest.length > 0) {
        await updateConnection(input.userId, connectionId, {
          lastError: bankAisLastErrorWithAddPlan(lastError, rest),
        });
      }
      return {
        connectionId,
        link: null,
        completed: false,
        stillImporting: true,
      };
    }
    if (session.authorizeUrl) {
      const asked = bankAisLastErrorWithPendingAdds(
        bankAisLastErrorWithoutAddPlan(lastError),
        leg.scopes,
      );
      const withPlan =
        rest.length > 0 ? bankAisLastErrorWithAddPlan(asked, rest) : asked;
      await updateConnection(input.userId, connectionId, {
        requisitionId: session.sessionId,
        vendorConnectionId: input.vendorConnectionId,
        lastError: withPlan,
      });
      await recordAggregationConsentEvent({
        userId: input.userId,
        connectionId,
        event: "reauth_started",
        provider: input.adapter.provider,
      });
      return { connectionId, link: session.authorizeUrl, completed: false };
    }
    const ready = await waitForAisVendorReady(input.vendorConnectionId, {
      userId: input.userId,
      provider: input.target.provider,
      customerIp: input.customerIp,
    });
    if (!ready) {
      if (rest.length > 0) {
        lastError = bankAisLastErrorWithAddPlan(lastError, rest);
      }
      await updateConnection(input.userId, connectionId, { lastError });
      return {
        connectionId,
        link: null,
        completed: false,
        stillImporting: true,
      };
    }
    try {
      remotes = await insertMissingAisRemotes({
        userId: input.userId,
        origin: input.target,
        vendorRef: input.vendorConnectionId,
        actor: { userId: input.userId },
      });
    } catch (err) {
      logger.warn("bank_ais.add_scope_expand_failed", {
        connectionId,
        message: err instanceof Error ? err.message : "unknown",
      });
    }
    await stampBankAisVendorCacheReady(
      input.userId,
      input.vendorConnectionId,
    ).catch(() => {});
    let allLinked = true;
    let anyConsent = false;
    for (const scope of leg.scopes) {
      const outcome = bankAisAddScopeFinishedWithoutForm({
        linked: !bankAisAddScopeNeedsFreshImport(scope, remotes),
        ready: true,
      });
      if (outcome === "linked") continue;
      allLinked = false;
      anyConsent = true;
    }
    lastError = bankAisLastErrorWithoutAddPlan(lastError);
    if (input.consentRefresh && anyConsent) {
      const absentScopes: AggregationConnectScope[] = [];
      for (const scope of leg.scopes) {
        if (!bankAisAddScopeNeedsFreshImport(scope, remotes)) continue;
        lastError = bankAisLastErrorWithScopeAbsent(lastError, scope);
        absentScopes.push(scope);
      }
      await updateConnection(input.userId, connectionId, { lastError });
      const anyLinked = leg.scopes.some(
        (scope) => !bankAisAddScopeNeedsFreshImport(scope, remotes),
      );
      return {
        connectionId,
        link: null,
        completed: anyLinked,
        unavailable: !anyLinked,
        absentScopes,
      };
    }
    await updateConnection(input.userId, connectionId, { lastError });
    if (rest.length > 0) continue;
    if (allLinked) {
      return { connectionId, link: null, completed: true };
    }
    if (anyConsent) {
      return {
        connectionId,
        link: null,
        completed: false,
        consentCannotAdd: true,
      };
    }
  }
  return { connectionId, link: null, completed: true };
}

/** Drop a Holen sign-in note. Tape notes and refused types on the row stay. */
async function clearBankAisSignInMarkers(
  userId: string,
  rows: readonly { id: string; lastError?: string | null }[],
): Promise<void> {
  for (const row of rows) {
    if (!bankAisIsSignInMarker(row.lastError)) continue;
    await updateConnection(userId, row.id, {
      lastError: bankAisLastErrorWithSignIn(row.lastError, false),
    });
  }
}

/**
 * Renew consent on an existing vendor connection (Web Form update).
 * Keeps vendor_connection_id; requisition_id becomes the new web form.
 */
export async function startBankAisReauth(
  actorUserId: string,
  connectionId: string,
  input: {
    redirectUrl: string;
    userLanguage?: string;
    returnTo?: BankAisReturnTo;
    connectScope?: AggregationConnectScope | null;
    connectScopes?: AggregationConnectScope[] | null;
    consentRefresh?: boolean;
    customerIp?: string | null;
    userAgent?: string | null;
  },
  personFilter: HouseholdPersonFilter = { kind: "all" },
): Promise<{
  connectionId: string;
  link: string | null;
  completed: boolean;
  /** Bank finished the update and did not offer this account type. */
  unavailable?: boolean;
  /** No sign-in form. The type stays addable. */
  needsSignIn?: boolean;
  stillImporting?: boolean;
  consentCannotAdd?: boolean;
  vendorUnavailable?: boolean;
  absentScopes?: AggregationConnectScope[];
}> {
  await assertBankOpenBanking(actorUserId);
  await ensurePlatformRuntimeSettingsLoaded();

  const scope = await resolveHouseholdLedgerScope(actorUserId, personFilter);
  const existing = await loadScopedBankAisConnection(scope, connectionId);
  if (!existing) throw new Error("CONNECTION_NOT_FOUND");
  if (existing.status === "revoked") throw new Error("CONNECTION_NOT_FOUND");
  assertCanWriteLedgerRow(scope, existing.userId);
  const addScopeEarly = parseAggregationConnectScope(input.connectScope);
  if (addScopeEarly) {
    assertAggregationNewConnects(existing.provider);
  } else {
    assertAggregationSync(existing.provider);
  }
  const adapter = requireAccountAggregationAdapter(existing.provider);
  if (!adapter.createUpdateSession) {
    throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  }
  const userId = existing.userId;
  const householdId =
    scope.householdId ??
    (await getPrimaryHouseholdForUser(scope.actorUserId))?.id;
  if (!householdId) throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);

  const returnTo = input.returnTo ?? "integrations";
  const locale = input.userLanguage?.toLowerCase() === "en" ? "en" : "de";
  const addScope = parseAggregationConnectScope(input.connectScope);
  const group = (
    await listBankAisConnections(actorUserId, personFilter)
  ).filter(
    (row) =>
      row.status !== "revoked" && bankAisIsSameVendorGroup(existing, row),
  );
  const existingIsAddTarget =
    existing.status === "linked" &&
    Boolean(existing.vendorConnectionId?.trim());
  const targetId =
    addScope != null
      ? existingIsAddTarget
        ? existing.id
        : bankAisVendorGroupAddMoreTargetId(group)
      : existing.id;
  const target =
    group.find((row) => row.id === targetId) ??
    (targetId === existing.id ? existing : null);
  if (!target) throw new Error("BANK_AIS_NOT_LINKED");
  const linked = target;
  const vendorConnectionId = bankAisVendorRef(linked);
  if (!isBankAisVendorConnectionRef(vendorConnectionId)) {
    throw new Error("BANK_AIS_NOT_LINKED");
  }

  const redirectUri = signedBankAisCallbackUri(input.redirectUrl, {
    connectionId: target.id,
    returnTo,
  });

  const scopeAlreadyClosed =
    addScope != null &&
    (parseBankAisScopesAbsent(existing.lastError).includes(addScope) ||
      group.some((row) =>
        parseBankAisScopesAbsent(row.lastError).includes(addScope),
      ));
  if (!addScope) {
    for (const row of group) {
      if (!parseBankAisScopeAbsent(row.lastError)) continue;
      await updateConnection(userId, row.id, { lastError: null });
    }
  }

  if (scopeAlreadyClosed && addScope) {
    return {
      connectionId: linked.id,
      link: null,
      completed: false,
      unavailable: true,
    };
  }

  const adding = addScope
    ? bankAisScopesToAdd(
        input.connectScopes && input.connectScopes.length > 0
          ? input.connectScopes
          : [addScope],
        group,
      )
    : [];
  if (addScope) {
    return runBankAisAddLegs({
      userId,
      householdId,
      target,
      group,
      adapter,
      redirectUri,
      locale,
      returnTo,
      vendorConnectionId,
      customerIp: input.customerIp,
      userAgent: input.userAgent,
      scopes: adding.length > 0 ? adding : [addScope],
      consentRefresh: input.consentRefresh === true && adding.length > 0,
    });
  }
  let session: Awaited<
    ReturnType<NonNullable<typeof adapter.createUpdateSession>>
  > | null = null;
  session = await adapter.createUpdateSession({
    householdId,
    userId,
    institutionId: target.institutionId,
    redirectUri,
    locale,
    accountId: target.accountId,
    returnTo,
    vendorConnectionId,
    customerIp: input.customerIp,
    userAgent: input.userAgent,
    connectScopes: bankAisRenewScopes(group),
  });

  if (!session) {
    throw new Error(ACCOUNT_AGGREGATION_NOT_CONFIGURED);
  }

  await recordAggregationConsentEvent({
    userId,
    connectionId: target.id,
    event: "reauth_started",
    provider: adapter.provider,
  });

  if (session.updateOutcome === "pending") {
    return {
      connectionId: target.id,
      link: null,
      completed: false,
      stillImporting: true,
    };
  }

  await clearBankAisSignInMarkers(
    userId,
    group.filter((row) => row.id !== target.id),
  );

  if (!session.authorizeUrl) {
    const accessExpiresAt = new Date();
    accessExpiresAt.setUTCDate(accessExpiresAt.getUTCDate() + 90);
    await updateConnection(userId, target.id, {
      requisitionId: vendorConnectionId,
      vendorConnectionId,
      lastError: null,
      status: "linked",
      accessExpiresAt,
    });
    return { connectionId: target.id, link: null, completed: true };
  }

  await updateConnection(userId, target.id, {
    requisitionId: session.sessionId,
    vendorConnectionId,
    lastError: null,
  });
  return {
    connectionId: target.id,
    link: session.authorizeUrl,
    completed: false,
  };
}

/**
 * After bank redirect: expand requisition accounts into one linked row each.
 * First provider account updates the pending shell; additional accounts insert.
 * Captain cash is created only for a single unmapped remote (not membership).
 * Extra remotes stay unmapped until the captain chooses link / create / skip.
 */
