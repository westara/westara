"use client";

import { buildSettingsBillingBitcoinHref } from "@captain/billing-shared";
import { Loader2 } from "lucide-react";
import Link from "next/link";

import { AUTH_TEXT_LINK_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { cn } from "@/lib/utils";

export function SaasBillingBitcoinResume({
  waiting,
  invoiceId,
  spinnerClass,
  waitingTitle,
  waitingBody,
  resumeLabel,
}: {
  waiting: boolean;
  invoiceId: string | null;
  spinnerClass: string;
  waitingTitle: string;
  waitingBody: string;
  resumeLabel: string;
}) {
  if (waiting) {
    return (
      <div
        role="status"
        className="flex items-start gap-3 border-b border-border/50 pb-6"
      >
        <Loader2
          className={cn(
            spinnerClass,
            "mt-0.5 size-4 shrink-0 text-[var(--captain-gold)]",
          )}
          aria-hidden
        />
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-foreground">{waitingTitle}</p>
          <p className="captain-type-meta text-muted-foreground">
            {waitingBody}
          </p>
          {invoiceId ? (
            <Link
              href={buildSettingsBillingBitcoinHref(invoiceId)}
              className={cn(
                AUTH_TEXT_LINK_MUTED_CLASS,
                "inline-flex h-11 items-center",
              )}
              data-testid="btcpay-checkout-resume"
            >
              {resumeLabel}
            </Link>
          ) : null}
        </div>
      </div>
    );
  }

  if (!invoiceId) return null;

  return (
    <p className="border-b border-border/50 pb-6">
      <Link
        href={buildSettingsBillingBitcoinHref(invoiceId)}
        className={cn(
          AUTH_TEXT_LINK_MUTED_CLASS,
          "inline-flex h-11 items-center",
        )}
        data-testid="btcpay-checkout-resume"
      >
        {resumeLabel}
      </Link>
    </p>
  );
}
