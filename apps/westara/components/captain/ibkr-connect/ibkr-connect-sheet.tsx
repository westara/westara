"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useLocale } from "next-intl";
import { useId, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import {
  BrokerDepotSummaryBar,
  BrokerDepotTargetStep,
} from "@/components/captain/connections/broker-depot-target-step";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import { useIbkrConnectCopy } from "@/hooks/use-ibkr-connect-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import {
  ibkrConnectSyncToast,
  mapIbkrConnectClientError,
} from "@/lib/captain/ibkr-connect/ibkr-connect-copy-shared";
import {
  IBKR_CONNECT_HELP_HREF,
  IBKR_FLEX_EXTERNAL_HREF,
  type IbkrConnectPreview,
} from "@/lib/captain/ibkr-connect/ibkr-connect-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const IBKR_BROKER_NAME = "Interactive Brokers";
const IBKR_BROKER_KEYWORDS = ["ibkr", "interactive brokers"] as const;

type IbkrConnectSheetProps = {
  open: boolean;
  accountId?: string | null;
  onOpenChange: (open: boolean) => void;
  onConnected: () => void;
};

export function IbkrConnectSheet({
  open,
  accountId = null,
  onOpenChange,
  onConnected,
}: IbkrConnectSheetProps) {
  const copy = useIbkrConnectCopy();
  const connectionsCopy = useConnectionsCopy();
  const depotCopy = connectionsCopy.depotStep;
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const depotFormId = useId();
  const [step, setStep] = useState<"depot" | "keys">("depot");
  const [token, setToken] = useState("");
  const [queryId, setQueryId] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<IbkrConnectPreview | null>(null);
  const rawLocale = useLocale();
  const locale = rawLocale.startsWith("de") ? "de" : "en";

  const depotTarget = useBrokerDepotTarget({
    open,
    explicitAccountId: accountId,
    brokerName: IBKR_BROKER_NAME,
    brokerKeywords: IBKR_BROKER_KEYWORDS,
    occupiedKey: "hasIbkrConnect",
    defaultCurrency: "EUR",
  });

  function resetKeys() {
    setToken("");
    setQueryId("");
    setPreview(null);
  }

  function handleOpenChange(next: boolean) {
    if (!next) {
      resetKeys();
      setStep("depot");
      depotTarget.resetCreated();
    }
    onOpenChange(next);
  }

  function toastMapped(err: unknown, fallback: string) {
    if (err instanceof CaptainFetchError) {
      toast.error(
        localizeError(
          mapIbkrConnectClientError(err.message, err.status, copy, err.code),
        ),
      );
      return;
    }
    toastCaptainError(fallback, err);
  }

  function onContinueFromDepot(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!depotTarget.valid) {
      toast.error(depotCopy.invalidName);
      return;
    }
    setStep("keys");
  }

  async function onTest() {
    if (token.trim().length < 8 || !queryId.trim()) return;
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ preview?: IbkrConnectPreview }>(
          withHouseholdPersonQuery("/api/ibkr-connect/connect"),
          {
            method: "POST",
            body: JSON.stringify({
              ...(depotTarget.resolvedAccountId
                ? { accountId: depotTarget.resolvedAccountId }
                : {}),
              token: token.trim(),
              queryId: queryId.trim(),
              previewOnly: true,
            }),
          },
        );
        if (!data.preview) {
          setPreview(null);
          toast.error(copy.errorTokenInvalid);
          return;
        }
        setPreview(data.preview);
        toast.success(copy.toastTestOk);
      } catch (err) {
        setPreview(null);
        toastMapped(err, copy.toastConnectFailed);
      }
    });
  }

  async function onConfirm() {
    if (!preview) return;
    await withBusy(setBusy, async () => {
      let targetAccountId: string;
      try {
        targetAccountId = await depotTarget.ensureDepotAccountId();
      } catch (err) {
        toastCaptainError(depotCopy.createFailed, err);
        return;
      }

      try {
        const data = await captainFetchJson<{
          connection?: unknown;
          sync?: {
            imported?: number;
            partial?: boolean;
          } | null;
        }>(withHouseholdPersonQuery("/api/ibkr-connect/connect"), {
          method: "POST",
          body: JSON.stringify({
            accountId: targetAccountId,
            token: token.trim(),
            queryId: queryId.trim(),
          }),
        });
        if (!data.connection) {
          toast.error(copy.toastConnectFailed);
          return;
        }
        dispatchAccountsRowsRefresh();
        toast.success(copy.toastConnected);
        if (data.sync) {
          toast.message(
            ibkrConnectSyncToast(
              locale,
              data.sync.imported ?? 0,
              Boolean(data.sync.partial),
            ),
          );
        }
        resetKeys();
        setStep("depot");
        onConnected();
        onOpenChange(false);
      } catch (err) {
        toastMapped(err, copy.toastConnectFailed);
      }
    });
  }

  const showingDepotStep = depotTarget.needsSelection && step === "depot";
  const headerEyebrow = depotTarget.needsSelection
    ? `${IBKR_BROKER_NAME} · ${connectionsCopy.stepLabel(showingDepotStep ? 1 : 2, 2)}`
    : IBKR_BROKER_NAME;
  const headerTitle = showingDepotStep
    ? depotTarget.candidates.length > 0
      ? depotCopy.chooseTitle(IBKR_BROKER_NAME)
      : depotCopy.createTitle(IBKR_BROKER_NAME)
    : copy.title;
  const headerDescription = showingDepotStep
    ? depotCopy.brokerHint(IBKR_BROKER_NAME)
    : copy.steps;

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss="drag"
        data-testid="ibkr-connect-sheet"
        className={cn(
          "captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
          sheetSide === "bottom"
            ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
            : "border-l sm:max-w-md",
        )}
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-12 text-left md:px-7">
          <p className="captain-type-label text-[var(--captain-gold-dim)]">
            {headerEyebrow}
          </p>
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {headerTitle}
          </SheetTitle>
          <SheetDescription className="captain-type-meta leading-relaxed text-muted-foreground">
            {headerDescription}
          </SheetDescription>
        </SheetHeader>

        {showingDepotStep ? (
          <form
            id={depotFormId}
            onSubmit={onContinueFromDepot}
            className="min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-7"
          >
            <BrokerDepotTargetStep
              brokerName={IBKR_BROKER_NAME}
              candidates={depotTarget.candidates}
              loading={depotTarget.loading}
              loadFailed={depotTarget.loadFailed}
              selection={depotTarget.selection}
              onChange={depotTarget.setSelection}
              onSelectCreateMode={depotTarget.selectCreateMode}
              disabled={busy}
              deferredCreation
            />
          </form>
        ) : (
          <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6 md:px-7">
            {depotTarget.needsSelection ? (
              <BrokerDepotSummaryBar
                selection={depotTarget.selection}
                willCreateNew={depotTarget.willCreateNew}
                disabled={busy}
                onChangeDepot={() => setStep("depot")}
              />
            ) : null}
            <div className="space-y-2">
              <Label htmlFor="ibkr-flex-token">{copy.tokenLabel}</Label>
              <Input
                id="ibkr-flex-token"
                type="password"
                autoComplete="off"
                value={token}
                onChange={(e) => {
                  setToken(e.target.value);
                  setPreview(null);
                }}
                className="captain-input h-10 font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="ibkr-query-id">{copy.queryLabel}</Label>
              <Input
                id="ibkr-query-id"
                autoComplete="off"
                value={queryId}
                onChange={(e) => {
                  setQueryId(e.target.value);
                  setPreview(null);
                }}
                className="captain-input h-10 font-mono text-sm"
              />
            </div>
            {preview ? (
              <p className="captain-type-meta text-muted-foreground">
                {preview.ibkrAccountIdMasked}
              </p>
            ) : null}
            <p className="captain-type-meta flex flex-wrap items-center gap-x-2 gap-y-1">
              <CaptainHelpTopicLink
                href={IBKR_CONNECT_HELP_HREF}
                label={copy.help}
                ariaLabel={copy.help}
              />
              <span aria-hidden>·</span>
              <a
                href={IBKR_FLEX_EXTERNAL_HREF}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 underline-offset-2 hover:underline"
              >
                IBKR
                <ExternalLink className="size-3" />
              </a>
            </p>
          </div>
        )}

        <SheetFooter className="shrink-0 gap-2 border-t border-border/30 px-6 py-4 md:px-7">
          {showingDepotStep ? (
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  LOGBOOK_FORM_BTN_OUTLINE,
                  "captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10",
                )}
                disabled={busy}
                onClick={() => handleOpenChange(false)}
              >
                {copy.cancel}
              </Button>
              <Button
                type="submit"
                form={depotFormId}
                className={cn(
                  LOGBOOK_FORM_BTN_GOLD,
                  "captain-touch h-11 min-h-11 flex-1 sm:h-10 sm:min-h-10",
                )}
                disabled={busy || depotTarget.loading || !depotTarget.valid}
              >
                {depotCopy.continueToKeys}
              </Button>
            </CaptainDecisionRow>
          ) : (
            <CaptainDecisionRow>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  LOGBOOK_FORM_BTN_OUTLINE,
                  "captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10",
                )}
                disabled={busy || token.trim().length < 8 || !queryId.trim()}
                onClick={() => void onTest()}
              >
                {busy ? <Loader2 className="size-4 animate-spin" /> : null}
                {copy.test}
              </Button>
              <Button
                type="button"
                className={cn(
                  LOGBOOK_FORM_BTN_GOLD,
                  "captain-touch h-11 min-h-11 flex-1 sm:h-10 sm:min-h-10",
                )}
                disabled={busy || !preview}
                onClick={() => void onConfirm()}
              >
                {depotTarget.willCreateNew
                  ? depotCopy.createAndConnect
                  : copy.connect}
              </Button>
            </CaptainDecisionRow>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
