"use client";

import { ChevronRight, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { OverviewInsightSentence } from "@/components/captain/bridge/overview-insight-sentence";
import { AiGeneratedTag } from "@/components/captain/intelligence/ai-generated-label";
import { useOverviewInsights } from "@/hooks/use-overview-insights";
import { aiGeneratedDataProps } from "@/lib/captain/ai/ai-generated-marking-shared";
import type { OverviewFactAnchor } from "@/lib/captain/ai/overview-insights-shared";
import type { OverviewInsightsPayload } from "@/lib/captain/bridge/overview-insights-payload-shared";

/**
 * Inline insight line under its section (P3 §4b): active (non-hidden) fact
 * anchored to its number. × hides it for 14 days in both the line and the
 * header bell inbox. KI chip only for model text (T1/T2 via P1 `AiGeneratedTag`).
 * Page footer: `OverviewInsightsAiFooter` (Legal L-47).
 */
export function OverviewInsightLine({
  payload,
  anchor,
}: {
  payload: OverviewInsightsPayload | null | undefined;
  anchor: OverviewFactAnchor;
}) {
  const t = useTranslations("overviewInsights");
  const { view, hide, payload: active } = useOverviewInsights(payload ?? null);
  const fact = view.lineByAnchor[anchor];
  if (!active || !fact) return null;
  const display = active.display[fact.id];
  if (!display) return null;
  const phrased = !!display.phrased;

  return (
    <div className="overview-insight-line-wrap" data-anchor={anchor}>
      <div
        className="overview-insight-line"
        data-slot="overview-insight-line"
        {...aiGeneratedDataProps(phrased)}
      >
        {phrased ? (
          <AiGeneratedTag className="overview-insight-line__chip" />
        ) : null}
        <p className="overview-insight-line__text">
          <OverviewInsightSentence fact={fact} display={display} />{" "}
          <Link href={fact.href} className="overview-insights__link">
            {t(`pages.${fact.kind}`)}
            <ChevronRight aria-hidden />
          </Link>
        </p>
        <button
          type="button"
          className="overview-insights__x overview-insight-line__x"
          aria-label={t("hideAria")}
          onClick={() => hide(fact.id)}
        >
          <X aria-hidden />
        </button>
      </div>
    </div>
  );
}
