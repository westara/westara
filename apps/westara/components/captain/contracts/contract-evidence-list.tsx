"use client";

import Link from "next/link";

import { AmountDisplay } from "@/components/ui/amount-display";
import { FormattedDate } from "@/components/ui/formatted-amount";
import { budgetSpendBookingHref } from "@/lib/captain/budget/budget-period-shared";
import type { ContractBookingAmountGroup } from "@/lib/captain/contracts/contracts-evidence-shared";
import {
  type ContractEvidenceBooking,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import { formatDate } from "@/lib/captain/core/formatters";

const EVIDENCE_LIST_CAP = 12;

function ContractEvidenceLinks({
  bookings,
  currency,
  formatLocale,
  person,
  untitled,
  openLabel,
}: {
  bookings: readonly ContractEvidenceBooking[];
  currency: string;
  formatLocale: string;
  person: string | null;
  untitled: string;
  openLabel: (payee: string) => string;
}) {
  return (
    <ul className="divide-y divide-border/40">
      {bookings.slice(0, EVIDENCE_LIST_CAP).map((booking) => {
        const payee = visibleContractName(booking.payee, untitled);
        return (
          <li key={booking.id}>
            <Link
              href={budgetSpendBookingHref(booking.date, {
                tx: booking.id,
                person,
              })}
              className="captain-touch captain-focus-ring flex items-start justify-between gap-3 rounded-sm py-2 text-left no-underline"
              aria-label={openLabel(payee)}
            >
              <p className="captain-type-meta min-w-0 text-pretty text-muted-foreground">
                <FormattedDate text={formatDate(booking.date, formatLocale)} />
                {" · "}
                {payee}
              </p>
              <AmountDisplay
                value={booking.amount}
                currency={currency}
                size="md"
                signed={false}
                className="shrink-0 text-foreground"
              />
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

export function ContractEvidenceList({
  bookings,
  outsideGroups,
  currency,
  formatLocale,
  person,
  formId,
  emptyLabel,
  untitled,
  countLabel,
  actionLabel,
  openLabel,
  busy,
  onSplit,
}: {
  bookings: readonly ContractEvidenceBooking[];
  outsideGroups: readonly ContractBookingAmountGroup[];
  currency: string;
  formatLocale: string;
  person: string | null;
  formId: string;
  emptyLabel: string;
  untitled: string;
  countLabel: (count: number) => string;
  actionLabel: string;
  openLabel: (payee: string) => string;
  busy: boolean;
  onSplit?: (amount: number) => void;
}) {
  if (bookings.length === 0) {
    return <p className="budget-form-field__meta">{emptyLabel}</p>;
  }
  const linkProps = {
    currency,
    formatLocale,
    person,
    untitled,
    openLabel,
  };
  if (!onSplit || outsideGroups.length === 0) {
    return <ContractEvidenceLinks bookings={bookings} {...linkProps} />;
  }
  const outsideIds = new Set(
    outsideGroups.flatMap((group) => group.bookingIds),
  );
  const staying = bookings.filter((booking) => !outsideIds.has(booking.id));
  return (
    <div className="grid gap-3">
      {outsideGroups.map((group) => {
        const amountId = `${formId}-split-${Math.round(group.amount * 100)}`;
        const ids = new Set(group.bookingIds);
        const grouped = bookings.filter((booking) => ids.has(booking.id));
        return (
          <div key={group.amount} className="grid gap-1">
            <div className="flex items-center justify-between gap-3">
              <p
                id={amountId}
                className="captain-type-meta flex min-w-0 flex-wrap items-baseline gap-x-1.5 text-muted-foreground"
              >
                <AmountDisplay
                  value={group.amount}
                  currency={currency}
                  size="md"
                  signed={false}
                  className="text-foreground"
                />
                <span>{countLabel(group.bookingIds.length)}</span>
              </p>
              <button
                type="button"
                className="captain-type-meta captain-focus-ring captain-touch inline-flex min-h-11 shrink-0 items-center rounded-sm text-foreground underline-offset-2 hover:underline disabled:opacity-50"
                disabled={busy}
                aria-describedby={amountId}
                onClick={() => onSplit(group.amount)}
              >
                {actionLabel}
              </button>
            </div>
            <ContractEvidenceLinks bookings={grouped} {...linkProps} />
          </div>
        );
      })}
      {staying.length > 0 ? (
        <div className="border-t border-border/40 pt-2">
          <ContractEvidenceLinks bookings={staying} {...linkProps} />
        </div>
      ) : null}
    </div>
  );
}
