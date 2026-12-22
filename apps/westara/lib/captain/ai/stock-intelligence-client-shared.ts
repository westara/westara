/** Client-safe helpers for POST /api/ai/intelligence/stock. */

import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import type { StockIntelligenceResult } from "@/lib/captain/ai/ai-intelligence-shared";
import {
  classifyEntitlementErrorPayload,
  classifyXaiErrorMessage,
  type XaiErrorKind,
} from "@/lib/captain/integrations/xai-integration-shared";

export type StockIntelligenceApiError = {
  error?: string;
  errorKind?: XaiErrorKind;
  code?: string;
  feature?: string;
  quota?: string;
  scope?: string;
  requestId?: string;
};

export type StockIntelligenceApiSuccess = {
  results?: StockIntelligenceResult[];
};

export async function fetchStockIntelligence(input: {
  symbols: string[];
  includePortfolioContext?: boolean;
  useHeavyForTrading?: boolean;
  mode?: "full" | "pulse";
}): Promise<
  | { ok: true; results: StockIntelligenceResult[] }
  | { ok: false; status: number; body: StockIntelligenceApiError }
> {
  const symbols = input.symbols
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 3);

  const result = await captainFetchResult<
    StockIntelligenceApiSuccess & StockIntelligenceApiError
  >("/api/ai/intelligence/stock", {
    method: "POST",
    body: JSON.stringify({
      symbols,
      includePortfolioContext: input.includePortfolioContext ?? true,
      useHeavyForTrading: input.useHeavyForTrading,
      mode: input.mode ?? "full",
    }),
  });

  if (!result.ok) {
    const raw =
      result.raw != null && typeof result.raw === "object"
        ? (result.raw as StockIntelligenceApiError)
        : null;
    return {
      ok: false,
      status: result.status,
      body: {
        error: result.error,
        errorKind: raw?.errorKind,
        code: result.code,
        feature: result.feature,
        quota: result.quota,
        scope: raw?.scope,
        requestId: result.requestId,
      },
    };
  }

  return {
    ok: true,
    results: result.data?.results ?? [],
  };
}

/** Prefer structured errorKind, then entitlement code, then message heuristics. */
export function classifyStockIntelligenceApiError(
  body: StockIntelligenceApiError,
): XaiErrorKind {
  if (body.errorKind) return body.errorKind;
  const code =
    body.code === "FEATURE_LOCKED" ||
    body.code === "QUOTA_EXCEEDED" ||
    body.code === "AI_MONTHLY_LIMIT_REACHED"
      ? body.code
      : undefined;
  const fromEntitlement = classifyEntitlementErrorPayload({
    error: body.error,
    code,
    feature: body.feature,
    quota: body.quota,
    scope: body.scope,
  });
  if (fromEntitlement) return fromEntitlement;
  return classifyXaiErrorMessage(body.error ?? "");
}

export function warRoomHrefForSymbol(symbol: string): string {
  return warRoomHrefForSymbols([symbol]);
}

/** Deep-link War Room with up to 3 tickers prefilled. */
export function warRoomHrefForSymbols(symbols: readonly string[]): string {
  const list = symbols
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean)
    .slice(0, 3);
  const params = new URLSearchParams({ tab: "war-room" });
  if (list[0]) params.set("symbol", list[0]);
  if (list.length > 1) params.set("symbols", list.join(","));
  return `/radar?${params.toString()}`;
}

export function parseWarRoomSymbolsParam(
  symbol?: string | null,
  symbols?: string | null,
): string[] {
  const fromList = (symbols ?? "")
    .split(/[,\s]+/)
    .map((s) => s.trim().toUpperCase())
    .filter(Boolean);
  if (fromList.length > 0) return fromList.slice(0, 3);
  const single = symbol?.trim().toUpperCase();
  return single ? [single] : [];
}
