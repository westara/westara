"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useTranslations } from "next-intl";

import {
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { formatDateTime, formatQty } from "@/lib/captain/core/formatters";
import type { TradingViewSignalListItem } from "@/lib/captain/tradingview/tradingview-types-shared";

type FleetPositionTradingViewSignalsProps = {
  holdingId: string;
  active: boolean;
};

/** Recent TradingView alerts linked to this holding. Quiet when there are none. */
export function FleetPositionTradingViewSignals({
  holdingId,
  active,
}: FleetPositionTradingViewSignalsProps) {
  const t = useTranslations("tradingview");
  const formatLocale = useFormatLocale();
  const query = useQuery({
    queryKey: ["tradingview", "holding", holdingId],
    enabled: active,
    queryFn: async () => {
      const result = await captainFetchJson<{
        signals: TradingViewSignalListItem[];
      }>(
        `/api/tradingview/signals?holdingId=${encodeURIComponent(holdingId)}&limit=3`,
      );
      return result.signals;
    },
  });

  const signals = query.data ?? [];
  if (signals.length === 0) return null;

  return (
    <section aria-label={t("holdingTitle")} className="mt-8 space-y-2">
      <div className="flex items-baseline justify-between gap-3">
        <h3 className="text-base font-semibold">{t("holdingTitle")}</h3>
        <Link
          href="/settings/integrations#tradingview"
          className="captain-type-meta text-muted-foreground underline-offset-4 hover:underline"
        >
          {t("openSettings")}
        </Link>
      </div>
      <ul className="divide-y divide-border/60">
        {signals.map((signal) => (
          <li key={signal.id} className="space-y-0.5 py-2">
            <p className="text-base font-medium">
              {signal.action ?? signal.symbol ?? t("holdingTitle")}
              {signal.price ? (
                <>
                  {" · "}
                  <FormattedNumericText
                    text={formatQty(Number(signal.price), formatLocale)}
                  />
                </>
              ) : null}
            </p>
            <p className="captain-type-meta text-muted-foreground">
              <FormattedDate
                text={formatDateTime(signal.receivedAt, formatLocale)}
              />
            </p>
            {signal.message ? (
              <p className="line-clamp-2 text-sm text-muted-foreground">
                {signal.message}
              </p>
            ) : null}
          </li>
        ))}
      </ul>
    </section>
  );
}
