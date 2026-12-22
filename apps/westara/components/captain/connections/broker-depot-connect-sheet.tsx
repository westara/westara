"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { BrokerDepotTargetStep } from "@/components/captain/connections/broker-depot-target-step";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBrokerDepotTarget } from "@/hooks/use-broker-depot-target";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useConnectionsCopy } from "@/hooks/use-connections-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import type { BrokerDepotOccupiedKey } from "@/lib/captain/connections/broker-depot-target-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type BrokerDepotConnectSheetProps = {
  open: boolean;
  brokerName: string;
  brokerKeywords: readonly string[];
  occupiedKey: BrokerDepotOccupiedKey;
  defaultCurrency?: string;
  onOpenChange: (open: boolean) => void;
  onContinueWithDepot: (accountId: string) => Promise<void>;
};

/**
 * Lightweight Depot-target sheet for brokers that redirect externally
 * (e.g. WealthAPI) when opened from the global Connect Bank picker.
 */
export function BrokerDepotConnectSheet({
  open,
  brokerName,
  brokerKeywords,
  occupiedKey,
  defaultCurrency = "EUR",
  onOpenChange,
  onContinueWithDepot,
}: BrokerDepotConnectSheetProps) {
  const copy = useConnectionsCopy();
  const depotCopy = copy.depotStep;
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const { toastCaptainError } = useCaptainErrorToast();
  const formId = useId();
  const [busy, setBusy] = useState(false);

  const depotTarget = useBrokerDepotTarget({
    open,
    explicitAccountId: null,
    brokerName,
    brokerKeywords,
    occupiedKey,
    defaultCurrency,
  });

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!depotTarget.valid) {
      toast.error(depotCopy.invalidName);
      return;
    }
    await withBusy(setBusy, async () => {
      let accountId: string;
      try {
        accountId = await depotTarget.ensureDepotAccountId();
      } catch (err) {
        toastCaptainError(depotCopy.createFailed, err);
        return;
      }
      await onContinueWithDepot(accountId);
    });
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss="drag"
        className={cn(
          "captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
          sheetSide === "bottom"
            ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
            : "border-l sm:max-w-md",
        )}
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {brokerName}
          </p>
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {depotTarget.candidates.length > 0
              ? depotCopy.chooseTitle(brokerName)
              : depotCopy.createTitle(brokerName)}
          </SheetTitle>
          <SheetDescription className="captain-type-meta leading-relaxed text-muted-foreground">
            {depotCopy.brokerHint(brokerName)}
          </SheetDescription>
        </SheetHeader>

        <form
          id={formId}
          onSubmit={(event) => void onSubmit(event)}
          className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-7"
        >
          <BrokerDepotTargetStep
            brokerName={brokerName}
            candidates={depotTarget.candidates}
            loading={depotTarget.loading}
            loadFailed={depotTarget.loadFailed}
            selection={depotTarget.selection}
            onChange={depotTarget.setSelection}
            onSelectCreateMode={depotTarget.selectCreateMode}
            disabled={busy}
            deferredCreation={false}
          />
        </form>

        <SheetFooter className="shrink-0 gap-2 border-t border-border/30 px-6 py-4 md:px-7">
          <CaptainDecisionRow>
            <Button
              type="button"
              variant="outline"
              className={cn(
                LOGBOOK_FORM_BTN_OUTLINE,
                "captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10",
              )}
              disabled={busy}
              onClick={() => onOpenChange(false)}
            >
              {copy.closeLabel}
            </Button>
            <Button
              type="submit"
              form={formId}
              className={cn(
                LOGBOOK_FORM_BTN_GOLD,
                "captain-touch h-11 min-h-11 flex-1 sm:h-10 sm:min-h-10",
              )}
              disabled={busy || depotTarget.loading || !depotTarget.valid}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {depotTarget.willCreateNew
                ? depotCopy.createAndContinue
                : depotCopy.continueToBroker(brokerName)}
            </Button>
          </CaptainDecisionRow>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
