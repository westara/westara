import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";

import { AccountsSettingsTable } from "@/components/captain/accounts-settings-table";
import { getSession } from "@/lib/auth/session";
import { getAccountsSettings } from "@/lib/captain/accounts";
import {
  accountsDeepLinkAccountId,
  accountsSurfaceForQuery,
  firstAccountsSearchParam,
  parseAccountsSlice,
} from "@/lib/captain/accounts/accounts-slice-shared";
import {
  isIlliquidAccountType,
  isLoanEligibleOther,
} from "@/lib/captain/accounts/illiquid-shared";
import { loadBankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-service";
import type { BankAisPlatformStatus } from "@/lib/captain/bank-ais/bank-ais-shared";
import { loadKontenRingMarketBook } from "@/lib/captain/bridge";
import { redirectOnMissingProfile } from "@/lib/captain/bridge/bridge-page-guards";
import {
  latestStatementByAccountId,
  overlayAccountStatementClosings,
} from "@/lib/captain/budget/budget-statement-shared";
import {
  getLatestAccountStatements,
  getLatestClosingByAccountIds,
} from "@/lib/captain/budget/budget-statements";
import { isPortemonnaieEnabledForUser } from "@/lib/captain/budget/portemonnaie-enabled";
import { getFxRatesToBase } from "@/lib/captain/fx/fx-service";
import { amountInBaseCurrency } from "@/lib/captain/fx/fx-shared";
import { getCaptainProfile } from "@/lib/captain/profile";
import { getIlliquidEnabled } from "@/lib/captain/profile/user-settings";
import { userHasFeature } from "@/lib/entitlements/access";
import {
  firstPersonSearchParam,
  parseHouseholdPersonFilter,
} from "@/lib/household/ledger-scope-shared";

export async function generateMetadata({
  searchParams,
}: {
  searchParams: Promise<{
    view?: string | string[];
    slice?: string | string[];
  }>;
}): Promise<Metadata> {
  const t = await getTranslations("pages.accounts");
  const params = await searchParams;
  const illiquid =
    accountsSurfaceForQuery(
      firstAccountsSearchParam(params.view),
      parseAccountsSlice(firstAccountsSearchParam(params.slice)),
    ) === "illiquid";
  return {
    title: illiquid ? t("illiquidTitle") : t("title"),
    description: illiquid ? t("illiquidDescription") : t("description"),
  };
}

export default async function AccountsPage({
  searchParams,
}: {
  searchParams: Promise<{
    person?: string | string[];
    view?: string | string[];
    slice?: string | string[];
    account?: string | string[];
  }>;
}) {
  const session = await getSession();
  const userId = session?.user?.id;

  if (!userId) {
    return null;
  }

  const params = await searchParams;
  const person = firstPersonSearchParam(params.person);
  const view = firstAccountsSearchParam(params.view);
  const sliceParam = firstAccountsSearchParam(params.slice);
  const account = firstAccountsSearchParam(params.account);
  const personFilter = parseHouseholdPersonFilter(person);
  const slice = parseAccountsSlice(sliceParam);
  const surfaceView = accountsSurfaceForQuery(view, slice);

  const [
    accounts,
    statements,
    profile,
    t,
    illiquidEntitled,
    illiquidEnabled,
    bankAis,
    marketBook,
    portemonnaieEnabled,
  ] = await Promise.all([
    getAccountsSettings(userId, personFilter),
    getLatestAccountStatements(userId, 30, personFilter).catch(() => []),
    getCaptainProfile(userId),
    getTranslations("pages.accounts"),
    userHasFeature(userId, "illiquid_assets"),
    getIlliquidEnabled(userId),
    loadBankAisPlatformStatus(userId, personFilter),
    loadKontenRingMarketBook(userId, personFilter),
    isPortemonnaieEnabledForUser(userId),
  ]).catch(redirectOnMissingProfile);
  const openBankingEntitled = bankAis.entitled;
  const initialAis: BankAisPlatformStatus = bankAis;

  // Reuse loanClosingBase already computed by getAccountsSettings; only query
  // closings for linked loan IDs that weren't already covered there.
  const loanClosings: Record<string, number | null> = {};
  const coveredLoanIds = new Set<string>();
  for (const row of accounts) {
    if (
      isLoanEligibleOther({
        accountType: row.accountType,
        remoteKind: row.aisRemoteKind,
      })
    ) {
      coveredLoanIds.add(row.id);
      if (row.loanClosingBase !== undefined) {
        loanClosings[row.id] = row.loanClosingBase;
      }
    }
  }
  const missingLinkedLoanIds = [
    ...new Set(
      accounts
        .map((row) =>
          isIlliquidAccountType(row.accountType)
            ? row.linkedLoanAccountId
            : null,
        )
        .filter(
          (id): id is string =>
            typeof id === "string" && id.length > 0 && !coveredLoanIds.has(id),
        ),
    ),
  ];
  if (missingLinkedLoanIds.length > 0) {
    const loanById = new Map(accounts.map((row) => [row.id, row]));
    const currencies = new Set<string>([profile.baseCurrency]);
    for (const id of missingLinkedLoanIds) {
      const loan = loanById.get(id);
      if (loan) currencies.add(loan.nativeCurrency);
    }
    const [loanClosingsNative, rates] = await Promise.all([
      getLatestClosingByAccountIds(
        userId,
        missingLinkedLoanIds,
        personFilter,
      ).catch((): Record<string, number | null> => ({})),
      getFxRatesToBase([...currencies], profile.baseCurrency),
    ]);
    for (const [id, closing] of Object.entries(loanClosingsNative)) {
      const loan = loanById.get(id);
      loanClosings[id] = amountInBaseCurrency(
        closing,
        loan?.nativeCurrency ?? profile.baseCurrency,
        profile.baseCurrency,
        rates,
      );
    }
  }
  const byAccount = overlayAccountStatementClosings(
    latestStatementByAccountId(statements),
    loanClosings,
  );

  return (
    <AccountsSettingsTable
      key={String(accounts.length)}
      rows={accounts}
      statementByAccountId={Object.fromEntries(byAccount)}
      baseCurrency={profile.baseCurrency}
      pageChrome={{
        title: surfaceView === "illiquid" ? t("illiquidTitle") : t("title"),
        description:
          surfaceView === "illiquid"
            ? t("illiquidDescription")
            : t("shellDescription"),
      }}
      surfaceView={surfaceView}
      illiquidEntitled={illiquidEntitled}
      illiquidEnabled={illiquidEnabled}
      marketBook={marketBook}
      openBankingConfigured={bankAis.configured}
      openBankingEntitled={openBankingEntitled}
      initialAis={initialAis}
      portemonnaieEnabled={portemonnaieEnabled}
      portemonnaieWriteUserId={
        personFilter.kind === "person" ? personFilter.userId : userId
      }
      portemonnaieSubjectIsViewer={
        personFilter.kind !== "person" || personFilter.userId === userId
      }
      slice={slice}
      openAccountId={accountsDeepLinkAccountId(
        account ? `account=${encodeURIComponent(account)}` : null,
      )}
    />
  );
}
