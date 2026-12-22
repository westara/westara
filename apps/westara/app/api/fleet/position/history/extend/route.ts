import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonError, jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import { isBtcSymbol } from "@/lib/captain/bridge/treasury-shared";
import { BITCOIN_ASSET_CLASS } from "@/lib/captain/core/asset-class-shared";
import { getUserInstrument } from "@/lib/captain/pricing/instruments";
import {
  extendPriceHistoryForSymbol,
  type SeedPriceHistoryInstrument,
} from "@/lib/captain/pricing/price-history-service";
import { resolveHistoryInstrumentRef } from "@/lib/captain/pricing/price-lookup-shared";
import { resolvePricingCredentials } from "@/lib/captain/pricing/pricing-credentials";
import { logger } from "@/lib/logger";

export const dynamic = "force-dynamic";

type ExtendBody = {
  symbol?: string;
  assetClass?: string;
  pricingTicker?: string | null;
};

export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const body = (await request.json().catch(() => null)) as ExtendBody | null;
  const symbol = body?.symbol?.trim() ?? "";
  if (!symbol) {
    return jsonError("symbol required", 400, {
      code: "INVALID",
      requestId,
    });
  }

  const stored = await getUserInstrument(userId, symbol);
  const assetClass =
    body?.assetClass?.trim() ||
    stored?.assetClass ||
    (isBtcSymbol(symbol) ? BITCOIN_ASSET_CLASS : "");
  if (!assetClass) {
    return jsonOk(
      { inserted: 0, source: "none", purgedBookRows: 0 },
      requestId,
    );
  }

  const historyRef = resolveHistoryInstrumentRef({
    symbol,
    assetClass,
    queryPricingTicker: body?.pricingTicker,
    storedPricingTicker: stored?.pricingTicker ?? null,
  });
  const creds = await resolvePricingCredentials(userId);

  try {
    const result = await extendPriceHistoryForSymbol(
      {
        symbol: historyRef.symbol,
        assetClass:
          historyRef.assetClass as SeedPriceHistoryInstrument["assetClass"],
        pricingTicker: historyRef.pricingTicker,
      },
      { creds },
    );
    return jsonOk({ ...result }, requestId);
  } catch (error) {
    logger.warn("fleet.position.history_extend_failed", {
      userId,
      requestId,
      symbol,
      assetClass,
      pricingTicker: historyRef.pricingTicker ?? null,
      error: error instanceof Error ? error.message : String(error),
    });
    return jsonOk(
      { inserted: 0, source: "none", purgedBookRows: 0 },
      requestId,
    );
  }
}
