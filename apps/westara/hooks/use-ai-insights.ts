"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useAiInsightsCopy } from "@/hooks/use-ai-insights-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import type {
  AiInsightsResult,
  CaptainOpenInsightsDetail,
} from "@/lib/captain/ai/ai-insights-shared";
import { fetchCaptainAiInsights } from "@/lib/captain/ai/fetch-ai-insights-client";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

function insightsLoadKey(request: CaptainOpenInsightsDetail): string {
  return `${request.scope}:${request.year ?? ""}:${request.month ?? ""}:${request.focusCategory ?? ""}`;
}

type UseAiInsightsOptions = {
  enabled: boolean;
  refreshNonce?: number;
};

export type UseAiInsightsState = {
  insights: AiInsightsResult | null;
  loading: boolean;
  error: string | null;
  quotaHit: boolean;
  isInitialLoad: boolean;
  isRegenerating: boolean;
  retry: () => void;
};

export function useAiInsights(
  request: CaptainOpenInsightsDetail | null,
  { enabled, refreshNonce = 0 }: UseAiInsightsOptions,
): UseAiInsightsState {
  const copy = useAiInsightsCopy();
  const { localizeError } = useCaptainErrorToast();
  const { couldNotLoad, toastTitle } = copy;
  const [insightsBundle, setInsightsBundle] = useState<{
    key: string;
    data: AiInsightsResult;
  } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [quotaHit, setQuotaHit] = useState(false);
  const hadInsightsRef = useRef(false);
  const [retryNonce, setRetryNonce] = useState(0);
  const active = enabled && request != null;
  const [inactiveGeneration, setInactiveGeneration] = useState(0);
  const [prevActive, setPrevActive] = useState(active);
  if (prevActive !== active) {
    setPrevActive(active);
    if (!active && prevActive) {
      setInactiveGeneration((generation) => generation + 1);
    }
  }

  const loadKey =
    active && request
      ? `${inactiveGeneration}:${insightsLoadKey(request)}`
      : null;

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!enabled || !request || !loadKey) {
      hadInsightsRef.current = false;
      return;
    }
    let cancelled = false;
    const isRefresh =
      hadInsightsRef.current || refreshNonce > 0 || retryNonce > 0;

    const activeRequest = request;
    const activeLoadKey = loadKey;
    if (!activeRequest) return;

    async function run() {
      await withBusy(
        setLoading,
        async () => {
          try {
            const result = await fetchCaptainAiInsights(
              activeRequest,
              refreshNonce > 0 || retryNonce > 0,
            );
            if (cancelled) return;
            setInsightsBundle({ key: activeLoadKey, data: result });
            hadInsightsRef.current = true;
            setError(null);
            setQuotaHit(false);
          } catch (err) {
            if (cancelled) return;
            const raw = err instanceof Error ? err.message : couldNotLoad;
            const shown = localizeError(raw);
            setQuotaHit(/daily ai limit/i.test(raw));
            setError(shown);
            if (!isRefresh) {
              toast.error(toastTitle, { description: shown });
            }
          }
        },
        { shouldClear: () => !cancelled },
      );
    }

    void run();
    return () => {
      cancelled = true;
    };
  }, [
    enabled,
    request,
    loadKey,
    request?.scope,
    request?.year,
    request?.month,
    request?.focusCategory,
    refreshNonce,
    retryNonce,
    couldNotLoad,
    localizeError,
    toastTitle,
  ]);

  const insights =
    loadKey && insightsBundle?.key === loadKey ? insightsBundle.data : null;
  const visibleInsights = active ? insights : null;
  const visibleLoading = active && loading;
  const visibleError = active ? error : null;
  const visibleQuotaHit = active && quotaHit;
  const isInitialLoad = visibleLoading && !visibleInsights;
  const isRegenerating = visibleLoading && visibleInsights !== null;

  return {
    insights: visibleInsights,
    loading: visibleLoading,
    error: visibleError,
    quotaHit: visibleQuotaHit,
    isInitialLoad,
    isRegenerating,
    retry,
  };
}
