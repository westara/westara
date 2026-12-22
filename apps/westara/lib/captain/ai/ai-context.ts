import "server-only";

import {
  AI_EQUITY_PRIVACY_RULES,
  buildAiEquitySnapshotContext,
} from "@/lib/captain/ai/ai-equity-context-shared";
import { getFleetRows } from "@/lib/captain/fleet";
import { applyCachedPricesToUserHoldings } from "@/lib/captain/pricing/price-service";

const MAX_POSITIONS = 12;

export async function buildAiPortfolioContext(userId: string): Promise<string> {
  await applyCachedPricesToUserHoldings(userId);
  const rows = await getFleetRows(userId);

  return buildAiEquitySnapshotContext(rows, {
    heading: "EQUITIES SNAPSHOT",
    maxPositions: MAX_POSITIONS,
    includeMovers: true,
    maxMovers: 4,
  });
}

export function buildAiSystemPrompt(portfolioContext: string): string {
  return [
    "You are the Westara assistant. Answer from the tenant's books only. Be concise and clear. Not financial advice.",
    "Rules:",
    ...AI_EQUITY_PRIVACY_RULES.map((rule) => `- ${rule}`),
    "- Never claim to change books; the tenant confirms writes.",
    "- Be concise and specific — operator tone, not generic chatbot fluff.",
    "- If data is missing, say what is missing instead of inventing numbers.",
    "",
    portfolioContext,
  ].join("\n");
}
