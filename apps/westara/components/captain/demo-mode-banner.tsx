"use client";

import { useTranslations } from "next-intl";

export interface DemoModeBannerProps {
  demoHousehold?: boolean;
}

/**
 * Persistent, non-dismissible demo label in the top app chrome whenever the
 * signed-in household has is_demo = true.
 * Rendered directly from the server-passed demoHousehold flag so SSR and
 * hydration match without layout shift.
 */
export function DemoModeBanner({ demoHousehold = false }: DemoModeBannerProps) {
  const t = useTranslations("demo");

  if (!demoHousehold) return null;

  const label = t("bannerLabel");

  return (
    <div
      className="flex shrink-0 items-center justify-center border-b border-border/50 bg-background/95 px-3 py-1.5"
      role="status"
      aria-label={label}
      data-testid="demo-mode-banner"
      data-captain-toast-banner=""
    >
      <span className="inline-flex items-center rounded-full border border-[#74560C]/20 bg-[#F2E8D8] px-2.5 py-0.5 text-xs font-medium tracking-wide text-[#74560C] dark:border-[#E8D28A]/25 dark:bg-[#21170F] dark:text-[#E8D28A]">
        {label}
      </span>
    </div>
  );
}
