import "server-only";

import { and, inArray, sql } from "drizzle-orm";

import { expandDemoCredits } from "@/fixtures/demo/credits";
import { demoId } from "@/fixtures/demo/ids";
import type { DemoDataset, DemoHouseholdId } from "@/fixtures/demo/types";
import { profiles, userSettings, users } from "@/lib/db/auth-schema";
import {
  createCaptainDb,
  getOrCreatePool,
  invalidatePoolForConnectionString,
} from "@/lib/db/connection";
import { withDbConnectionRetry } from "@/lib/db/connection-retry";
import {
  accountStatements,
  accounts,
  alerts,
  auditLog,
  aumSnapshots,
  bankAisConnections,
  btcWatchConnections,
  budgetEntries,
  budgetReceiptLines,
  budgetReceiptMatches,
  budgetRules,
  budgetTransactions,
  etoroConnectConnections,
  holdings,
  householdContracts,
  householdInvites,
  householdMembers,
  households,
  ibkrConnectConnections,
  momentumSignals,
  transactions,
  userInstruments,
  watchlist,
  wealthapiConnectConnections,
  yearEndAum,
} from "@/lib/db/domain-schema";
import { householdBilling } from "@/lib/db/entitlements-schema";
import { captainTotp } from "@/lib/db/two-factor-schema";
import { applyTenantTransactionGuards } from "@/lib/db/with-user";
import {
  assertDemoSeedDatabase,
  assertRealTenantFingerprintUnchanged,
  readRealTenantFingerprint,
} from "@/lib/demo/demo-seed-connect";
import {
  type DemoSeedHostMode,
  DemoTargetRefused,
  demoTable,
  evaluateDemoSeedHost,
} from "@/lib/demo/demo-seed-guard-shared";
import { deleteDemoOwnedHouseholds } from "@/lib/demo/demo-seed-teardown";
import type { DemoTenantActionName } from "@/lib/demo/demo-tenant-ops-shared";
import { buildDemoTenantAuditRows } from "@/lib/demo/demo-tenant-ops-shared";
import { assertDemoWriteTargets } from "@/lib/demo/demo-write-guard";
import { DEMO_TENANT_EMAIL_PATTERN } from "@/lib/ops/fixture-tenant-shared";

const SECRET = "demo-rejected-key";

function allowedDemoSeedMode(mode: DemoSeedHostMode): "local" | "e2e" {
  if (mode === "production") {
    throw new DemoTargetRefused("Production is refused. There is no override.");
  }
  return mode;
}

function at(iso: string): Date {
  return new Date(iso);
}

function ownerOf(dataset: DemoDataset, householdId: DemoHouseholdId) {
  const household = dataset.households.find((row) => row.id === householdId);
  const owner = dataset.users.find(
    (row) => row.email === household?.ownerEmail,
  );
  if (!household || !owner) {
    throw new Error(`Demo household ${householdId} has no owner`);
  }
  return { household, owner };
}

function accountBySlug(
  dataset: DemoDataset,
  householdId: DemoHouseholdId,
  slug: string,
) {
  const row = dataset.accounts.find(
    (account) => account.householdId === householdId && account.slug === slug,
  );
  if (!row) throw new Error(`Missing demo account ${householdId}/${slug}`);
  return row;
}

async function insertChunks<T>(
  rows: T[],
  write: (chunk: T[]) => Promise<void>,
): Promise<void> {
  for (let index = 0; index < rows.length; index += 200) {
    const chunk = rows.slice(index, index + 200);
    if (chunk.length > 0) await write(chunk);
  }
}

/**
 * Replace demo tenants in one transaction.
 * Aborts with nothing written when any touched user or household is not a
 * demo tenant. Does not call Stripe, mail, or finAPI, and does not write
 * shared price tables. is_demo is set only on these inserts.
 */
export async function writeDemoDataset(
  dataset: DemoDataset,
  input: {
    /** Connection the resolver already accepted. The writer does not read env. */
    url: string;
    passwordHash: string;
    totpSecretEnc: string | null;
    audit?: {
      actorUserId: string;
      action: DemoTenantActionName;
      scope: "missing" | "one" | "all" | "password";
      mode?: "created" | "updated";
    };
  },
): Promise<{ users: number }> {
  const host = evaluateDemoSeedHost(input.url);
  if (!host.ok) throw new DemoTargetRefused(host.message);
  const mode = allowedDemoSeedMode(host.mode);
  const needsTotp = dataset.users.some((row) => row.totp !== "off");
  if (needsTotp && !input.totpSecretEnc?.startsWith("enc:v1:")) {
    throw new Error(
      "TOTP rows need DEMO_SEED_TOTP_SECRET encrypted with INTEGRATION_SECRETS_KEY.",
    );
  }

  const clock = at(dataset.clock);
  const credits = expandDemoCredits(dataset);

  await withDbConnectionRetry(
    async () => {
      const pool = getOrCreatePool(input.url, {});
      const db = createCaptainDb(pool);
      await db.transaction(async (tx) => {
        await applyTenantTransactionGuards(tx);
        await assertDemoSeedDatabase(tx, mode);
        const realBefore = await readRealTenantFingerprint(tx);
        const touched = await assertDemoWriteTargets(tx, dataset);
        const existingIds = touched.userIds;
        for (const id of existingIds) {
          await deleteDemoOwnedHouseholds(tx, id);
        }
        if (existingIds.length > 0) {
          await tx
            .delete(demoTable(auditLog))
            .where(
              and(
                inArray(auditLog.userId, existingIds),
                sql`exists (select 1 from users demo_audit_user where demo_audit_user.id = ${auditLog.userId} and lower(demo_audit_user.email) ~* ${DEMO_TENANT_EMAIL_PATTERN})`,
              ),
            );
          await tx
            .delete(demoTable(users))
            .where(
              and(
                inArray(users.id, existingIds),
                sql`lower(${users.email}) ~* ${DEMO_TENANT_EMAIL_PATTERN}`,
              ),
            );
        }

        await tx.insert(demoTable(users)).values(
          dataset.users.map((row) => ({
            id: row.id,
            name: row.name,
            email: row.email,
            emailVerified: clock,
            passwordHash: input.passwordHash,
          })),
        );
        await tx.insert(demoTable(profiles)).values(
          dataset.users.map((row) => ({
            id: row.id,
            displayName: row.name,
            baseCurrency: "EUR",
            onboardingCompletedAt: clock,
            createdAt: clock,
            updatedAt: clock,
          })),
        );
        await tx.insert(demoTable(userSettings)).values(
          dataset.users.map((row) => {
            const { household } = ownerOf(dataset, row.householdId);
            return {
              userId: row.id,
              locale: row.locale,
              bridgeQuietMode: true,
              illiquidEnabled: household.illiquidEnabled,
              contractsEnabled: household.contractsEnabled,
              updatedAt: clock,
            };
          }),
        );
        await tx.insert(demoTable(households)).values(
          dataset.households.map((row) => {
            const { owner } = ownerOf(dataset, row.id);
            return {
              id: row.householdUuid,
              name: row.name,
              ownerId: owner.id,
              aiAutoDisabled: row.aiAutoDisabled,
              aiAutoDisabledAt: row.aiAutoDisabled ? clock : null,
              aiAutoDisabledBy: row.aiAutoDisabled ? owner.id : null,
              aiAutoDisabledReason: row.aiAutoDisabled ? "demo" : null,
              isDemo: true,
              demoResetAt: clock,
              createdAt: clock,
            };
          }),
        );
        await tx.insert(demoTable(householdMembers)).values(
          dataset.users.map((row) => ({
            householdId: ownerOf(dataset, row.householdId).household
              .householdUuid,
            userId: row.id,
            role: row.role,
            joinedAt: clock,
          })),
        );
        await tx.insert(demoTable(householdBilling)).values(
          dataset.households.map((row) => ({
            householdId: row.householdUuid,
            planId: row.planId,
            billingMode: row.billingMode,
            stripeCustomerId: row.stripeCustomerId,
            stripeSubscriptionId: row.stripeSubscriptionId,
            subscriptionStatus: row.subscriptionStatus,
            currentPeriodEnd: row.currentPeriodEnd
              ? at(row.currentPeriodEnd)
              : null,
            signupTrialUsedAt: row.signupTrialUsedAt
              ? at(row.signupTrialUsedAt)
              : null,
            compedUntil: row.compedUntil ? at(row.compedUntil) : null,
            compedNote: row.compedNote,
            updatedAt: clock,
          })),
        );
        if (dataset.invites.length > 0) {
          await tx.insert(demoTable(householdInvites)).values(
            dataset.invites.map((row) => ({
              id: row.id,
              householdId: ownerOf(dataset, row.householdId).household
                .householdUuid,
              email: row.email,
              role: row.role,
              tokenHash: row.tokenHash,
              invitedBy: ownerOf(dataset, row.householdId).owner.id,
              expiresAt: at(row.expiresAt),
              createdAt: clock,
            })),
          );
        }

        const accountRows = dataset.accounts.map((row) => {
          const { owner, household } = ownerOf(dataset, row.householdId);
          return {
            id: row.id,
            userId: owner.id,
            householdId: household.householdUuid,
            name: row.name,
            slug: row.slug,
            accountType: row.accountType,
            attribution: row.attribution,
            nativeCurrency: row.currency,
            iban: null,
            ibanLast4: row.ibanLast4,
            network: row.network,
            yourValue: row.yourValue,
            includeInTotal: row.includeInTotal,
            isActive: row.isActive,
            remainingPrincipal: row.remainingPrincipal,
            valueAsOf: row.yourValue ? dataset.clock.slice(0, 10) : null,
            remainingPrincipalAsOf: row.remainingPrincipal
              ? dataset.clock.slice(0, 10)
              : null,
            sortOrder: row.sortOrder,
            createdAt: clock,
            updatedAt: clock,
          };
        });
        if (accountRows.length > 0) {
          await tx.insert(demoTable(accounts)).values(accountRows);
        }
        for (const row of dataset.accounts) {
          if (!row.linkedLoanSlug) continue;
          const loan = accountBySlug(
            dataset,
            row.householdId,
            row.linkedLoanSlug,
          );
          await tx
            .update(demoTable(accounts))
            .set({ linkedLoanAccountId: loan.id, updatedAt: clock })
            .where(sql`${accounts.id} = ${row.id}`);
        }

        const instruments = new Map<
          string,
          {
            id: string;
            userId: string;
            symbol: string;
            name: string;
            assetClass: (typeof dataset.holdings)[number]["assetClass"];
            pricingTicker: string;
            coingeckoId: string | null;
          }
        >();
        for (const row of dataset.holdings) {
          const { owner } = ownerOf(dataset, row.householdId);
          const key = `${owner.id}:${row.symbol}`;
          const next = {
            id: demoId(`instrument:${owner.id}:${row.symbol}`),
            userId: owner.id,
            symbol: row.symbol,
            name: row.name,
            assetClass: row.assetClass,
            pricingTicker: row.pricingTicker ?? row.symbol,
            coingeckoId: row.coingeckoId,
          };
          const prev = instruments.get(key);
          if (!prev || (row.coingeckoId && !prev.coingeckoId)) {
            instruments.set(key, next);
          }
        }
        const instrumentRows = [...instruments.values()].map((row) => ({
          ...row,
          createdAt: clock,
          updatedAt: clock,
        }));
        if (instrumentRows.length > 0) {
          await tx.insert(demoTable(userInstruments)).values(instrumentRows);
        }
        if (dataset.holdings.length > 0)
          await tx.insert(demoTable(holdings)).values(
            dataset.holdings.map((row) => {
              const { owner } = ownerOf(dataset, row.householdId);
              const account = accountBySlug(
                dataset,
                row.householdId,
                row.accountSlug,
              );
              return {
                id: row.id,
                userId: owner.id,
                accountId: account.id,
                symbol: row.symbol,
                name: row.name,
                assetClass: row.assetClass,
                currency: row.currency,
                quantity: row.quantity,
                lastPrice: row.lastPrice,
                priceUpdatedAt: row.priceUpdatedAt
                  ? at(row.priceUpdatedAt)
                  : null,
                createdAt: clock,
                updatedAt: clock,
              };
            }),
          );
        if (dataset.transactions.length > 0)
          await tx.insert(demoTable(transactions)).values(
            dataset.transactions.map((row) => {
              const { owner } = ownerOf(dataset, row.householdId);
              const account = accountBySlug(
                dataset,
                row.householdId,
                row.accountSlug,
              );
              return {
                id: row.id,
                userId: owner.id,
                accountId: account.id,
                symbol: row.symbol,
                transactionType: row.transactionType,
                quantity: row.quantity,
                price: row.price,
                amount: row.amount,
                amountEur: row.amountEur,
                fee: row.fee,
                currency: row.currency,
                transactionDate: row.transactionDate,
                createdAt: clock,
                updatedAt: clock,
              };
            }),
          );

        if (dataset.contracts.length > 0)
          await tx.insert(demoTable(householdContracts)).values(
            dataset.contracts.map((row) => {
              const { owner } = ownerOf(dataset, row.householdId);
              const loan = row.linkedLoanSlug
                ? accountBySlug(dataset, row.householdId, row.linkedLoanSlug)
                : null;
              return {
                id: row.id,
                userId: owner.id,
                displayName: row.displayName,
                currency: row.currency,
                cadence: row.cadence,
                kind: row.kind,
                status: "active",
                customerNumber: null,
                notes: null,
                linkedLoanAccountId: loan?.id ?? null,
                monthlyEquivalent: row.monthlyEquivalent,
                createdAt: clock,
                updatedAt: clock,
              };
            }),
          );
        if (dataset.budgetEntries.length > 0)
          await tx.insert(demoTable(budgetEntries)).values(
            dataset.budgetEntries.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              year: row.year,
              month: row.month,
              category: row.category,
              flow: row.flow,
              planned: row.planned,
              createdAt: clock,
              updatedAt: clock,
            })),
          );
        if (dataset.actuals.length > 0)
          await tx.insert(demoTable(budgetTransactions)).values(
            dataset.actuals.map((row) => {
              const { owner } = ownerOf(dataset, row.householdId);
              const account = accountBySlug(
                dataset,
                row.householdId,
                row.accountSlug,
              );
              const contract = row.contractSlug
                ? dataset.contracts.find(
                    (item) =>
                      item.householdId === row.householdId &&
                      item.slug === row.contractSlug,
                  )
                : undefined;
              return {
                id: row.id,
                userId: owner.id,
                accountId: account.id,
                contractId: contract?.id ?? null,
                date: row.date,
                payee: "",
                amount: row.amount,
                flow: row.flow,
                category: row.category,
                cleared: row.cleared,
                transferPairId: row.transferPairKey
                  ? demoId(`xfer:${row.householdId}:${row.transferPairKey}`)
                  : null,
                splitRole: row.splitRole,
                splitParentId:
                  row.splitRole === "leg" && row.splitParentKey
                    ? demoId(`actual:${row.householdId}:${row.splitParentKey}`)
                    : null,
                importHash: row.splitRole === "leg" ? null : `demo:${row.id}`,
                createdAt: clock,
                updatedAt: clock,
              };
            }),
          );

        if (dataset.rules.length > 0) {
          await tx.insert(demoTable(budgetRules)).values(
            dataset.rules.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              payeeContains: row.payeeContains,
              category: row.category,
              flow: row.flow,
              linkedContractId:
                dataset.contracts.find(
                  (item) =>
                    item.householdId === row.householdId &&
                    item.slug === row.contractSlug,
                )?.id ?? null,
              createdAt: clock,
            })),
          );
        }
        if (dataset.receipts.length > 0) {
          await tx.insert(demoTable(budgetReceiptMatches)).values(
            dataset.receipts.map((row) => ({
              id: row.matchId,
              userId: ownerOf(dataset, row.householdId).owner.id,
              identityId: demoId(`actual:${row.householdId}:${row.actualKey}`),
              source: "demo",
              sourceHash: row.sourceHash,
              createdAt: clock,
            })),
          );
          await tx.insert(demoTable(budgetReceiptLines)).values(
            dataset.receipts.flatMap((row) =>
              row.lines.map((line) => ({
                id: line.id,
                matchId: row.matchId,
                userId: ownerOf(dataset, row.householdId).owner.id,
                title: line.title,
                amount: line.amount,
                sourceHash: `${row.sourceHash}:${line.id}`,
              })),
            ),
          );
        }
        if (dataset.statements.length > 0) {
          await tx.insert(demoTable(accountStatements)).values(
            dataset.statements.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              accountId: accountBySlug(
                dataset,
                row.householdId,
                row.accountSlug,
              ).id,
              periodStart: row.periodStart,
              periodEnd: row.periodEnd,
              openingBalance: row.openingBalance,
              closingBalance: row.closingBalance,
              source: "manual",
              integrityStatus: row.integrityStatus,
              createdAt: clock,
            })),
          );
        }
        if (dataset.ais.length > 0) {
          await tx.insert(demoTable(bankAisConnections)).values(
            dataset.ais.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              accountId: accountBySlug(
                dataset,
                row.householdId,
                row.accountSlug,
              ).id,
              provider: row.provider,
              institutionId: row.institutionId,
              institutionName: row.institutionName,
              requisitionId: row.requisitionId,
              status: row.status,
              ibanMasked: row.ibanMasked,
              remoteKind: row.remoteKind,
              remoteHolderName: null,
              createdAt: clock,
              updatedAt: clock,
            })),
          );
        }

        for (const row of dataset.brokers) {
          const { owner } = ownerOf(dataset, row.householdId);
          const account = accountBySlug(
            dataset,
            row.householdId,
            row.accountSlug,
          );
          if (row.secretPlaceholder !== SECRET) {
            throw new Error(
              "Demo connector secrets must be the rejected placeholder.",
            );
          }
          if (row.kind === "ibkr") {
            await tx.insert(demoTable(ibkrConnectConnections)).values({
              id: row.id,
              userId: owner.id,
              accountId: account.id,
              ibkrAccountId: "DEMO0000",
              tokenEncrypted: SECRET,
              queryId: "demo-query",
              accountLast4: "0000",
              status: row.status,
              createdAt: clock,
              updatedAt: clock,
            });
          } else if (row.kind === "etoro") {
            await tx.insert(demoTable(etoroConnectConnections)).values({
              id: row.id,
              userId: owner.id,
              accountId: account.id,
              realCid: "demo-cid",
              apiKeyEncrypted: SECRET,
              userKeyEncrypted: SECRET,
              displayUsername: "demo",
              cidLast4: "0000",
              status: row.status,
              createdAt: clock,
              updatedAt: clock,
            });
          } else if (row.kind === "wealthapi") {
            await tx.insert(demoTable(wealthapiConnectConnections)).values({
              id: row.id,
              userId: owner.id,
              accountId: account.id,
              vendorUserId: "demo-vendor",
              refreshEncrypted: SECRET,
              bankSlug: "demo-bank",
              brandLabel: "Demo Bank",
              status: row.status,
              createdAt: clock,
              updatedAt: clock,
            });
          } else {
            await tx.insert(demoTable(btcWatchConnections)).values({
              id: row.id,
              userId: owner.id,
              accountId: account.id,
              xpubEncrypted: SECRET,
              xpubFingerprint: "00000000",
              status: row.status,
              createdAt: clock,
              updatedAt: clock,
            });
          }
        }

        await insertChunks(credits, async (chunk) => {
          await tx.insert(demoTable(auditLog)).values(
            chunk.map((row) => ({
              userId: dataset.users.find((user) => user.email === row.userEmail)
                ?.id,
              action: row.action,
              entityType: "demo",
              metadata: {
                billedCredits: row.billedCredits,
                task: row.task,
                datasetVersion: row.datasetVersion,
                period: row.period,
              },
              createdAt: at(row.createdAt),
            })),
          );
        });

        if (dataset.aumSnapshots.length > 0) {
          await tx.insert(demoTable(aumSnapshots)).values(
            dataset.aumSnapshots.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              snapshotDate: row.snapshotDate,
              totalAum: row.totalAum,
              createdAt: clock,
            })),
          );
        }
        if (dataset.yearEnd.length > 0) {
          await tx.insert(demoTable(yearEndAum)).values(
            dataset.yearEnd.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              year: row.year,
              asOfDate: row.asOfDate,
              totalAum: row.totalAum,
              notes: "demo-synthetic",
              confirmedAt: clock,
              createdAt: clock,
              updatedAt: clock,
            })),
          );
        }
        if (dataset.watchlist.length > 0) {
          await tx.insert(demoTable(watchlist)).values(
            dataset.watchlist.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              symbol: row.symbol,
              assetClass: row.assetClass,
              createdAt: clock,
            })),
          );
        }
        if (dataset.alerts.length > 0) {
          await tx.insert(demoTable(alerts)).values(
            dataset.alerts.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              symbol: row.symbol,
              alertType: row.alertType,
              threshold: row.threshold,
              isActive: row.armed,
              lastTriggeredAt: row.triggeredAt ? at(row.triggeredAt) : null,
              createdAt: clock,
            })),
          );
        }
        if (dataset.momentum.length > 0) {
          await tx.insert(demoTable(momentumSignals)).values(
            dataset.momentum.map((row) => ({
              id: row.id,
              userId: ownerOf(dataset, row.householdId).owner.id,
              symbol: row.symbol,
              assetClass: row.assetClass,
              compositeScore: row.compositeScore,
              signal: row.signal,
              computedAt: clock,
            })),
          );
        }
        if (input.audit && dataset.households.length > 0) {
          await tx.insert(demoTable(auditLog)).values(
            buildDemoTenantAuditRows({
              actorUserId: input.audit.actorUserId,
              action: input.audit.action,
              scope: input.audit.scope,
              mode: input.audit.mode,
              households: dataset.households.map((row) => ({
                householdId: row.householdUuid,
                email: row.ownerEmail,
                planId: row.planId,
                key: row.id,
              })),
              createdAt: clock,
            }),
          );
        }

        const totpUsers = dataset.users.filter((row) => row.totp !== "off");
        if (totpUsers.length > 0 && input.totpSecretEnc) {
          await tx.insert(demoTable(captainTotp)).values(
            totpUsers.map((row) => ({
              userId: row.id,
              secretEnc: input.totpSecretEnc as string,
              enabledAt: row.totp === "on" ? clock : null,
              createdAt: clock,
            })),
          );
        }
        assertRealTenantFingerprintUnchanged(
          realBefore,
          await readRealTenantFingerprint(tx),
        );
      });
    },
    {
      label: "writeDemoDataset",
      onRetry: () => invalidatePoolForConnectionString(input.url),
    },
  );

  return { users: dataset.users.length };
}
