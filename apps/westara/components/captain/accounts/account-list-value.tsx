"use client";

import { useTranslations } from "next-intl";

import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { accountSaldoToneClass } from "@/lib/captain/accounts/account-saldo-tone-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  type IlliquidListWhisperKind,
  illiquidListValueState,
  illiquidOwnerGroupIncludedNet,
} from "@/lib/captain/accounts/illiquid-net-shared";
import { isIlliquidAccountType } from "@/lib/captain/accounts/illiquid-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { isReceivableAccountType } from "@/lib/captain/receivables/receivable-types-shared";
import { cn } from "@/lib/utils";

function loanSourceFor(
  loan: AccountSettingsRow | undefined,
): "ais" | "manual" | null {
  if (!loan) return null;
  return loan.aisRemoteKind === "loan" ? "ais" : "manual";
}

export function resolveIlliquidListValueState(
  row: AccountSettingsRow,
  loanById: ReadonlyMap<string, AccountSettingsRow>,
  statementClosingByAccountId: Readonly<Record<string, number | null>>,
  baseCurrency?: string | null,
) {
  const loan = row.linkedLoanAccountId
    ? loanById.get(row.linkedLoanAccountId)
    : undefined;
  return illiquidListValueState({
    yourValue: row.yourValue,
    yourValueBase: row.yourValueBase,
    nativeCurrency: row.nativeCurrency,
    baseCurrency,
    linkedLoanAccountId: row.linkedLoanAccountId,
    loanSource: loanSourceFor(loan),
    loanNativeCurrency: loan?.nativeCurrency,
    loanFxMissing: loan?.loanFxMissing,
    statementClosingBalance:
      loan?.loanClosingBase ??
      (row.linkedLoanAccountId
        ? (statementClosingByAccountId[row.linkedLoanAccountId] ?? null)
        : null),
    remainingPrincipal: loan?.remainingPrincipal ?? null,
    remainingPrincipalBase: loan?.remainingPrincipalBase,
  });
}

export function formatIlliquidOwnerGroupAmount(
  rows: readonly AccountSettingsRow[],
  loanById: ReadonlyMap<string, AccountSettingsRow>,
  statementClosingByAccountId: Readonly<Record<string, number | null>>,
  baseCurrency: string,
  formatLocale: string,
  moduleEnabled: boolean,
): string {
  const net = illiquidOwnerGroupIncludedNet({
    rows,
    loanRows: [...loanById.values()],
    moduleEnabled,
    baseCurrency,
    statementClosingByAccountId,
  });
  if (net == null) return "—";
  return formatMoney(net, baseCurrency, true, formatLocale);
}

export function AccountListValue({
  row,
  loanById,
  statementClosingByAccountId,
  baseCurrency,
  formatLocale,
  className,
  whisperClassName,
  onOpenLinkedLoan,
  hideIncludeWhisper = false,
  linkedHomeFxMissing = false,
}: {
  row: AccountSettingsRow;
  loanById: ReadonlyMap<string, AccountSettingsRow>;
  statementClosingByAccountId?: Readonly<Record<string, number | null>>;
  baseCurrency: string;
  formatLocale: string;
  className?: string;
  whisperClassName?: string;
  onOpenLinkedLoan?: (loan: AccountSettingsRow) => void;
  hideIncludeWhisper?: boolean;
  /** EUR loan kept out because the linked home has no FX rate. */
  linkedHomeFxMissing?: boolean;
}) {
  const copy = useAccountsCopy();
  const tBalance = useTranslations("accounts.balance");
  if (row.balanceMissing) {
    return (
      <span
        className={cn(
          "text-muted-foreground",
          className,
          "font-sans font-normal",
        )}
      >
        {tBalance("unknown")}
      </span>
    );
  }
  if (isReceivableAccountType(row.accountType) && row.receivable) {
    const view = row.receivable;
    const baseAmount = view.openBalanceBase;
    const inBase = baseAmount != null && !view.fxMissing;
    const amount = inBase ? baseAmount : view.openBalance;
    const currency = inBase ? baseCurrency : row.nativeCurrency;
    return (
      <span className={cn("inline-flex flex-col items-end gap-0.5", className)}>
        <span className={accountSaldoToneClass(amount)}>
          <FormattedAmount
            text={formatMoney(amount, currency, true, formatLocale)}
          />
        </span>
        {view.fxMissing && view.openBalance > 0 ? (
          <span className="captain-type-meta font-normal text-muted-foreground">
            {copy.illiquid.fxMissing}
          </span>
        ) : null}
      </span>
    );
  }
  if (!isIlliquidAccountType(row.accountType)) {
    if (row.loanBalanceKnown === false) {
      if (row.loanFxMissing) {
        return (
          <span
            className={cn(
              "captain-type-meta font-normal text-muted-foreground",
              className,
            )}
          >
            {copy.illiquid.fxMissing}
          </span>
        );
      }
      return <span className={cn("text-muted-foreground", className)}>—</span>;
    }
    if (linkedHomeFxMissing) {
      return (
        <span
          className={cn("inline-flex flex-col items-end gap-0.5", className)}
        >
          <span className={accountSaldoToneClass(row.totalValue)}>
            <FormattedAmount
              text={formatMoney(
                row.totalValue,
                baseCurrency,
                true,
                formatLocale,
              )}
            />
          </span>
          <span className="captain-type-meta font-normal text-muted-foreground">
            {copy.illiquid.fxMissing}
          </span>
        </span>
      );
    }
    return (
      <span className={cn(accountSaldoToneClass(row.totalValue), className)}>
        <FormattedAmount
          text={formatMoney(row.totalValue, baseCurrency, true, formatLocale)}
        />
      </span>
    );
  }
  const state = resolveIlliquidListValueState(
    row,
    loanById,
    statementClosingByAccountId ?? {},
    baseCurrency,
  );
  const whisper = illiquidWhisperText(
    state.whisper,
    state.net,
    copy.illiquid,
    baseCurrency,
    formatLocale,
  );
  const loan = row.linkedLoanAccountId
    ? loanById.get(row.linkedLoanAccountId)
    : undefined;
  const included =
    row.includeInTotal === true &&
    state.display != null &&
    state.whisper !== "fx_missing";
  const includeWhisper =
    !hideIncludeWhisper && state.display != null && row.includeInTotal !== true
      ? copy.illiquid.notIncluded
      : null;
  return (
    <span className={cn("inline-flex flex-col items-end gap-0.5", className)}>
      <span
        className={included ? "text-[var(--captain-gold)]" : "text-foreground"}
      >
        {state.display == null ? (
          "—"
        ) : (
          <FormattedAmount
            text={formatMoney(
              state.display,
              row.nativeCurrency || baseCurrency,
              true,
              formatLocale,
            )}
          />
        )}
      </span>
      {whisper ? (
        <span
          className={cn(
            "captain-type-meta font-normal text-muted-foreground",
            whisperClassName,
          )}
        >
          <FormattedNumericText text={whisper} />
        </span>
      ) : null}
      {includeWhisper ? (
        <span
          className={cn(
            "captain-type-meta font-normal text-muted-foreground",
            whisperClassName,
          )}
        >
          {includeWhisper}
        </span>
      ) : null}
      {loan ? (
        onOpenLinkedLoan ? (
          <button
            type="button"
            data-account-row-interactive
            className={cn(
              "captain-type-meta captain-touch pointer-events-auto max-w-full truncate font-normal text-muted-foreground underline-offset-2 hover:text-foreground hover:underline",
              whisperClassName,
            )}
            onClick={(event) => {
              event.stopPropagation();
              onOpenLinkedLoan(loan);
            }}
            aria-label={copy.illiquid.linkedLoanOpenAria(loan.name)}
          >
            {loan.name}
          </button>
        ) : (
          <span
            className={cn(
              "captain-type-meta max-w-full truncate font-normal text-muted-foreground",
              whisperClassName,
            )}
          >
            {loan.name}
          </span>
        )
      ) : null}
    </span>
  );
}

function illiquidWhisperText(
  kind: IlliquidListWhisperKind,
  net: number | null,
  copy: {
    afterLoan: (amount: string) => string;
    remainingUnknown: string;
    fxMissing: string;
  },
  baseCurrency: string,
  formatLocale: string,
): string | null {
  if (kind === "fx_missing") return copy.fxMissing;
  if (kind === "remaining_unknown") return copy.remainingUnknown;
  if (kind === "after_loan" && net != null) {
    return copy.afterLoan(formatMoney(net, baseCurrency, true, formatLocale));
  }
  return null;
}
