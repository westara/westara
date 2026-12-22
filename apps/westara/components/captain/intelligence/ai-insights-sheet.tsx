"use client";

import { RefreshCw, X } from "lucide-react";
import { useCallback, useState } from "react";
import { AiInsightsPanel } from "@/components/captain/intelligence/ai-insights-panel";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetClose,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { useAiInsightScopeLabels } from "@/hooks/use-ai-insight-scope-labels";
import { useAiInsightsCopy } from "@/hooks/use-ai-insights-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { aiInsightScopeToChatContext } from "@/lib/captain/ai/ai-chat-context-shared";
import type {
  AiInsightsResult,
  CaptainOpenInsightsDetail,
} from "@/lib/captain/ai/ai-insights-shared";
import { requestCaptainAiAssistant } from "@/lib/captain/integrations/xai-integration-shared";
import { cn } from "@/lib/utils";

type AiInsightsSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  request: CaptainOpenInsightsDetail | null;
};

export function AiInsightsSheet({
  open,
  onOpenChange,
  request,
}: AiInsightsSheetProps) {
  const copy = useAiInsightsCopy();
  const askCopy = useAiAssistantCopy();
  const isMobile = useIsMobile();
  const scopeLabels = useAiInsightScopeLabels();
  const [refreshNonce, setRefreshNonce] = useState(0);
  const [periodLabel, setPeriodLabel] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);

  const handleInsightsLoaded = useCallback((result: AiInsightsResult) => {
    setPeriodLabel(result.periodLabel ?? null);
  }, []);

  function handleOpenChange(next: boolean) {
    onOpenChange(next);
    if (!next) {
      setRefreshNonce(0);
      setPeriodLabel(null);
      setRefreshing(false);
    }
  }

  function handleFollowUp(prompt: string) {
    if (!request) return;
    handleOpenChange(false);
    requestCaptainAiAssistant({
      initialPrompt: prompt,
      context: aiInsightScopeToChatContext(
        request.scope,
        request.year,
        request.month,
      ),
    });
  }

  function handleOpenRecap() {
    handleOpenChange(false);
    requestCaptainAiAssistant({
      surface: "recap",
      context: { mode: "bridge" },
    });
  }

  const scopeLabel = request ? scopeLabels[request.scope] : copy.fallbackScope;

  const scopeKey = request
    ? `${request.scope}:${request.year ?? ""}:${request.month ?? ""}:${request.focusCategory ?? ""}`
    : "idle";

  return (
    <Sheet open={open} onOpenChange={handleOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss="drag"
        showCloseButton={false}
        className="captain-sheet ai-insights-sheet flex w-full flex-col gap-0 overflow-hidden border-l border-[var(--captain-gold)]/15 bg-card p-0 sm:max-w-md"
      >
        <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 md:px-7">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <SheetTitle className="text-pretty font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
                {copy.sheetTitle}
              </SheetTitle>
              <SheetDescription className="captain-type-meta text-muted-foreground">
                {scopeLabel}
                {periodLabel ? ` · ${periodLabel}` : null}
                {request?.focusCategory
                  ? ` · ${request.focusCategoryLabel?.trim() || request.focusCategory}`
                  : null}
              </SheetDescription>
              <p className="captain-type-meta text-muted-foreground/70">
                {copy.sheetSubForScope(request?.scope ?? "fleet")}
                {" · "}
                <button
                  type="button"
                  className="text-[var(--captain-gold-dim)] underline-offset-2 transition-colors duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)] hover:text-[var(--captain-gold)] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35"
                  onClick={handleOpenRecap}
                >
                  {askCopy.recapTab}
                </button>
              </p>
            </div>
            <div className="-mr-1.5 -mt-1 flex shrink-0 items-center">
              <Button
                type="button"
                variant="ghost"
                size="icon-sm"
                className="captain-sheet-header-close captain-touch shrink-0"
                onClick={() => setRefreshNonce((n) => n + 1)}
                aria-label={copy.regenerateAria}
                disabled={!request || refreshing}
              >
                <RefreshCw
                  className={cn("size-4", refreshing && "animate-spin")}
                  aria-hidden
                />
              </Button>
              <SheetClose
                render={
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    className="captain-sheet-header-close captain-touch shrink-0"
                  />
                }
              >
                <X className="size-4" aria-hidden />
                <span className="sr-only">{copy.closeAria}</span>
              </SheetClose>
            </div>
          </div>
        </SheetHeader>

        <div className="ai-sheet-scroll min-h-0 flex-1 overflow-y-auto px-6 py-6 md:px-7">
          {open && request ? (
            <AiInsightsPanel
              key={scopeKey}
              request={request}
              refreshNonce={refreshNonce}
              onFollowUp={handleFollowUp}
              onNavigate={() => handleOpenChange(false)}
              onLoaded={handleInsightsLoaded}
              onRefreshingChange={setRefreshing}
            />
          ) : null}
        </div>
      </SheetContent>
    </Sheet>
  );
}
