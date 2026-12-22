"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import { CALCULATORS_NAV_ITEMS } from "@/lib/captain/calculators/calculators-nav-shared";

/** Shared copy for the Rechner pages (`calculators`). */
export function useCalculatorsCopy() {
  const t = useTranslations("calculators");

  return useMemo(
    () => ({
      nav: {
        ariaLabel: t("nav.ariaLabel"),
        tabs: CALCULATORS_NAV_ITEMS.map((item) => ({
          ...item,
          label: t(`nav.tabs.${item.id}.label`),
          ariaLabel: t(`nav.tabs.${item.id}.ariaLabel`),
        })),
      },
    }),
    [t],
  );
}
