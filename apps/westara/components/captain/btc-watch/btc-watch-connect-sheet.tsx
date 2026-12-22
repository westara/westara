"use client";

/**
 * Watch-only connect sheet — Logbook-calm: one field, one gold CTA, advanced tucked away.
 */

import { ChevronDown, Loader2 } from "lucide-react";
import { useMemo, useState } from "react";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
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
import { Textarea } from "@/components/ui/textarea";
import { useBtcWatchCopy } from "@/hooks/use-btc-watch-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { BtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import {
  btcWatchConnectVoice,
  btcWatchIndexerCaption,
  mapBtcWatchClientError,
} from "@/lib/captain/btc-watch/btc-watch-copy-shared";
import type { BtcWatchScriptType } from "@/lib/captain/btc-watch/btc-watch-shared";
import {
  parseBtcExtendedPublicKey,
  resolveBtcWatchScriptType,
} from "@/lib/captain/btc-watch/btc-watch-slip132-shared";
import {
  LOGBOOK_FORM_BTN_GOLD,
  LOGBOOK_FORM_BTN_OUTLINE,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type BtcWatchConnectSheetProps = {
  open: boolean;
  accountId: string;
  /** The account already chose the chain. This sheet does not ask again. */
  chain?: BtcWalletChain;
  onOpenChange: (open: boolean) => void;
  onConnected: () => void;
};

export function BtcWatchConnectSheet({
  open,
  accountId,
  chain = "bitcoin",
  onOpenChange,
  onConnected,
}: BtcWatchConnectSheetProps) {
  const copy = useBtcWatchCopy();
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const [key, setKey] = useState("");
  const [scriptType, setScriptType] = useState<BtcWatchScriptType>("p2wpkh");
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [useCustomIndexer, setUseCustomIndexer] = useState(false);
  const [customUrl, setCustomUrl] = useState("");
  const [busy, setBusy] = useState(false);
  const [previewAddrs, setPreviewAddrs] = useState<string[]>([]);
  const [detectedPrefix, setDetectedPrefix] = useState<string | null>(null);
  const [replaceLedger, setReplaceLedger] = useState(false);

  const voice = btcWatchConnectVoice(copy, chain);
  const indexerCaption = btcWatchIndexerCaption(
    copy,
    chain,
    useCustomIndexer ? customUrl : null,
  );

  const needsScriptSelect = useMemo(
    () =>
      detectedPrefix === "xpub" ||
      (showAdvanced && key.trim().toLowerCase().startsWith("xpub")),
    [detectedPrefix, showAdvanced, key],
  );

  function clientValidateKey(): { scriptType?: BtcWatchScriptType } | null {
    const parsed = parseBtcExtendedPublicKey(key);
    if (!parsed.ok) {
      toast.error(localizeError(parsed.message));
      return null;
    }
    const script = resolveBtcWatchScriptType(
      parsed,
      needsScriptSelect || parsed.prefix === "xpub" ? scriptType : null,
    );
    if (!script.ok) {
      toast.error(localizeError(script.message));
      setShowAdvanced(true);
      return null;
    }
    setDetectedPrefix(parsed.prefix);
    return { scriptType: script.scriptType };
  }

  function buildBody(previewOnly: boolean, script?: BtcWatchScriptType) {
    return {
      accountId,
      extendedPublicKey: key.trim(),
      scriptType: script,
      customEsploraUrl: useCustomIndexer ? customUrl.trim() || null : null,
      previewOnly: previewOnly || undefined,
      replaceBtcLedger: previewOnly ? undefined : replaceLedger || undefined,
    };
  }

  async function runPreview() {
    const validated = clientValidateKey();
    if (!validated) return;
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{
          preview?: {
            prefix: string;
            scriptType: BtcWatchScriptType;
            receiveAddresses: string[];
          };
        }>("/api/btc-watch/connect", {
          method: "POST",
          body: JSON.stringify(buildBody(true, validated.scriptType)),
        });
        setDetectedPrefix(data.preview?.prefix ?? null);
        if (data.preview?.scriptType) setScriptType(data.preview.scriptType);
        setPreviewAddrs(data.preview?.receiveAddresses ?? []);
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          toast.error(
            localizeError(
              mapBtcWatchClientError(err.message, err.status, copy, chain),
            ),
          );
        } else {
          toastCaptainError(copy.toastConnectFailed, err);
        }
        setPreviewAddrs([]);
      }
    });
  }

  async function onConfirm() {
    const validated = clientValidateKey();
    if (!validated) return;
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{
          connection?: unknown;
          sync?: { partial?: boolean; imported?: number } | null;
        }>("/api/btc-watch/connect", {
          method: "POST",
          body: JSON.stringify(buildBody(false, validated.scriptType)),
        });
        if (!data.connection) {
          toast.error(copy.toastConnectFailed);
          return;
        }
        toast.success(copy.toastConnected);
        if (data.sync == null && chain === "xbt") {
          toast.message(copy.connectedScanFailedXbt);
        } else if (data.sync?.partial) {
          toast.message(copy.toastSyncedPartial(data.sync.imported ?? 0));
        }
        setKey("");
        setPreviewAddrs([]);
        setReplaceLedger(false);
        setShowAdvanced(false);
        onConnected();
        onOpenChange(false);
      } catch (err) {
        if (err instanceof CaptainFetchError) {
          toast.error(
            localizeError(
              mapBtcWatchClientError(err.message, err.status, copy, chain),
            ),
          );
        } else {
          toastCaptainError(copy.toastConnectFailed, err);
        }
      }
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
            {voice.eyebrow}
          </p>
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {copy.connectCta}
          </SheetTitle>
          <SheetDescription className="captain-type-meta leading-relaxed text-muted-foreground">
            {copy.neverSeed}
          </SheetDescription>
          <p className="captain-type-meta text-muted-foreground">
            {copy.indexerLabel} · {indexerCaption}
          </p>
        </SheetHeader>

        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6 md:px-7">
          {/* Primary field only */}
          <div className="space-y-2">
            <Label htmlFor="btc-watch-zpub">{copy.pasteZpub}</Label>
            <Textarea
              id="btc-watch-zpub"
              value={key}
              onChange={(e) => {
                setKey(e.target.value);
                setDetectedPrefix(null);
                setPreviewAddrs([]);
              }}
              placeholder="zpub…"
              rows={3}
              spellCheck={false}
              autoComplete="off"
              autoCorrect="off"
              autoCapitalize="off"
              className="captain-input min-h-[5rem] resize-none font-mono text-sm leading-relaxed"
            />
            <div className="flex items-start justify-between gap-3">
              <p className="min-w-0 flex-1 captain-type-meta text-muted-foreground">
                {voice.helper}
              </p>
              <button
                type="button"
                className="captain-touch captain-focus-ring inline-flex min-h-11 shrink-0 items-center rounded-sm captain-type-meta text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
                disabled={busy || !key.trim()}
                onClick={() => void runPreview()}
              >
                {copy.preview}
              </button>
            </div>
          </div>

          {/* Receive addresses — directly under zpub, quiet mono */}
          {previewAddrs.length > 0 ? (
            <div className="space-y-1.5 rounded-lg border border-border/40 bg-muted/15 px-3 py-2.5">
              <p className="captain-type-label text-muted-foreground">
                {copy.previewAddresses}
              </p>
              <ul className="space-y-1 font-mono text-sm tabular-nums leading-relaxed text-foreground/90">
                {previewAddrs.map((a) => (
                  <li key={a} className="truncate" title={a}>
                    {a}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {/* Advanced — collapsed by default */}
          <div className="border-t border-border/40 pt-4">
            <button
              type="button"
              className="captain-touch captain-focus-ring flex min-h-11 w-full items-center justify-between gap-2 rounded-sm py-1.5 text-left captain-type-meta text-muted-foreground hover:text-foreground"
              onClick={() => setShowAdvanced((v) => !v)}
              aria-expanded={showAdvanced}
            >
              <span>{copy.advancedToggle}</span>
              <ChevronDown
                className={cn(
                  "size-3.5 shrink-0 transition-transform duration-[var(--duration-captain-whisper,180ms)]",
                  showAdvanced && "rotate-180",
                )}
                aria-hidden
              />
            </button>

            {showAdvanced ? (
              <div className="mt-4 space-y-4">
                {needsScriptSelect ? (
                  <div className="space-y-2">
                    <Label htmlFor="btc-watch-script">
                      {copy.scriptTypeLabel}
                    </Label>
                    <select
                      id="btc-watch-script"
                      value={scriptType}
                      onChange={(e) =>
                        setScriptType(e.target.value as BtcWatchScriptType)
                      }
                      className="budget-form-select captain-touch captain-focus-ring h-11 w-full text-base sm:h-10 sm:text-sm"
                    >
                      <option value="p2wpkh">{copy.scriptNative}</option>
                      <option value="p2sh-p2wpkh">{copy.scriptNested}</option>
                      <option value="p2pkh">{copy.scriptLegacy}</option>
                    </select>
                  </div>
                ) : null}

                <label className="flex min-h-11 items-center gap-2.5 captain-type-meta text-foreground">
                  <input
                    type="checkbox"
                    className="size-3.5 shrink-0 rounded border-border accent-[var(--captain-gold)] captain-focus-ring"
                    checked={useCustomIndexer}
                    onChange={(e) => setUseCustomIndexer(e.target.checked)}
                  />
                  {copy.customIndexerToggle}
                </label>
                {useCustomIndexer ? (
                  <Input
                    id="btc-watch-indexer"
                    value={customUrl}
                    onChange={(e) => setCustomUrl(e.target.value)}
                    placeholder={copy.customIndexerUrl}
                    className="captain-input captain-touch h-11 font-mono text-sm sm:h-10"
                    autoComplete="off"
                    spellCheck={false}
                  />
                ) : null}

                <label className="flex items-start gap-2.5 captain-type-meta leading-snug text-muted-foreground">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-3.5 shrink-0 rounded border-border accent-[var(--captain-gold)] captain-focus-ring"
                    checked={replaceLedger}
                    onChange={(e) => setReplaceLedger(e.target.checked)}
                    disabled={busy}
                  />
                  <span className="min-w-0 text-foreground/85">
                    {voice.replaceLedger}
                  </span>
                </label>
              </div>
            ) : null}
          </div>
        </div>

        <SheetFooter className="shrink-0 gap-3 border-t border-border/30 px-6 py-4 md:px-7 sm:flex-col sm:items-stretch">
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
              {copy.cancel}
            </Button>
            <Button
              type="button"
              variant="gold"
              className={cn(
                LOGBOOK_FORM_BTN_GOLD,
                "captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10",
              )}
              disabled={busy || !key.trim()}
              onClick={() => void onConfirm()}
            >
              {busy ? (
                <Loader2 className="size-4 animate-spin" aria-hidden />
              ) : null}
              {copy.confirm}
            </Button>
          </CaptainDecisionRow>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
