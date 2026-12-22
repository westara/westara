import "server-only";

/**
 * finAPI Access vendor adapter.
 * HTTP / tokens / paging: finapi-client-http.ts.
 */

import {
  type AccountAggregationAdapter,
  type AggregationRemoteRefresh,
  type ConnectionResult,
  type ConnectionSession,
  type ConnectionStatusView,
  type ConsentStatus,
  type CreateConnectionSessionInput,
  type FetchTransactionsInput,
  type HandleCallbackInput,
  mergeRemoteSecuritiesTxFetch,
  type RemoteAccount,
  type RemoteAccountDetails,
  type RemoteBalance,
  type RemoteHolding,
  type RemoteInstitution,
  type RemoteSecuritiesTransaction,
  type RemoteSecuritiesTransactionsResult,
  type RemoteTransaction,
  type UpdateConnectionSessionInput,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  fetchAllFinapiBanks,
  fetchFinapiDepotAccountTransactions,
  fetchFinapiPagedPayloads,
  finapiFetch,
  getClientToken,
  getUserToken,
  requireFinapiEnv,
  resolveBankConnectionId,
  silentRefreshFinapiBank,
} from "@/lib/captain/account-aggregation/finapi-client-http";
import {
  isFinapiPublicHttpsCallback,
  isFinapiSandboxAccessBase,
  withFinapiWebFormReturnQuery,
} from "@/lib/captain/account-aggregation/finapi-env-shared";
import {
  countFinapiAdjustingEntries,
  FINAPI_CASH_TRANSACTION_VIEW,
  finapiTransactionsSearchParams,
} from "@/lib/captain/account-aggregation/finapi-map-json-shared";
import {
  FINAPI_UPDATE_WAIT_MS,
  finapiBackgroundUpdateOutcome,
  finapiBackgroundUpdatePlan,
  finapiBankingInterfaceNamesFromConnection,
  finapiSandboxRealBankInterfaces,
  finapiWebformTypesForScopes,
  isFinapiBadSecuritiesQuery,
  isFinapiDepotTradeMiss,
  isFinapiWebFormLookupMiss,
  mapFinapiAccount,
  mapFinapiAccountList,
  mapFinapiBalance,
  mapFinapiBank,
  mapFinapiBankGroupList,
  mapFinapiSecuritiesTransactionList,
  mapFinapiSecurityListResult,
  mapFinapiTransactionList,
  mergeFinapiInstitutionLists,
  readFinapiTaskPayload,
  readFinapiWebFormPayload,
} from "@/lib/captain/account-aggregation/finapi-map-shared";
import { logger } from "@/lib/logger";

export {
  __resetFinapiTokenCacheForTests,
  isFinapiSecretsPresent,
  readFinapiEnv,
} from "@/lib/captain/account-aggregation/finapi-client-http";

export function createFinapiAdapter(): AccountAggregationAdapter {
  return {
    provider: "finapi",
    holdingsFillMissingLots: true,

    async getInstitution(
      institutionId: string,
    ): Promise<RemoteInstitution | null> {
      const env = requireFinapiEnv();
      const token = await getClientToken(env);
      const id = institutionId.trim();
      if (!id) return null;
      try {
        const payload = await finapiFetch(
          env,
          `/api/v2/banks/${encodeURIComponent(id)}`,
          { token },
        );
        return mapFinapiBank(payload, "DE");
      } catch {
        return null;
      }
    },

    async listInstitutionGroups(
      country?: string | null,
    ): Promise<readonly RemoteInstitution[]> {
      const env = requireFinapiEnv();
      const token = await getClientToken(env);
      const params = new URLSearchParams({
        perPage: "40",
        page: "1",
        order: "popularity,desc",
      });
      const location = country?.trim().toUpperCase() ?? "";
      if (location) params.set("location", location);
      return mapFinapiBankGroupList(
        await finapiFetch(env, `/api/v2/banks/groups?${params}`, { token }),
      );
    },

    async listInstitutions(
      country?: string | null,
      query?: string | null,
      groupId?: string | null,
    ): Promise<readonly RemoteInstitution[]> {
      const env = requireFinapiEnv();
      const token = await getClientToken(env);
      const sandbox = env.baseUrl.includes("sandbox.finapi.io");
      const search = query?.trim() ?? "";
      const catalog = await fetchAllFinapiBanks(env, token, {
        country,
        search,
        groupId,
        testBanksOnly: false,
        excludeTestBanks: !sandbox,
        firstPageOnly: !search || Boolean(groupId?.trim()),
      });
      if (!sandbox) return catalog;

      const testBanks = await fetchAllFinapiBanks(env, token, {
        country,
        search,
        groupId,
        testBanksOnly: true,
        excludeTestBanks: false,
        firstPageOnly: false,
      });
      return mergeFinapiInstitutionLists(testBanks, catalog);
    },

    async createConnectionSession(
      input: CreateConnectionSessionInput,
    ): Promise<ConnectionSession> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, input.userId);
      const bankId = Number.parseInt(input.institutionId, 10);
      const selectedScopes =
        input.connectScopes && input.connectScopes.length > 0
          ? input.connectScopes
          : input.connectScope
            ? [input.connectScope]
            : [];
      const importScopes =
        selectedScopes.length > 0 ? selectedScopes : (["cash"] as const);
      const requestId = crypto.randomUUID();
      const body: Record<string, unknown> = {
        accountTypes: finapiWebformTypesForScopes(importScopes),
        maxDaysForDownload: 90,
        loadOwnerData: true,
        skipBalancesDownload: false,
        skipPositionsDownload: false,
      };
      if (Number.isFinite(bankId) && isFinapiSandboxAccessBase(env.baseUrl)) {
        try {
          const bank = await finapiFetch(
            env,
            `/api/v2/banks/${encodeURIComponent(String(bankId))}`,
            { token },
          );
          const pinOnly = finapiSandboxRealBankInterfaces(bank);
          if (pinOnly) body.allowedInterfaces = [...pinOnly];
        } catch {
          // Catalog miss: leave the Web Form free to choose a channel.
        }
      }
      if (Number.isFinite(bankId)) {
        body.bank = { id: bankId };
      }
      // Unlicensed sandbox rejects redirectUrl in the body. Server callback
      // only when the origin is public HTTPS. Browser return is a query param.
      if (isFinapiPublicHttpsCallback(input.redirectUri)) {
        body.callbacks = { finalised: input.redirectUri };
      }
      logger.info("finapi.import_session", {
        requestId,
        scopes: importScopes,
      });
      const created = readFinapiWebFormPayload(
        await finapiFetch(env, "/api/webForms/bankConnectionImport", {
          psu: { ip: input.customerIp, userAgent: input.userAgent },
          requestId,
          method: "POST",
          token,
          api: "webform",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(body),
        }),
      );
      if (!created.id || !created.url) {
        throw new Error("FINAPI_WEBFORM_FAILED");
      }
      return {
        provider: "finapi",
        sessionId: created.id,
        authorizeUrl: withFinapiWebFormReturnQuery(
          created.url,
          input.redirectUri,
          input.locale,
        ),
      };
    },

    async createUpdateSession(
      input: UpdateConnectionSessionInput,
    ): Promise<ConnectionSession> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, input.userId);
      const bankConnectionId = Number.parseInt(input.vendorConnectionId, 10);
      if (!Number.isFinite(bankConnectionId)) {
        throw new Error("FINAPI_CALLBACK_MISSING_REF");
      }
      const adding =
        input.connectScope != null
          ? input.connectScopes && input.connectScopes.length > 0
            ? input.connectScopes
            : [input.connectScope]
          : [];
      const plan = finapiBackgroundUpdatePlan({
        call:
          input.consentRefresh && adding.length > 0
            ? "consent_refresh"
            : adding.length > 0
              ? "add"
              : "renew",
        scopes: adding,
      });
      const requestId = crypto.randomUUID();
      const updateBody: Record<string, unknown> = {
        bankConnectionId,
        importNewAccountsMode: plan.importNewAccountsMode,
      };
      if (plan.importNewAccounts === false) {
        updateBody.importNewAccounts = false;
      }
      if (plan.allowedInterfaces) {
        updateBody.allowedInterfaces = [...plan.allowedInterfaces];
      }
      if (plan.accountTypes && plan.accountTypes.length > 0) {
        updateBody.accountTypes = plan.accountTypes;
      }
      if (plan.manageSavedSettings) {
        updateBody.manageSavedSettings = [...plan.manageSavedSettings];
      }
      logger.info("finapi.update_session", {
        requestId,
        mode: plan.importNewAccountsMode,
        scopes: adding,
        accountTypes: plan.accountTypes,
        vendorRef: input.vendorConnectionId.slice(0, 12),
      });
      if (isFinapiPublicHttpsCallback(input.redirectUri)) {
        updateBody.callbacks = {
          finalised: input.redirectUri,
          webFormRequired: input.redirectUri,
        };
      }
      let task = readFinapiTaskPayload(
        await finapiFetch(env, "/api/tasks/backgroundUpdate", {
          method: "POST",
          token,
          api: "webform",
          requestId,
          psu: { ip: input.customerIp, userAgent: input.userAgent },
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(updateBody),
        }),
      );
      const deadline = Date.now() + FINAPI_UPDATE_WAIT_MS;
      while (
        finapiBackgroundUpdateOutcome(task) === "open" &&
        task.id &&
        Date.now() < deadline
      ) {
        await new Promise((resolve) => setTimeout(resolve, 500));
        task = readFinapiTaskPayload(
          await finapiFetch(env, `/api/tasks/${encodeURIComponent(task.id)}`, {
            token,
            api: "webform",
          }),
        );
      }
      const outcome = finapiBackgroundUpdateOutcome(task);
      logger.info("finapi.update_session_outcome", {
        requestId,
        outcome,
        taskStatus: task.status,
        vendorRef: input.vendorConnectionId.slice(0, 12),
        hasForm: Boolean(task.webFormUrl?.trim()),
      });
      if (outcome === "failed") {
        throw new Error("FINAPI_WEBFORM_FAILED");
      }
      if (outcome === "open") {
        return {
          provider: "finapi",
          sessionId: task.id ?? input.vendorConnectionId,
          authorizeUrl: "",
          updateOutcome: "pending",
        };
      }
      const authorizeUrl =
        outcome === "form" && task.webFormUrl
          ? withFinapiWebFormReturnQuery(
              task.webFormUrl,
              input.redirectUri,
              input.locale,
            )
          : "";
      return {
        provider: "finapi",
        sessionId: task.webFormId ?? task.id ?? input.vendorConnectionId,
        authorizeUrl,
        updateOutcome: outcome === "form" ? "form" : "finished",
      };
    },

    async handleCallback(
      input: HandleCallbackInput & { actor: { userId: string } },
    ): Promise<ConnectionResult> {
      const env = requireFinapiEnv();
      const ref = input.state.trim() || input.code?.trim() || "";
      if (!ref) throw new Error("FINAPI_CALLBACK_MISSING_REF");
      const token = await getUserToken(env, input.actor.userId);
      let form: ReturnType<typeof readFinapiWebFormPayload>;
      try {
        form = readFinapiWebFormPayload(
          await finapiFetch(env, `/api/webForms/${encodeURIComponent(ref)}`, {
            token,
            api: "webform",
          }),
        );
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        if (isFinapiWebFormLookupMiss(message)) {
          return {
            connectionId: ref,
            status: "error",
            remoteAccountCount: 0,
          };
        }
        throw err;
      }
      if (form.status === "COMPLETED" && form.bankConnectionId != null) {
        return {
          connectionId: String(form.bankConnectionId),
          status: "active",
          remoteAccountCount: 0,
        };
      }
      if (
        form.status === "ABORTED" ||
        form.status === "COMPLETED_WITH_ERROR" ||
        form.status === "EXPIRED"
      ) {
        return {
          connectionId: ref,
          status: "error",
          remoteAccountCount: 0,
        };
      }
      return {
        connectionId: ref,
        status: "pending",
        remoteAccountCount: 0,
      };
    },

    async listAccounts(
      sessionOrConnectionRef: string,
      actor: { userId: string },
    ): Promise<readonly RemoteAccount[]> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const connectionId = await resolveBankConnectionId(
        env,
        token,
        sessionOrConnectionRef,
      );
      if (!connectionId) return [];
      const params = new URLSearchParams({
        bankConnectionIds: connectionId,
      });
      const payloads = await fetchFinapiPagedPayloads(env, "/api/v2/accounts", {
        token,
        params,
      });
      return payloads.flatMap((payload) => mapFinapiAccountList(payload));
    },

    async fetchAccountDetails(
      accountRef: string,
      actor: { userId: string },
    ): Promise<RemoteAccountDetails | null> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const payload = await finapiFetch(
        env,
        `/api/v2/accounts/${encodeURIComponent(accountRef)}`,
        { token },
      );
      return mapFinapiAccount(payload);
    },

    async fetchBalances(
      accountRef: string,
      actor: { userId: string },
    ): Promise<readonly RemoteBalance[]> {
      const details = await this.fetchAccountDetails(accountRef, actor);
      if (!details) return [];
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const payload = await finapiFetch(
        env,
        `/api/v2/accounts/${encodeURIComponent(accountRef)}`,
        { token },
      );
      const balance = mapFinapiBalance(payload);
      return balance ? [balance] : [];
    },

    async fetchTransactions(
      input: FetchTransactionsInput,
    ): Promise<readonly RemoteTransaction[]> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, input.actor.userId);
      const fetchOnce = async (since: string | null) => {
        const params = finapiTransactionsSearchParams({
          view: FINAPI_CASH_TRANSACTION_VIEW,
          accountIds: input.accountRef,
          minBankBookingDate: since,
        });
        try {
          return await fetchFinapiPagedPayloads(env, "/api/v2/transactions", {
            token,
            params,
          });
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (since && isFinapiBadSecuritiesQuery(message)) {
            logger.warn("finapi.transactions_bad_query_retry", {
              accountRef: input.accountRef.slice(0, 12),
            });
            return "retry" as const;
          }
          throw error;
        }
      };
      let payloads = await fetchOnce(input.since ?? null);
      if (payloads === "retry") payloads = await fetchOnce(null);
      if (payloads === "retry") return [];
      const adjusting = payloads.reduce<number>(
        (sum, payload) => sum + countFinapiAdjustingEntries(payload),
        0,
      );
      if (adjusting > 0) {
        logger.info("finapi.transactions_adjusting_skipped", {
          skipped: adjusting,
          accountRef: input.accountRef.slice(0, 12),
        });
      }
      return payloads.flatMap((payload) => mapFinapiTransactionList(payload));
    },

    async refreshRemoteData(
      vendorRef: string,
      actor: {
        userId: string;
        customerIp?: string | null;
        userAgent?: string | null;
      },
      options?: {
        updateTaskId?: string | null;
        onUpdateTask?: (taskId: string | null) => Promise<void>;
      },
    ): Promise<AggregationRemoteRefresh> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      return silentRefreshFinapiBank(env, token, vendorRef, actor.userId, {
        customerIp: actor.customerIp,
        userAgent: actor.userAgent,
        updateTaskId: options?.updateTaskId,
        onUpdateTask: options?.onUpdateTask,
      });
    },

    async fetchHoldings(
      accountRef: string,
      actor: { userId: string },
    ): Promise<readonly RemoteHolding[]> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const collect = async (
        params: URLSearchParams,
        filterAccount: boolean,
      ) => {
        try {
          const payloads = await fetchFinapiPagedPayloads(
            env,
            "/api/v2/securities",
            { token, params, optional: true },
          );
          const rows: RemoteHolding[] = [];
          let unmapped = 0;
          for (const payload of payloads) {
            const mapped = mapFinapiSecurityListResult(
              payload,
              filterAccount ? accountRef : null,
            );
            rows.push(...mapped.rows);
            unmapped += mapped.unmapped;
          }
          return { rows, unmapped };
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (isFinapiDepotTradeMiss(message)) {
            logger.warn("finapi.securities_miss", {
              accountRef: accountRef.slice(0, 12),
              message,
            });
            return { rows: [] as RemoteHolding[], unmapped: 0 };
          }
          throw error;
        }
      };
      const filteredParams = new URLSearchParams({
        accountIds: accountRef,
      });
      const collected = await collect(filteredParams, false);
      const extra = await collect(new URLSearchParams(), true);
      if (extra.rows.length > collected.rows.length) {
        logger.info("finapi.securities_merged_unfiltered", {
          accountRef: accountRef.slice(0, 12),
          filtered: collected.rows.length,
          merged: extra.rows.length,
        });
      }
      const seen = new Set(collected.rows.map((row) => row.externalId));
      for (const row of extra.rows) {
        if (seen.has(row.externalId)) continue;
        seen.add(row.externalId);
        collected.rows.push(row);
      }
      collected.unmapped += extra.unmapped;
      if (collected.unmapped > 0) {
        logger.warn("finapi.securities_unmapped", {
          accountRef: accountRef.slice(0, 12),
          unmapped: collected.unmapped,
          mapped: collected.rows.length,
        });
      }
      return collected.rows;
    },

    async fetchSecuritiesTransactions(
      input: FetchTransactionsInput,
    ): Promise<RemoteSecuritiesTransactionsResult> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, input.actor.userId);
      const fetchOnce = async (
        since: string | null,
      ): Promise<RemoteSecuritiesTransactionsResult | "retry"> => {
        const params = new URLSearchParams({
          accountIds: input.accountRef,
        });
        if (since) params.set("minBankBookingDate", since);
        let payloads: unknown[];
        try {
          payloads = await fetchFinapiPagedPayloads(
            env,
            "/api/v2/securitiesTransactions",
            { token, params, optional: true },
          );
        } catch (error) {
          const message = error instanceof Error ? error.message : "";
          if (since && isFinapiBadSecuritiesQuery(message)) {
            logger.warn("finapi.securities_transactions_bad_query_retry", {
              accountRef: input.accountRef.slice(0, 12),
            });
            return "retry";
          }
          if (isFinapiDepotTradeMiss(message)) {
            logger.warn("finapi.securities_transactions_miss", {
              accountRef: input.accountRef.slice(0, 12),
              message,
            });
            return {
              rows: [],
              unmapped: 0,
              source: "securities",
              vendorMiss: true,
            };
          }
          throw error;
        }
        if (payloads.length === 0) {
          logger.warn("finapi.securities_transactions_miss", {
            accountRef: input.accountRef.slice(0, 12),
            message: "empty_optional",
          });
          return {
            rows: [],
            unmapped: 0,
            source: "securities",
            vendorMiss: true,
          };
        }
        let unmapped = 0;
        const rows: RemoteSecuritiesTransaction[] = [];
        const unmappedTypes: string[] = [];
        for (const payload of payloads) {
          const mapped = mapFinapiSecuritiesTransactionList(payload);
          rows.push(...mapped.rows);
          unmapped += mapped.unmapped;
          if (mapped.unmappedTypes) unmappedTypes.push(...mapped.unmappedTypes);
        }
        return {
          rows,
          unmapped,
          source: "securities",
          ...(unmappedTypes.length > 0
            ? { unmappedTypes: [...new Set(unmappedTypes)] }
            : {}),
        };
      };

      let result = await fetchOnce(input.since ?? null);
      if (result === "retry") {
        result = await fetchOnce(null);
      }
      if (result === "retry") {
        result = {
          rows: [],
          unmapped: 0,
          source: "securities",
          vendorMiss: true,
        };
      }
      if (result.rows.length === 0) {
        const fromAccount = await fetchFinapiDepotAccountTransactions(
          env,
          token,
          input,
        );
        const merged = mergeRemoteSecuritiesTxFetch(result, fromAccount);
        if (fromAccount.rows.length > 0 || fromAccount.unmapped > 0) {
          logger.info("finapi.securities_transactions_from_account", {
            accountRef: input.accountRef.slice(0, 12),
            mapped: fromAccount.rows.length,
            unmapped: fromAccount.unmapped,
            officialMiss: Boolean(result.vendorMiss),
          });
        }
        result = merged;
      }
      if (result.unmapped > 0) {
        logger.warn("finapi.securities_transactions_unmapped", {
          accountRef: input.accountRef.slice(0, 12),
          unmapped: result.unmapped,
          mapped: result.rows.length,
          types: result.unmappedTypes?.slice(0, 8),
        });
      }
      return result;
    },

    async refreshConsent(
      connectionId: string,
      actor: { userId: string },
    ): Promise<ConsentStatus> {
      const status = await this.getStatus(connectionId, actor);
      return {
        status: status.status,
        consentExpiresAt: status.consentExpiresAt,
      };
    },

    async deleteRemoteAccount(
      accountRef: string,
      actor: {
        userId: string;
        customerIp?: string | null;
        userAgent?: string | null;
      },
    ): Promise<"deleted" | "gone" | "busy" | "failed" | "unsupported"> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const requestId = crypto.randomUUID();
      try {
        await finapiFetch(
          env,
          `/api/v2/accounts/${encodeURIComponent(accountRef)}`,
          {
            method: "DELETE",
            token,
            requestId,
            psu: { ip: actor.customerIp, userAgent: actor.userAgent },
          },
        );
        return "deleted";
      } catch (err) {
        const message = err instanceof Error ? err.message : "";
        logger.warn("finapi.account_delete", {
          requestId,
          accountRef: accountRef.slice(0, 12),
          code: message.slice(0, 80),
        });
        if (message === "FINAPI_HTTP_404") return "gone";
        if (message === "FINAPI_HTTP_423") return "busy";
        return "failed";
      }
    },

    async revoke(
      connectionId: string,
      actor: { userId: string },
    ): Promise<void> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const id = await resolveBankConnectionId(env, token, connectionId);
      if (!id) return;
      await finapiFetch(
        env,
        `/api/v2/bankConnections/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          token,
        },
      );
    },

    async getStatus(
      connectionId: string,
      actor: { userId: string },
    ): Promise<ConnectionStatusView> {
      const env = requireFinapiEnv();
      const token = await getUserToken(env, actor.userId);
      const id = await resolveBankConnectionId(env, token, connectionId);
      if (!id) {
        return {
          status: "pending",
          consentExpiresAt: null,
          lastSyncedAt: null,
        };
      }
      const payload = await finapiFetch(
        env,
        `/api/v2/bankConnections/${encodeURIComponent(id)}`,
        { token },
      );
      const record =
        payload && typeof payload === "object" && !Array.isArray(payload)
          ? (payload as {
              updateStatus?: string;
              categorizationStatus?: string;
              interfaces?: Array<{
                aisConsent?: { expiresAt?: string | null };
              }>;
            })
          : null;
      const expiresAt =
        record?.interfaces?.find((item) => item.aisConsent?.expiresAt)
          ?.aisConsent?.expiresAt ?? null;
      const updateStatus = record?.updateStatus?.toUpperCase() ?? "";
      const status =
        updateStatus === "READY" || updateStatus === "UPDATED"
          ? "active"
          : updateStatus.includes("ERROR")
            ? "error"
            : "pending";
      const bankingInterfaces =
        finapiBankingInterfaceNamesFromConnection(payload);
      const categorization = record?.categorizationStatus?.toUpperCase() ?? "";
      return {
        status,
        consentExpiresAt: expiresAt,
        lastSyncedAt: null,
        categorizationStatus:
          !categorization || categorization === "READY" ? "ready" : "pending",
        bankingInterfaces:
          bankingInterfaces.length > 0 ? bankingInterfaces : null,
      };
    },
  };
}
