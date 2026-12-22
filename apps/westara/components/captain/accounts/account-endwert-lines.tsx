"use client";

import { Plus } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts-hub-action-button";
import {
  StatementSheet,
  type StatementSheetTarget,
} from "@/components/captain/fleet/statement-sheet";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import type { FleetAccount } from "@/lib/captain/fleet/fleet-shared";
import { listStatementLinesClient } from "@/lib/captain/statements/statement-client";
import {
  type StatementLine,
  statementStandSummary,
} from "@/lib/captain/statements/statement-shared";

type AccountEndwertLinesProps = {
  account: AccountSettingsRow;
  baseCurrency: string;
  onAccountsChanged?: () => void;
};

export function AccountEndwertLines({
  account,
  baseCurrency,
  onAccountsChanged,
}: AccountEndwertLinesProps) {
  const t = useTranslations("fleet");
  const formatLocale = useFormatLocale();
  const [lines, setLines] = useState<StatementLine[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [target, setTarget] = useState<StatementSheetTarget | null>(null);
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (reloadKey < 0) return;
    let cancelled = false;
    void listStatementLinesClient().then((result) => {
      if (cancelled) return;
      if (!result.ok) {
        setLoadError(result.error);
        return;
      }
      setLoadError(null);
      setLines(
        result.data.lines.filter((line) => line.accountId === account.id),
      );
    });
    return () => {
      cancelled = true;
    };
  }, [account.id, reloadKey]);

  const stand = statementStandSummary(lines);
  const depot: FleetAccount = {
    id: account.id,
    name: account.name,
    color: account.color,
    accountType: account.accountType,
    nativeCurrency: account.nativeCurrency,
    ownerLabel: account.ownerLabel,
    statementBook: true,
  };
  const fleetHref = `/fleet?view=statement&accountId=${account.id}`;

  return (
    <section
      className="accounts-hub-section space-y-2.5"
      data-testid="account-endwert-lines"
    >
      {stand?.kind === "date" ? (
        <p className="captain-type-meta text-muted-foreground">
          {t("statement.stand")}{" "}
          <FormattedDate text={formatDate(stand.asOf, formatLocale)} />
        </p>
      ) : stand?.kind === "many" ? (
        <p className="captain-type-meta text-muted-foreground">
          {t("statement.positions", { count: stand.count })}
        </p>
      ) : null}
      {loadError ? (
        <p className="text-sm text-destructive">{loadError}</p>
      ) : null}
      {lines.length > 0 ? (
        <ul className="flex flex-col">
          {lines.map((line) => (
            <li key={line.id}>
              <button
                type="button"
                className="flex w-full items-baseline justify-between gap-3 rounded-md px-1 py-2 text-left hover:bg-muted/40"
                onClick={() => setTarget({ mode: "line", line })}
              >
                <span className="min-w-0">
                  <span className="block truncate text-base font-semibold">
                    {line.name}
                  </span>
                  <span className="captain-type-meta text-muted-foreground">
                    <FormattedDate text={formatDate(line.asOf, formatLocale)} />
                    {line.stale ? ` · ${t("statement.stale")}` : ""}
                  </span>
                </span>
                <span className="shrink-0 font-mono text-base tabular-nums">
                  <FormattedAmount
                    text={formatMoney(
                      line.valueBase ?? line.valueNative,
                      line.valueBase == null ? line.currency : baseCurrency,
                      true,
                      formatLocale,
                    )}
                  />
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      <AccountsHubActionButton
        type="button"
        actionVariant="secondary"
        leading={<Plus className="size-4" />}
        onClick={() =>
          setTarget({
            mode: "create",
            accountId: account.id,
            defaultName: lines.length === 0 ? account.name : "",
          })
        }
      >
        {lines.length === 0 ? t("statement.menu") : t("statement.addPosition")}
      </AccountsHubActionButton>
      {lines.length > 0 ? (
        <Link
          href={fleetHref}
          className="captain-type-meta captain-focus-ring inline-flex min-h-11 items-center text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
        >
          {t("statement.showInFleet")}
        </Link>
      ) : null}
      {target ? (
        <StatementSheet
          key={target.mode === "line" ? target.line.id : "create"}
          open
          target={target}
          accounts={[depot]}
          baseCurrency={baseCurrency}
          onOpenChange={(next) => {
            if (!next) setTarget(null);
          }}
          onSaved={() => {
            setReloadKey((value) => value + 1);
            onAccountsChanged?.();
          }}
        />
      ) : null}
    </section>
  );
}
