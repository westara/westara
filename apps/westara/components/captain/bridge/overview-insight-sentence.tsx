"use client";

import { useTranslations } from "next-intl";
import { useCallback } from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import {
  normalizeOverviewNumberText,
  OVERVIEW_NUMBER_SLOT,
  overviewFactNumberKey,
  overviewWeekSpendDirection,
  splitOverviewSentence,
} from "@/lib/captain/ai/overview-insights-copy-shared";
import type { OverviewFact } from "@/lib/captain/ai/overview-insights-shared";
import type { OverviewInsightDisplay } from "@/lib/captain/bridge/overview-insights-payload-shared";

/** Stands in for a signed euro change until the eye shows amounts again. */
const OVERVIEW_MOVE_SLOT = "\uE000";

function overviewMoveText(
  value: string | null | undefined,
  hidden: boolean,
): string {
  if (!hidden) return value ?? "";
  return value ? OVERVIEW_MOVE_SLOT : "";
}

function OverviewMaskedText({ text }: { text: string }) {
  if (!text.includes(OVERVIEW_MOVE_SLOT)) return text;
  const pieces = text.split(OVERVIEW_MOVE_SLOT);
  return pieces.map((piece, index) => (
    <span key={`${piece}:${String(index)}`}>
      {piece}
      {index < pieces.length - 1 ? <BridgePrivacyDots /> : null}
    </span>
  ));
}

/**
 * The one sentence per fact, shared by card, B1 line and inbox (P3 §2: no
 * second wording). Template unless a validated model sentence exists. The
 * number is inline (body font + tabular-nums, semibold) and masked
 * with the eye toggle — not monospace. Signed euro changes mask the same way.
 */
export function useOverviewFactTemplate() {
  const t = useTranslations("overviewInsights");
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  return useCallback(
    (fact: OverviewFact, display: OverviewInsightDisplay, number: string) => {
      const key = overviewFactNumberKey(fact.kind);
      const hasMove = Boolean(display.category && display.move);
      const hasPair = Boolean(hasMove && display.category2 && display.move2);
      return t(`templates.${fact.kind}`, {
        category: display.category ?? "",
        category2: display.category2 ?? "",
        month: display.month ?? "",
        name: display.positionName ?? "",
        move: overviewMoveText(display.move, amountsHidden),
        move2: overviewMoveText(display.move2, amountsHidden),
        direction: overviewWeekSpendDirection(fact),
        cause: hasPair ? "pair" : hasMove ? "one" : "none",
        due: fact.values.due ?? 0,
        days: fact.values.days ?? 0,
        [key]: number,
      });
    },
    [amountsHidden, t],
  );
}

export function OverviewInsightSentence({
  fact,
  display,
  className,
}: {
  fact: OverviewFact;
  display: OverviewInsightDisplay;
  className?: string;
}) {
  const template = useOverviewFactTemplate();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const phrased = display.phrased;
  const parts = phrased
    ? splitOverviewSentence(phrased, display.number)
    : splitOverviewSentence(
        template(fact, display, OVERVIEW_NUMBER_SLOT),
        display.number,
      );
  if (!parts) {
    // Validated text always contains the number; this is a safety net.
    return (
      <span className={className}>
        <OverviewMaskedText text={template(fact, display, display.number)} />
      </span>
    );
  }
  return (
    <span className={className}>
      <OverviewMaskedText text={parts.before} />
      <strong className="overview-insight__num" data-slot="overview-number">
        {amountsHidden ? <BridgePrivacyDots /> : display.number}
      </strong>
      <OverviewMaskedText text={parts.after} />
    </span>
  );
}

/** Plain template sentence for the ✦ prefill (never the model text). */
export function useOverviewAskSentence() {
  const template = useOverviewFactTemplate();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  return useCallback(
    (fact: OverviewFact, display: OverviewInsightDisplay) =>
      normalizeOverviewNumberText(
        template(fact, display, amountsHidden ? "••••" : display.number),
      ).replaceAll(OVERVIEW_MOVE_SLOT, "••••"),
    [amountsHidden, template],
  );
}
