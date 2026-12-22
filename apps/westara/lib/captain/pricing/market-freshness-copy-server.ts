import "server-only";

import type {
  MarketFreshnessOptions,
  MarketFreshnessRow,
  MarketFreshnessSummary,
} from "@/lib/captain/pricing/market-freshness-copy-shared";
import {
  createMarketFreshnessTranslator,
  presentMarketFreshness,
} from "@/lib/captain/pricing/market-freshness-copy-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { productMessagesForLocale } from "@/lib/i18n/product-messages-shared";

function messagesForLocale(locale: CaptainLocale): Record<string, unknown> {
  return productMessagesForLocale(locale) as Record<string, unknown>;
}

export function summarizeMarketFreshnessForLocale(
  locale: CaptainLocale,
  rows: MarketFreshnessRow[],
  options: MarketFreshnessOptions = {},
): MarketFreshnessSummary {
  const t = createMarketFreshnessTranslator(messagesForLocale(locale));
  return presentMarketFreshness(rows, options, t, locale);
}

export function bridgeBarNoFleetDataDetail(locale: CaptainLocale): string {
  const messages = messagesForLocale(locale);
  const bridge = messages.bridge as Record<string, unknown> | undefined;
  const bar = bridge?.bar as Record<string, string> | undefined;
  return bar?.noFleetDataDetail ?? "No fleet data";
}
