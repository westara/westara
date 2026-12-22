"use client";

import { Monitor, MoonStar, SunMedium } from "lucide-react";
import { useTranslations } from "next-intl";

import { useCaptainTheme } from "@/hooks/use-captain-theme";
import type { CaptainTheme } from "@/lib/captain/profile/user-settings";
import { nextBinaryThemeFromResolved } from "@/lib/captain/theme/theme-preference-shared";
import { cn } from "@/lib/utils";

type ThemeToggleProps = {
  /**
   * - `bar` — segmented control with short labels (auth/ops chrome)
   * - `sidebar` — full-width segmented in account menus
   * - `icon` — single cycle button (mobile header chrome, Grok-style)
   */
  variant?: "bar" | "sidebar" | "icon";
  /**
   * Phone account sheet: the system segment is the word Auto, not a monitor icon.
   * Dark and light stay glyphs.
   */
  systemAsText?: boolean;
  /** Desktop account panel: three glyphs, words only for screen readers. */
  iconsOnly?: boolean;
  className?: string;
};

const THEME_ORDER: CaptainTheme[] = ["dark", "light", "system"];

export function ThemeToggle({
  variant = "bar",
  systemAsText = false,
  iconsOnly = false,
  className,
}: ThemeToggleProps) {
  const { preference, resolvedTheme, selectTheme } = useCaptainTheme();
  const t = useTranslations("common.theme");

  const themeMeta: Record<
    CaptainTheme,
    { label: string; shortLabel: string; Icon: typeof MoonStar }
  > = {
    dark: {
      label: t("nightWatch"),
      shortLabel: t("nightShort"),
      Icon: MoonStar,
    },
    light: { label: t("dayWatch"), shortLabel: t("dayShort"), Icon: SunMedium },
    system: { label: t("system"), shortLabel: t("autoShort"), Icon: Monitor },
  };

  if (variant === "icon") {
    /* Show sun/moon for what’s on screen; never Monitor/Auto.
     * One click flips painted appearance (no wasted system→dark no-op). */
    const visual: "dark" | "light" =
      resolvedTheme === "light" ? "light" : "dark";
    const { label, Icon } = themeMeta[visual];
    return (
      <button
        type="button"
        className={cn(
          "captain-bar-action-btn captain-theme-icon-btn",
          className,
        )}
        onClick={() => selectTheme(nextBinaryThemeFromResolved(visual))}
        aria-label={`${t("displayModeAria")}: ${label}`}
      >
        <Icon className="size-4" aria-hidden />
      </button>
    );
  }

  if (variant === "sidebar") {
    return (
      <fieldset
        aria-label={t("displayModeAria")}
        className={cn(
          "captain-theme-segmented captain-segmented w-full",
          className,
        )}
      >
        <legend className="sr-only">{t("displayModeAria")}</legend>
        {THEME_ORDER.map((mode) => {
          const { shortLabel, Icon } = themeMeta[mode];
          const isActive = preference === mode;
          const systemWord = systemAsText && mode === "system";
          return (
            <button
              key={mode}
              type="button"
              data-active={isActive}
              aria-pressed={isActive}
              aria-label={themeMeta[mode].label}
              title={iconsOnly ? themeMeta[mode].label : undefined}
              className="captain-segmented-item captain-focus-ring active:opacity-80"
              onClick={() => selectTheme(mode)}
            >
              {systemWord ? (
                <span className="font-semibold leading-none">{shortLabel}</span>
              ) : (
                <>
                  <Icon className="size-3.5" aria-hidden />
                  <span
                    className={iconsOnly ? "sr-only" : "sr-only sm:not-sr-only"}
                  >
                    {shortLabel}
                  </span>
                </>
              )}
            </button>
          );
        })}
      </fieldset>
    );
  }

  return (
    <fieldset
      aria-label={t("displayModeAria")}
      className={cn("captain-theme-segmented captain-segmented", className)}
    >
      <legend className="sr-only">{t("displayModeAria")}</legend>
      {THEME_ORDER.map((mode) => {
        const { shortLabel, Icon } = themeMeta[mode];
        const isActive = preference === mode;
        return (
          <button
            key={mode}
            type="button"
            data-active={isActive}
            aria-pressed={isActive}
            aria-label={themeMeta[mode].label}
            className="captain-segmented-item captain-focus-ring min-w-9 active:opacity-80"
            onClick={() => selectTheme(mode)}
          >
            <Icon className="size-3.5 shrink-0" aria-hidden />
            <span className="hidden min-[420px]:inline">{shortLabel}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
