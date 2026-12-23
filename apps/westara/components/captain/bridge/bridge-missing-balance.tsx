"use client";

import { Landmark } from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { CashBalanceSheet } from "@/components/captain/accounts/cash-balance-sheet";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type {
  BridgeBalancesAsOf,
  BridgeMissingBalance,
} from "@/lib/captain/bridge/bridge-missing-balance-shared";
import {
  formatDate,
  formatDateDayLongMonth,
} from "@/lib/captain/core/formatters";

/** Opens the balance form for the first account the viewer may fill in. */
function EnterBalance({
  missing,
  variant,
}: {
  missing: readonly BridgeMissingBalance[];
  variant: "gold" | "outline";
}) {
  const t = useTranslations("accounts.balance");
  const [open, setOpen] = useState(false);
  const next = missing.find((row) => row.mine);
  if (!next) return null;
  return (
    <>
      <Button
        type="button"
        variant={variant}
        className="captain-touch h-11 max-sm:w-full"
        aria-label={t("enterFor", { name: next.name })}
        data-testid="bridge-enter-balance"
        onClick={() => setOpen(true)}
      >
        {t("enter")}
      </Button>
      <CashBalanceSheet
        account={{ id: next.accountId, name: next.name }}
        open={open}
        onOpenChange={setOpen}
      />
    </>
  );
}

/** No balance anywhere: the total is unknown, not zero. */
export function BridgeBalanceUnknown({
  missing,
}: {
  missing: readonly BridgeMissingBalance[];
}) {
  const t = useTranslations("accounts.balance");
  const formatLocale = useFormatLocale();
  const bookings = missing.reduce((sum, row) => sum + row.bookingCount, 0);
  return (
    <section
      className="space-y-6"
      aria-labelledby="bridge-balance-unknown"
      data-testid="bridge-balance-unknown"
    >
      <div>
        <h2 id="bridge-balance-unknown">
          <span className="bridge-wealth-hero__eyebrow block">
            {t("wealthLabel")}
          </span>
          <span className="mt-1 block font-[family-name:var(--font-captain-display)] text-3xl font-semibold tracking-tight text-foreground">
            {t("wealthUnknown")}
          </span>
        </h2>
        <p className="mt-1 mb-4 text-[0.9375rem] text-pretty text-muted-foreground">
          {t("wealthUnknownBody", { count: bookings })}
        </p>
        <EnterBalance missing={missing} variant="gold" />
      </div>
      <ul className="bridge-dashboard-card list-none divide-y divide-border/40 p-0">
        {missing.map((row) => (
          <li
            key={row.accountId}
            className="flex items-center gap-3 px-4 py-3.5"
          >
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/50 text-foreground">
              <Landmark className="size-4" strokeWidth={1.75} aria-hidden />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[0.9375rem] font-medium text-foreground">
                {row.name}
              </span>
              {row.lastBookingDate ? (
                <span className="block captain-type-meta text-muted-foreground">
                  <FormattedNumericText
                    text={t("rowMeta", {
                      count: row.bookingCount,
                      date: formatDate(row.lastBookingDate, formatLocale),
                    })}
                  />
                </span>
              ) : null}
            </span>
            <span className="shrink-0 text-[0.9375rem] text-muted-foreground">
              {t("unknown")}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** Right under a total: what it leaves out, or which day it stands for. */
export function BridgeBalanceNote({
  missing,
  asOf,
}: {
  missing: readonly BridgeMissingBalance[];
  asOf: BridgeBalancesAsOf | null;
}) {
  const t = useTranslations("accounts.balance");
  const formatLocale = useFormatLocale();
  if (missing.length === 0) {
    return asOf ? (
      <p
        className="mt-1.5 text-[0.9375rem] text-muted-foreground"
        data-testid="bridge-balances-as-of"
      >
        {t("asOf", {
          count: asOf.count,
          date: formatDateDayLongMonth(asOf.asOfDate, formatLocale),
        })}
      </p>
    ) : null;
  }
  return (
    <div className="mt-1.5 space-y-3" data-testid="bridge-balance-without">
      <p className="text-[0.9375rem] text-pretty text-muted-foreground">
        {t("wealthWithout", {
          count: missing.length,
          name: missing[0]?.name ?? "",
        })}
      </p>
      <EnterBalance missing={missing} variant="outline" />
    </div>
  );
}
