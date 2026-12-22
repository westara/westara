"use client";

import Link from "next/link";

import { useFormatLocale } from "@/hooks/use-format-locale";
import type { SaasNextPayment } from "@/lib/billing/subscriptions-shared";
import { formatMoney } from "@/lib/captain/core/formatters";

/** Next card charge, with the §312k cancel link beside it. */
export function SaasBillingNextPaymentCard({
  payment,
  formatLine,
  methodLabel,
  formatDate,
  cancelLabel,
}: {
  payment: SaasNextPayment;
  formatLine: (input: {
    amount: string;
    date: string;
    method: string;
  }) => string;
  methodLabel: string;
  formatDate: (iso: string) => string;
  cancelLabel: string;
}) {
  const formatLocale = useFormatLocale();
  const line = formatLine({
    amount: formatMoney(
      payment.amountMinor / 100,
      payment.currency,
      true,
      formatLocale,
    ),
    date: formatDate(payment.periodEnd),
    method: methodLabel,
  });

  return (
    <div className="billing-panel flex flex-wrap items-center justify-between gap-x-4 gap-y-2 p-4">
      <p className="min-w-0 text-base text-foreground">{line}</p>
      <Link
        href="/kuendigen"
        className="captain-touch inline-flex min-h-11 shrink-0 items-center text-sm text-foreground underline-offset-4 hover:underline"
      >
        {cancelLabel}
      </Link>
    </div>
  );
}
