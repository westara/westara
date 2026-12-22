"use client";

import { Loader2 } from "lucide-react";
import { useState } from "react";

import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useInstrumentSetupCopy } from "@/hooks/use-instrument-setup-copy";
import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import {
  canSuggestInstrumentIsin,
  type IsinSuggestInput,
  type IsinSuggestResult,
} from "@/lib/captain/pricing/instrument-isin-suggest-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type SuggestResponse = {
  ok?: boolean;
  suggestion?: IsinSuggestResult;
  reason?: "has_isin" | "need_identity" | "none" | "unavailable";
};

type InstrumentIsinSuggestProps = IsinSuggestInput & {
  disabled?: boolean;
  onApply: (suggestion: IsinSuggestResult) => void;
  className?: string;
};

export function InstrumentIsinSuggest({
  name,
  wkn,
  listing,
  symbol,
  currentIsin,
  disabled = false,
  onApply,
  className,
}: InstrumentIsinSuggestProps) {
  const copy = useInstrumentSetupCopy();
  const [busy, setBusy] = useState(false);
  const [suggestion, setSuggestion] = useState<IsinSuggestResult | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const canSuggest = canSuggestInstrumentIsin({
    name,
    wkn,
    listing,
    symbol,
    currentIsin,
  });
  if (!canSuggest) return null;

  async function runSuggest() {
    setSuggestion(null);
    setMessage(null);
    await withBusy(setBusy, async () => {
      const result = await captainFetchResult<SuggestResponse>(
        "/api/instruments/isin-suggest",
        {
          method: "POST",
          body: JSON.stringify({ name, wkn, listing, symbol, currentIsin }),
        },
      );
      if (!result.ok) {
        setMessage(copy.isinSuggestFailed);
        return;
      }
      if (result.data.suggestion) {
        setSuggestion(result.data.suggestion);
        return;
      }
      if (result.data.reason === "need_identity") {
        setMessage(copy.isinSuggestNeedIdentity);
        return;
      }
      if (result.data.reason === "unavailable") {
        setMessage(copy.isinSuggestUnavailable);
        return;
      }
      setMessage(copy.isinSuggestNone);
    });
  }

  return (
    <div className={cn("space-y-1.5", className)}>
      {!suggestion ? (
        <TooltipProvider delay={200}>
          <Tooltip>
            <TooltipTrigger
              type="button"
              className="captain-type-meta text-left text-muted-foreground underline-offset-2 hover:text-foreground hover:underline disabled:opacity-50"
              disabled={disabled || busy}
              onClick={() => void runSuggest()}
            >
              {busy ? (
                <span className="inline-flex items-center gap-1.5">
                  <Loader2 className="size-3.5 animate-spin" aria-hidden />
                  {copy.isinSuggesting}
                </span>
              ) : (
                copy.isinSuggest
              )}
            </TooltipTrigger>
            <TooltipContent
              variant="panel"
              side="top"
              align="start"
              className="max-w-[22rem] whitespace-nowrap text-muted-foreground"
            >
              {copy.isinSuggestDisclosure}
            </TooltipContent>
          </Tooltip>
        </TooltipProvider>
      ) : null}
      {suggestion ? (
        <p className="captain-type-meta flex flex-wrap items-baseline gap-x-2 gap-y-1 text-muted-foreground">
          <span>
            {suggestion.source === "catalog"
              ? copy.isinSuggestCatalog(suggestion.isin)
              : copy.isinSuggestGrok(suggestion.isin)}
          </span>
          <button
            type="button"
            className="font-medium text-foreground underline-offset-2 hover:underline"
            disabled={disabled}
            onClick={() => {
              onApply(suggestion);
              setSuggestion(null);
              setMessage(null);
            }}
          >
            {copy.isinSuggestApply}
          </button>
          <button
            type="button"
            className="underline-offset-2 hover:underline"
            disabled={disabled}
            onClick={() => {
              setSuggestion(null);
              setMessage(null);
            }}
          >
            {copy.isinSuggestDismiss}
          </button>
        </p>
      ) : null}
      {message ? (
        <p role="status" className="captain-type-meta text-muted-foreground">
          {message}
        </p>
      ) : null}
    </div>
  );
}
