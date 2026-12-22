"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { useHouseholdBillingCopy } from "@/hooks/use-household-billing-copy";
import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

/**
 * Pending customer cancel (Stripe portal): the subscription ends on a date and
 * is never un-cancelled silently. Owners get an explicit Resume action, which
 * clears the cancel on Stripe; the webhook then syncs.
 */
export function SaasBillingCancelNotice({
  text,
  canResume,
  disabled,
  spinnerClass,
  onResumed,
  testId = "billing-cancel-pending",
}: {
  text: string;
  canResume: boolean;
  disabled?: boolean;
  spinnerClass: string;
  onResumed: () => Promise<void> | void;
  testId?: string;
}) {
  const billingCopy = useHouseholdBillingCopy();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function resume() {
    setError(null);
    await withBusy(setBusy, async () => {
      const result = await captainFetchResult<{ resumed?: boolean }>(
        "/api/billing/subscriptions/resume",
        { method: "POST" },
      );
      if (!result.ok) {
        setError(billingCopy.errors.resume);
        toast.error(billingCopy.errors.resume);
        return;
      }
      toast.success(billingCopy.resumeSuccess);
      await onResumed();
    });
  }

  return (
    <div
      role="status"
      data-testid={testId}
      className="w-full space-y-2 rounded-md border border-amber-500/35 bg-amber-500/10 px-3 py-2.5"
    >
      <p className="text-pretty text-base text-amber-950 md:text-sm dark:text-amber-100">
        {text}
      </p>
      {canResume ? (
        <Button
          type="button"
          variant="outline"
          className="captain-touch captain-button-outline h-11 min-h-11 md:h-10 md:min-h-10"
          disabled={busy || disabled}
          aria-busy={busy}
          onClick={() => void resume()}
        >
          {busy ? (
            <>
              <Loader2 className={cn(spinnerClass, "size-4")} aria-hidden />
              {billingCopy.resuming}
            </>
          ) : (
            billingCopy.resumeSubscription
          )}
        </Button>
      ) : (
        <p className="captain-type-meta text-pretty">
          {billingCopy.resumeOwnerOnly}
        </p>
      )}
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
