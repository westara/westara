"use client";

import { ExternalLink, Loader2 } from "lucide-react";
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
import { useEtoroConnectCopy } from "@/hooks/use-etoro-connect-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import {
  etoroConnectCashSkipToast,
  etoroConnectSyncToastInput,
  mapEtoroConnectClientError,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";
import {
  ETORO_CONNECT_HELP_HREF,
  ETORO_KEYS_EXTERNAL_HREF,
  type EtoroConnectPreview,
} from "@/lib/captain/etoro-connect/etoro-connect-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const ETORO_BROKER_NAME = "eToro";
const ETORO_BROKER_KEYWORDS = ["etoro"] as const;

type EtoroConnectSheetProps = {
  open: boolean;
  accountId?: string | null;
  onOpenChange: (open: boolean) => void;
  onConnected: () => void;
};

export function EtoroConnectSheet({
  open,
  accountId = null,
  onOpenChange,
  onConnected,
}: EtoroConnectSheetProps) {
  const copy = useEtoroConnectCopy();
  const connectionsCopy = useConnectionsCopy();
  const depotCopy = connectionsCopy.depotStep;
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const depotFormId = useId();
  const [step, setStep] = useState<"depot" | "keys">("depot");
  const [apiKey, setApiKey] = useState("");
  const [userKey, setUserKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<EtoroConnectPreview | null>(null);

  const depotTarget = useBrokerDepotTarget({
    open,
    explicitAccountId: accountId,
    brokerName: ETORO_BROKER_NAME,
    brokerKeywords: ETORO_BROKER_KEYWORDS,
    occupiedKey: "hasEtoroConnect",
    defaultCurrency: "USD",
  });

  function resetKeys() {
    setApiKey("");
    setUserKey("");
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
          mapEtoroConnectClientError(err.message, err.status, copy, err.code),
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
    if (apiKey.trim().length < 8 || userKey.trim().length < 8) return;
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ preview?: EtoroConnectPreview }>(
          withHouseholdPersonQuery("/api/etoro-connect/connect"),
          {
            method: "POST",
            body: JSON.stringify({
              ...(depotTarget.resolvedAccountId
                ? { accountId: depotTarget.resolvedAccountId }
                : {}),
              apiKey: apiKey.trim(),
              userKey: userKey.trim(),
              previewOnly: true,
            }),
          },
        );
        if (!data.preview) {
          setPreview(null);
          toast.error(copy.errorInvalidKey);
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
            cashAccounts?: number;
            importedSample?: { symbol: string; type: string } | null;
            cashSkipReason?: "scope" | "empty" | "error" | "unsupported" | null;
          } | null;
        }>(withHouseholdPersonQuery("/api/etoro-connect/connect"), {
          method: "POST",
          body: JSON.stringify({
            accountId: targetAccountId,
            apiKey: apiKey.trim(),
            userKey: userKey.trim(),
          }),
        });
        if (!data.connection) {
          toast.error(copy.toastConnectFailed);
          return;
        }
        dispatchAccountsRowsRefresh();
        toast.success(copy.toastConnected);
        if (data.sync) {
          showCaptainResultToast(
            copy.syncedModel(
              etoroConnectSyncToastInput({
                imported: data.sync.imported ?? 0,
                cashAccounts: data.sync.cashAccounts,
                importedSample: data.sync.importedSample,
              }),
              Boolean(data.sync.partial),
            ),
          );
        } else {
          toast.error(copy.toastSyncFailed);
        }
        const cashSkip = etoroConnectCashSkipToast(
          data.sync?.cashSkipReason,
          copy,
        );
        if (cashSkip) toast.message(cashSkip);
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
    ? `${ETORO_BROKER_NAME} · ${connectionsCopy.stepLabel(showingDepotStep ? 1 : 2, 2)}`
    : ETORO_BROKER_NAME;
  const headerTitle = showingDepotStep
    ? depotTarget.candidates.length > 0
      ? depotCopy.chooseTitle(ETORO_BROKER_NAME)
      : depotCopy.createTitle(ETORO_BROKER_NAME)
    : copy.connectCta;
  const headerDescription = showingDepotStep
    ? depotCopy.etoroHint
    : copy.neverWrite;

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss="drag"
        data-testid="etoro-connect-sheet"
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
              brokerName={ETORO_BROKER_NAME}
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
            <div className="space-y-3">
              <p className="text-sm font-medium text-foreground">
                {copy.stepsTitle}
              </p>
              <ol className="space-y-2 captain-type-meta text-muted-foreground">
                {copy.guideSteps.map((guideStep, index) => (
                  <li key={guideStep} className="flex gap-2">
                    <span className="font-mono tabular-nums text-muted-foreground">
                      {index + 1}.
                    </span>
                    <span className="text-pretty">{guideStep}</span>
                  </li>
                ))}
              </ol>
              <p className="captain-type-meta leading-relaxed text-muted-foreground">
                {copy.ipNotNeeded}
              </p>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                <CaptainHelpTopicLink
                  href={ETORO_CONNECT_HELP_HREF}
                  label={copy.helpLink}
                  ariaLabel={copy.helpLink}
                />
                <a
                  href={ETORO_KEYS_EXTERNAL_HREF}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 captain-type-meta font-medium text-[var(--captain-gold-dim)] hover:text-[var(--captain-gold)] hover:underline"
                >
                  <ExternalLink className="size-3.5" aria-hidden />
                  {copy.keysExternal}
                </a>
              </div>
            </div>
            <p className="captain-type-meta text-muted-foreground">
              {copy.stepKeys}
            </p>
            <div className="space-y-2">
              <Label htmlFor="etoro-public-key">{copy.publicKey}</Label>
              <Input
                id="etoro-public-key"
                value={apiKey}
                onChange={(e) => {
                  setApiKey(e.target.value);
                  setPreview(null);
                }}
                type="password"
                autoComplete="off"
                spellCheck={false}
                className="captain-input h-10 font-mono text-sm"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="etoro-private-key">{copy.privateKey}</Label>
              <Input
                id="etoro-private-key"
                value={userKey}
                onChange={(e) => {
                  setUserKey(e.target.value);
                  setPreview(null);
                }}
                type="password"
                autoComplete="off"
                spellCheck={false}
                aria-describedby="etoro-private-key-hint"
                className="captain-input h-10 font-mono text-sm"
              />
              <p
                id="etoro-private-key-hint"
                className="captain-type-meta text-muted-foreground"
              >
                {copy.privateKeyHint}
              </p>
            </div>
            {preview ? (
              <p className="captain-type-meta text-muted-foreground">
                {preview.username ?? preview.realCidMasked} · {preview.cidLast4}
              </p>
            ) : (
              <p className="captain-type-meta text-muted-foreground">
                {copy.testFirst}
              </p>
            )}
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
                disabled={
                  busy || apiKey.trim().length < 8 || userKey.trim().length < 8
                }
                onClick={() => void onTest()}
              >
                {busy ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : null}
                {copy.testConnection}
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
                  : copy.connectAndSync}
              </Button>
            </CaptainDecisionRow>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
