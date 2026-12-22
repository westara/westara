"use client";

import { Loader2 } from "lucide-react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function SaasBillingStatusCard({
  subscriptionStatus,
  statusLabel,
  statusPrefix,
  periodText,
  paymentRailLabel,
  paymentRailPrefix,
  showPortalButton,
  portalDisabled,
  portalBusy,
  manageBillingLabel,
  showCancel = true,
  cancelContractsLabel,
  stayNote,
  stayActionLabel,
  onStayAction,
  openingPortalLabel,
  portalNote,
  spinnerClass,
  onOpenPortal,
}: {
  subscriptionStatus: string | null;
  statusLabel: string | null;
  statusPrefix: string;
  periodText: string | null;
  paymentRailLabel: string | null;
  paymentRailPrefix: string;
  showPortalButton: boolean;
  portalDisabled: boolean;
  portalBusy: boolean;
  manageBillingLabel: string;
  /** False when the next-payment row already shows the cancel link. */
  showCancel?: boolean;
  cancelContractsLabel: string;
  /** What Free still includes. Omitted on the Free tarif. */
  stayNote: string | null;
  /** Owner of Family: open the Solo card. */
  stayActionLabel: string | null;
  onStayAction: (() => void) | null;
  openingPortalLabel: string;
  portalNote: string | null;
  spinnerClass: string;
  onOpenPortal: () => void;
}) {
  const showStatus = Boolean(subscriptionStatus || paymentRailLabel);
  const showStayAction = Boolean(stayActionLabel && onStayAction);
  const cancelLink = showCancel ? (
    <Link
      href="/kuendigen"
      className="captain-touch inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
    >
      {cancelContractsLabel}
    </Link>
  ) : null;
  const hasActions = Boolean(
    showPortalButton || portalNote || showStayAction || stayNote || cancelLink,
  );
  if (!showStatus && !hasActions) return null;

  const outlineButtonClass =
    "captain-touch captain-button-outline h-11 w-full sm:h-10 sm:w-auto";

  return (
    <div className="billing-panel p-4">
      {showStatus ? (
        <div className="space-y-1.5">
          {subscriptionStatus && statusLabel ? (
            <p className="text-sm text-muted-foreground">
              {statusPrefix}{" "}
              <span
                className={cn(
                  "font-medium capitalize text-foreground",
                  subscriptionStatus === "trialing" &&
                    "text-amber-700 dark:text-amber-400",
                )}
              >
                {statusLabel}
              </span>
              {periodText ? <> · {periodText}</> : null}
            </p>
          ) : null}
          {paymentRailLabel ? (
            <p className="text-sm text-muted-foreground">
              {paymentRailPrefix}{" "}
              <span className="font-medium text-foreground">
                {paymentRailLabel}
              </span>
            </p>
          ) : null}
        </div>
      ) : null}

      {hasActions ? (
        <div
          className={cn(
            "space-y-3",
            showStatus && "border-t border-border/50 pt-4",
          )}
        >
          {showPortalButton || showStayAction ? (
            <div className="flex flex-col gap-2 sm:flex-row">
              {showPortalButton ? (
                <Button
                  type="button"
                  variant="outline"
                  className={outlineButtonClass}
                  disabled={portalDisabled}
                  aria-busy={portalBusy}
                  onClick={onOpenPortal}
                >
                  {portalBusy ? (
                    <>
                      <Loader2
                        className={cn(spinnerClass, "size-4")}
                        aria-hidden
                      />
                      {openingPortalLabel}
                    </>
                  ) : (
                    manageBillingLabel
                  )}
                </Button>
              ) : null}
              {showStayAction && stayActionLabel && onStayAction ? (
                <Button
                  type="button"
                  variant="outline"
                  className={outlineButtonClass}
                  onClick={onStayAction}
                >
                  {stayActionLabel}
                </Button>
              ) : null}
            </div>
          ) : null}
          {portalNote ? (
            <p className="min-w-0 captain-type-meta text-pretty text-muted-foreground">
              {portalNote}
            </p>
          ) : null}
          {stayNote ? (
            <p className="max-w-prose text-sm leading-relaxed text-pretty text-muted-foreground">
              {stayNote}
            </p>
          ) : null}
          {cancelLink}
        </div>
      ) : null}
    </div>
  );
}
