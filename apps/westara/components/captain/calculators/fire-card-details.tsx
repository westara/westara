"use client";

import { ChevronRight } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import type { ReactNode } from "react";

import type { FireReportCopy } from "@/hooks/use-fire-report-copy";
import {
  fireAccountLogbookHref,
  fireCardPageHref,
  fireFeeLogbookHref,
} from "@/lib/captain/calculators/fire-card-links-shared";
import {
  type FireAccountSplit,
  type FireFeeBreakdown,
  fireFeeWindowYears,
} from "@/lib/captain/calculators/fire-shared";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";

type Money = (value: number, precise?: boolean) => string;
type CardsCopy = FireReportCopy["cards"];

const ROW_CLASS = "flex items-baseline justify-between gap-3";
const LINK_CLASS =
  "captain-focus-ring min-w-0 truncate rounded-sm text-foreground/90 underline-offset-2 hover:underline";
const AMOUNT_CLASS = "shrink-0 font-mono tabular-nums text-foreground";

function usePersonParam(): string | null {
  return useSearchParams().get(HOUSEHOLD_PERSON_QUERY);
}

/** Folded "Details" under a book card. Same shell for every card. */
function FireCardDetails({
  label,
  cardLabel,
  testId,
  children,
}: {
  label: string;
  /** The card's title, so each "Details" has its own accessible name. */
  cardLabel: string;
  testId: string;
  children: ReactNode;
}) {
  return (
    <details className="group/details" data-testid={testId}>
      <summary className="captain-focus-ring captain-type-meta -mx-1 inline-flex h-11 cursor-pointer list-none items-center gap-1 rounded-md px-1 text-muted-foreground transition-colors duration-[var(--duration-captain-whisper)] hover:text-foreground md:h-8 [&::-webkit-details-marker]:hidden">
        <ChevronRight
          aria-hidden
          className="size-3.5 transition-transform duration-[var(--duration-captain-whisper)] group-open/details:rotate-90 motion-reduce:transition-none"
        />
        {label}
        <span className="sr-only">, {cardLabel}</span>
      </summary>
      <div className="captain-type-meta mt-1 space-y-3 border-t border-border/40 pt-3">
        {children}
      </div>
    </details>
  );
}

/** Label (a link when it leads somewhere) · amount. */
function DetailRow({
  label,
  href,
  note,
  amount,
}: {
  label: string;
  href?: string;
  note?: string;
  amount: string;
}) {
  return (
    <div className={ROW_CLASS}>
      <dt className="flex min-w-0 items-baseline gap-1.5">
        {href ? (
          <Link href={href} className={LINK_CLASS}>
            {label}
          </Link>
        ) : (
          <span className="min-w-0 truncate text-muted-foreground">
            {label}
          </span>
        )}
        {note ? (
          <span className="shrink-0 text-muted-foreground">· {note}</span>
        ) : null}
      </dt>
      <dd className={AMOUNT_CLASS}>{amount}</dd>
    </div>
  );
}

/** Largest accounts, then "Other accounts (n)". */
function AccountRows({
  split,
  href,
  copy,
  money,
}: {
  split: FireAccountSplit;
  href: (accountId: string) => string;
  copy: CardsCopy;
  money: Money;
}) {
  if (split.accounts.length === 0 && split.otherAccountCount === 0) {
    return null;
  }
  return (
    <div className="space-y-1.5">
      <p className="text-muted-foreground">{copy.byAccount}</p>
      <dl className="space-y-1.5">
        {split.accounts.map((account) => (
          <DetailRow
            key={account.accountId}
            label={account.name}
            href={href(account.accountId)}
            amount={money(account.amount, false)}
          />
        ))}
        {split.otherAccountCount > 0 ? (
          <DetailRow
            label={copy.otherAccounts(String(split.otherAccountCount))}
            amount={money(split.otherAccountsAmount, false)}
          />
        ) : null}
      </dl>
    </div>
  );
}

/** Cash and spending behind the reserve months, and where the cash sits. */
export function FireReserveDetails({
  cash,
  avgMonthlyExpense,
  spendMonths,
  split,
  copy,
  money,
}: {
  cash: number;
  avgMonthlyExpense: number | null;
  spendMonths: number;
  split: FireAccountSplit;
  copy: CardsCopy;
  money: Money;
}) {
  const person = usePersonParam();
  return (
    <FireCardDetails
      label={copy.details}
      cardLabel={copy.reserve}
      testId="fire-reserve-details"
    >
      <dl className="space-y-1.5">
        <DetailRow
          label={copy.reserveCash}
          href={fireCardPageHref("cash", person)}
          amount={money(cash, false)}
        />
        {avgMonthlyExpense != null ? (
          <DetailRow
            label={copy.reserveSpending}
            href={fireCardPageHref("budget", person)}
            note={copy.reserveValue(String(spendMonths))}
            amount={money(avgMonthlyExpense, false)}
          />
        ) : null}
      </dl>
      <AccountRows
        split={split}
        href={(accountId) => fireAccountLogbookHref(accountId, person)}
        copy={copy}
        money={money}
      />
    </FireCardDetails>
  );
}

/**
 * What the 12-month fee total is made of: by kind, then the largest
 * accounts, each opening the logbook.
 */
export function FireFeeDetails({
  breakdown,
  feesFrom,
  feesTo,
  copy,
  money,
}: {
  breakdown: FireFeeBreakdown;
  feesFrom: string;
  feesTo: string;
  copy: CardsCopy;
  money: Money;
}) {
  const person = usePersonParam();
  const years = fireFeeWindowYears(feesFrom, feesTo);
  const href = (filter: Parameters<typeof fireFeeLogbookHref>[0]) =>
    fireFeeLogbookHref(filter, years, person);
  const kinds = [
    {
      id: "trades",
      label: copy.feesOnTrades,
      amount: breakdown.trades,
      href: href({ kind: "trades" }),
    },
    {
      id: "bookings",
      label: copy.feesBookings,
      amount: breakdown.bookings,
      href: href({ kind: "bookings" }),
    },
  ].filter((kind) => kind.amount > 0);

  return (
    <FireCardDetails
      label={copy.details}
      cardLabel={copy.fees}
      testId="fire-fee-details"
    >
      <dl className="space-y-1.5">
        {kinds.map((kind) => (
          <DetailRow
            key={kind.id}
            label={kind.label}
            href={kind.href}
            amount={money(kind.amount, false)}
          />
        ))}
      </dl>
      <AccountRows
        split={breakdown}
        href={(accountId) => href({ kind: "account", accountId })}
        copy={copy}
        money={money}
      />
      {years.length > 0 ? (
        <p className="text-muted-foreground">
          {copy.feesLogNote([...years].reverse().join(", "))}
        </p>
      ) : null}
    </FireCardDetails>
  );
}
