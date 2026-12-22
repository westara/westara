"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { safeRaw } from "@/hooks/use-bridge-copy-safe";
import {
  EN_UEBERSICHT_COPY,
  formatUebersichtDonutAria,
  type UebersichtCopy,
} from "@/lib/captain/bridge/uebersicht-header-shared";

export type UebersichtCopyWithPlural = UebersichtCopy & {
  /** ICU plural: “8 offene Hinweise”. */
  hintsOpen: (n: number) => string;
};

/** `bridge.uebersicht.*` templates with English fallbacks. */
export function useUebersichtCopy(): UebersichtCopyWithPlural {
  const t = useTranslations("bridge");
  return useMemo(() => {
    const raw = (key: string, fallback: string) =>
      safeRaw(t, `uebersicht.${key}`, fallback);
    const en = EN_UEBERSICHT_COPY;
    return {
      today: raw("delta.today", en.today),
      since: raw("range.since", en.since),
      inPeriod: raw("range.inPeriod", en.inPeriod),
      range30d: raw("range.30d", en.range30d),
      rangeYtd: raw("range.ytd", en.rangeYtd),
      range1y: raw("range.1y", en.range1y),
      drivers: raw("drivers", en.drivers),
      amountHidden: raw("amountHidden", en.amountHidden),
      chartTitle: raw("chart.title", en.chartTitle),
      chartAria: raw("chart.aria", en.chartAria),
      chartAriaHidden: raw("chart.ariaHidden", en.chartAriaHidden),
      donutAria: raw("donut.aria", en.donutAria),
      hintsOpen: (n: number) => {
        const count = Number.isFinite(n) ? Math.max(0, Math.trunc(n)) : 0;
        const fallback = count === 1 ? "1 open note" : `${count} open notes`;
        if (typeof t.has === "function" && !t.has("uebersicht.hints.open")) {
          return fallback;
        }
        try {
          const value = t("uebersicht.hints.open", { n: count });
          return typeof value === "string" && value.length > 0
            ? value
            : fallback;
        } catch {
          return fallback;
        }
      },
    };
  }, [t]);
}

/**
 * Screen-reader text for a masked Übersicht figure (“Betrag ausgeblendet”).
 * Falls back to English outside an intl provider (isolated renders).
 */
export function useAmountHiddenLabel(): string {
  let label = EN_UEBERSICHT_COPY.amountHidden;
  try {
    // biome-ignore lint/correctness/useHookAtTopLevel: provider-less renders throw; the hook call order is unchanged.
    const t = useTranslations("bridge");
    label = safeRaw(t, "uebersicht.amountHidden", label);
  } catch {
    // No NextIntl provider (component tests). Keep the English label.
  }
  return label;
}

/** Donut `aria-label`: “Vermögensaufteilung: Aktien 71 %, Geld 20 %, …”. */
export function useUebersichtDonutAria(
  slices: readonly {
    value: number;
    label: string;
    legendLabel?: string;
    pct: number;
  }[],
  formatLocale: string,
): string {
  const copy = useUebersichtCopy();
  return formatUebersichtDonutAria({
    copy,
    slices: slices
      .filter((slice) => slice.value > 0)
      .map((slice) => ({
        label: slice.legendLabel ?? slice.label,
        pct: slice.pct,
      })),
    formatLocale,
  });
}
