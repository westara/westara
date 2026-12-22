"use client";

import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useCallback, useId, useMemo, useRef, useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import type { QuoteTestState } from "@/components/captain/instrument/instrument-setup-ui-shared";
import { InstrumentSetupFields } from "@/components/captain/instrument-setup-fields";
import { Button } from "@/components/ui/button";
import { LiveBadge } from "@/components/ui/live-badge";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetTitle,
} from "@/components/ui/sheet";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  captainCoinTicker,
  isBtcSymbol,
} from "@/lib/captain/bridge/treasury-shared";
import {
  buildInstrumentPayload,
  hasInstrumentFeedChanged,
  normalizeInstrumentSetupValues,
  parseVerifiedInstrumentQuote,
  resolveInstrumentSetupInlineIssue,
  type SavedInstrumentMark,
  savedInstrumentMarkFromQuote,
  type UserInstrumentRow,
  userInstrumentToFeedSetupValues,
} from "@/lib/captain/pricing/instrument-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type SavedFeedHandler = (
  instrument: UserInstrumentRow,
  mark?: SavedInstrumentMark | null,
) => void;

type LogbookInstrumentFeedSheetProps = {
  open: boolean;
  instrument: UserInstrumentRow | null;
  onOpenChange: (open: boolean) => void;
  onSaved: SavedFeedHandler;
};

type FeedSheetBodyProps = {
  instrument: UserInstrumentRow;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: SavedFeedHandler;
};

function FeedSheetBody({
  instrument,
  open,
  onOpenChange,
  onSaved,
}: FeedSheetBodyProps) {
  const router = useRouter();
  const isMobile = useIsMobile();
  const fleetCopy = useFleetCopy();
  const setupCopy = useInstrumentSetupCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const formId = useId();
  const pendingNavHref = useRef<string | null>(null);
  const initialValues = useMemo(
    () =>
      normalizeInstrumentSetupValues(
        userInstrumentToFeedSetupValues(instrument),
        instrument.symbol,
      ),
    [instrument],
  );
  const [values, setValues] = useState(initialValues);
  const [quoteVerified, setQuoteVerified] = useState(false);
  const [verifiedQuote, setVerifiedQuote] = useState<QuoteTestState | null>(
    null,
  );
  const [saving, setSaving] = useState(false);
  const [discardDialogOpen, setDiscardDialogOpen] = useState(false);

  const liveBadge = useMemo(() => {
    switch (instrument.priceFeedStatus) {
      case "live":
        return { status: "live" as const, label: setupCopy.badgeLive };
      case "delayed":
        return { status: "pending" as const, label: setupCopy.badgeDelayed };
      case "stale":
        return { status: "pending" as const, label: setupCopy.badgeStale };
      case "unresolved":
        return { status: "offline" as const, label: setupCopy.badgeNoFeed };
      default:
        return { status: "offline" as const, label: setupCopy.badgeNa };
    }
  }, [instrument.priceFeedStatus, setupCopy]);
  const isBitcoinFeed = isBtcSymbol(instrument.symbol);

  const isDirty = useMemo(
    () => hasInstrumentFeedChanged(initialValues, values),
    [initialValues, values],
  );

  const completeDiscard = useCallback(() => {
    setDiscardDialogOpen(false);
    const href = pendingNavHref.current;
    pendingNavHref.current = null;
    if (href) {
      router.push(href);
      return;
    }
    onOpenChange(false);
  }, [onOpenChange, router]);

  const requestDiscard = useCallback(
    (href?: string) => {
      if (!isDirty) return true;
      pendingNavHref.current = href ?? null;
      setDiscardDialogOpen(true);
      return false;
    },
    [isDirty],
  );

  const requestClose = useCallback(() => {
    if (!isDirty) {
      onOpenChange(false);
      return;
    }
    pendingNavHref.current = null;
    setDiscardDialogOpen(true);
  }, [isDirty, onOpenChange]);

  const handleSheetOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        requestClose();
        return;
      }
      onOpenChange(true);
    },
    [onOpenChange, requestClose],
  );

  async function handleSave(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const setupIssue = resolveInstrumentSetupInlineIssue(
      values,
      instrument.symbol,
    );
    if (setupIssue) {
      toast.error(setupCopy.setupIssue(setupIssue));
      return;
    }
    if (!quoteVerified) {
      toast.error(fleetCopy.formSheet.feedSaveRequiresTestTitle);
      return;
    }

    await withBusy(setSaving, async () => {
      try {
        const data = await captainFetchJson<{ instrument?: UserInstrumentRow }>(
          "/api/instruments",
          {
            method: "POST",
            body: JSON.stringify({
              symbol: instrument.symbol,
              name: instrument.name,
              ...buildInstrumentPayload(values, true),
              verifiedQuote: parseVerifiedInstrumentQuote(verifiedQuote),
            }),
          },
        );
        if (!data.instrument) {
          toast.error(setupCopy.toastSaveFailedDefault);
          return;
        }
        const parsed = parseVerifiedInstrumentQuote(verifiedQuote);
        onSaved(
          data.instrument,
          parsed ? savedInstrumentMarkFromQuote(parsed) : null,
        );
        toast.success(setupCopy.toastSaved);
        onOpenChange(false);
        return;
      } catch (err) {
        toastCaptainError(setupCopy.toastSaveFailed, err, {
          fallbackMessage: "Unknown error",
        });
      }
    });
  }

  return (
    <>
      <Sheet
        open={open}
        disablePointerDismissal={discardDialogOpen}
        onOpenChange={handleSheetOpenChange}
      >
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          dismiss="drag"
          className="captain-sheet captain-trade-sheet captain-instrument-sheet flex w-full flex-col overflow-hidden border-l border-border/40 bg-card p-0"
        >
          <header className="sticky top-0 z-10 shrink-0 border-b border-border/30 bg-card/95 py-5 backdrop-blur-md md:py-6">
            <div className="captain-trade-chrome captain-trade-chrome--single">
              <div className="captain-trade-chrome-main">
                <div className="flex items-start justify-between gap-3 pr-11">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <SheetTitle className="font-[family-name:var(--font-captain-display)] text-xl text-balance">
                      {setupCopy.sheetTitle}
                    </SheetTitle>
                    <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-0.5">
                      <span
                        className="font-mono text-base font-medium text-foreground"
                        translate="no"
                      >
                        {captainCoinTicker(instrument.symbol)}
                      </span>
                      {instrument.name ? (
                        <span className="truncate text-sm text-muted-foreground">
                          {instrument.name}
                        </span>
                      ) : null}
                    </p>
                    {isBitcoinFeed ? (
                      <SheetDescription className="text-sm leading-relaxed text-muted-foreground">
                        {setupCopy.sheetDescriptionBtc}
                      </SheetDescription>
                    ) : (
                      // a11y: title + symbol already visible; avoid long how-to chrome
                      <SheetDescription className="sr-only">
                        {setupCopy.sheetTitle}
                      </SheetDescription>
                    )}
                  </div>
                  <LiveBadge
                    status={liveBadge.status}
                    label={liveBadge.label}
                    pulse={instrument.priceFeedStatus === "live"}
                    className="shrink-0"
                  />
                </div>
              </div>
            </div>
          </header>

          <div className="captain-trade-body">
            <div className="captain-trade-form-scroll overflow-y-auto overscroll-y-contain px-6 py-6 md:px-7 md:py-7">
              <form
                id={formId}
                className="captain-trade-form"
                onSubmit={(event) => void handleSave(event)}
              >
                <InstrumentSetupFields
                  formId={formId}
                  displaySymbol={instrument.symbol}
                  instrumentName={instrument.name}
                  values={values}
                  showIntro={false}
                  onNavigateAway={requestDiscard}
                  onChange={(next) => {
                    setValues(next);
                    setQuoteVerified(false);
                    setVerifiedQuote(null);
                  }}
                  onQuoteVerified={(ok, quote) => {
                    setQuoteVerified(ok);
                    setVerifiedQuote(ok && quote?.ok ? quote : null);
                  }}
                  disabled={saving}
                />
              </form>
            </div>
          </div>

          <footer className="shrink-0 border-t border-border/30 bg-card/95 pt-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] backdrop-blur-md md:py-5">
            <div className="captain-trade-chrome captain-trade-chrome--single">
              <div className="captain-trade-chrome-main">
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    className="captain-button captain-button-outline captain-focus-ring h-11 min-h-11 flex-1"
                    disabled={saving}
                    onClick={requestClose}
                  >
                    {setupCopy.cancel}
                  </Button>
                  <Button
                    variant="gold"
                    type="submit"
                    form={formId}
                    className={cn(
                      "captain-button captain-button-gold captain-focus-ring h-11 min-h-11 flex-1 captain-bg-gold captain-text-on-gold",
                    )}
                    disabled={saving || !quoteVerified}
                    aria-busy={saving}
                    title={
                      !quoteVerified && !isBitcoinFeed
                        ? fleetCopy.formSheet.feedSaveRequiresTestTitle
                        : undefined
                    }
                  >
                    {saving ? (
                      <>
                        <Loader2 className="size-4 animate-spin" aria-hidden />
                        {setupCopy.saving}
                      </>
                    ) : (
                      setupCopy.save
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </footer>
        </SheetContent>
      </Sheet>

      <CaptainConfirmDialog
        open={discardDialogOpen}
        onOpenChange={(open) => {
          setDiscardDialogOpen(open);
          if (!open) pendingNavHref.current = null;
        }}
        title={setupCopy.discardTitle}
        description={setupCopy.discardDescription}
        confirmLabel={setupCopy.discardConfirm}
        variant="destructive"
        onConfirm={completeDiscard}
      />
    </>
  );
}

export function LogbookInstrumentFeedSheet({
  open,
  instrument,
  onOpenChange,
  onSaved,
}: LogbookInstrumentFeedSheetProps) {
  if (!instrument) return null;

  return (
    <FeedSheetBody
      key={instrument.symbol}
      instrument={instrument}
      open={open}
      onOpenChange={onOpenChange}
      onSaved={onSaved}
    />
  );
}
