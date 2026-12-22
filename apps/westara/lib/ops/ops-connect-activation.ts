import "server-only";

import { and, eq, inArray, ne, sql } from "drizzle-orm";

import { withOwnerDb } from "@/lib/db";
import {
  bankAisConnections,
  etoroConnectConnections,
  ibkrConnectConnections,
  wealthapiConnectConnections,
} from "@/lib/db/domain-schema";
import { notDemoUserSql } from "@/lib/demo/not-demo-tenant-sql";
import {
  emptyOpsConnectActivationCounts,
  type OpsConnectActivationCounts,
} from "@/lib/ops/ops-connect-activation-shared";

const LIVE_BROKER_STATUSES = ["active", "error"] as const;

/**
 * Anonymous household counts for GTM / Pulse.
 * Reads live tables — no new store, no user ids in the payload.
 */
export async function loadOpsConnectActivationCounts(): Promise<OpsConnectActivationCounts> {
  try {
    return await withOwnerDb(async (db) => {
      const notDemoAis = notDemoUserSql(sql`${bankAisConnections.userId}`);
      const liveWhere = and(
        ne(bankAisConnections.status, "revoked"),
        notDemoAis,
      );
      const loginKey = sql`coalesce(${bankAisConnections.vendorConnectionId}, ${bankAisConnections.requisitionId})`;
      const [aisUsers, depotUsers, multiLogin, etoro, ibkr, wealthapi] =
        await Promise.allSettled([
          db
            .selectDistinct({ userId: bankAisConnections.userId })
            .from(bankAisConnections)
            .where(liveWhere),
          db
            .selectDistinct({ userId: bankAisConnections.userId })
            .from(bankAisConnections)
            .where(and(liveWhere, eq(bankAisConnections.remoteKind, "depot"))),
          db
            .select({ userId: bankAisConnections.userId })
            .from(bankAisConnections)
            .where(liveWhere)
            .groupBy(bankAisConnections.userId)
            .having(sql`count(distinct ${loginKey}) >= 2`),
          db
            .select({
              n: sql<number>`count(distinct ${etoroConnectConnections.userId})`,
            })
            .from(etoroConnectConnections)
            .where(
              and(
                inArray(etoroConnectConnections.status, LIVE_BROKER_STATUSES),
                notDemoUserSql(sql`${etoroConnectConnections.userId}`),
              ),
            ),
          db
            .select({
              n: sql<number>`count(distinct ${ibkrConnectConnections.userId})`,
            })
            .from(ibkrConnectConnections)
            .where(
              and(
                inArray(ibkrConnectConnections.status, LIVE_BROKER_STATUSES),
                notDemoUserSql(sql`${ibkrConnectConnections.userId}`),
              ),
            ),
          db
            .select({
              n: sql<number>`count(distinct ${wealthapiConnectConnections.userId})`,
            })
            .from(wealthapiConnectConnections)
            .where(
              and(
                inArray(
                  wealthapiConnectConnections.status,
                  LIVE_BROKER_STATUSES,
                ),
                notDemoUserSql(sql`${wealthapiConnectConnections.userId}`),
              ),
            ),
        ]);

      const rows = (result: PromiseSettledResult<{ userId: string }[]>) =>
        result.status === "fulfilled" ? result.value.length : 0;
      const scalar = (result: PromiseSettledResult<{ n: number }[]>) =>
        result.status === "fulfilled" ? Number(result.value[0]?.n ?? 0) : 0;

      return {
        householdsWithAis: rows(aisUsers),
        householdsWithDepot: rows(depotUsers),
        householdsWithMultiLogin: rows(multiLogin),
        etoroHouseholds: scalar(etoro),
        ibkrHouseholds: scalar(ibkr),
        wealthapiHouseholds: scalar(wealthapi),
      };
    });
  } catch {
    return emptyOpsConnectActivationCounts();
  }
}
