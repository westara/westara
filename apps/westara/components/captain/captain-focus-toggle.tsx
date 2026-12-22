"use client";

/**
 * Compact app-focus control for account menu chrome (same density as ThemeToggle
 * sidebar variant). Auto-saves via PATCH /api/settings/profile.
 */

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  CAPTAIN_FOCUS_VALUES,
  type CaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

type CaptainFocusToggleProps = {
  className?: string;
  /** When set (e.g. closing a sheet), called after a successful save. */
  onSaved?: (focus: CaptainFocus) => void;
};

export function CaptainFocusToggle({
  className,
  onSaved,
}: CaptainFocusToggleProps) {
  const router = useRouter();
  const { focus, setFocus } = useCaptainFocus();
  const { toastCaptainError } = useCaptainErrorToast();
  const t = useTranslations("profile.tips.focus");
  // Optimistic local value; provider `focus` is source of truth after save/rollback.
  const [value, setValue] = useState<CaptainFocus>(focus);
  const [prevFocus, setPrevFocus] = useState(focus);
  if (focus !== prevFocus) {
    setPrevFocus(focus);
    setValue(focus);
  }
  const [saving, setSaving] = useState(false);

  const options = useMemo(
    () =>
      CAPTAIN_FOCUS_VALUES.map((id) => ({
        value: id,
        label: t(`options.${id}`),
      })),
    [t],
  );

  async function onChange(next: CaptainFocus) {
    if (next === value || saving) return;
    const previous = value;
    setValue(next);
    setFocus(next);

    await withBusy(setSaving, async () => {
      try {
        await captainFetchJson("/api/settings/profile", {
          method: "PATCH",
          body: JSON.stringify({ captainFocus: next }),
        });
        onSaved?.(next);
        toast.success(t("saved"));
        router.refresh();
      } catch (err) {
        setValue(previous);
        setFocus(previous);
        toastCaptainError(t("saveFailed"), err);
      }
    });
  }

  return (
    <fieldset
      aria-label={t("title")}
      data-testid="captain-account-menu-app-focus"
      className={cn(
        "captain-theme-segmented captain-segmented w-full",
        className,
      )}
      disabled={saving}
    >
      <legend className="sr-only">{t("title")}</legend>
      {options.map((option) => {
        const isActive = value === option.value;
        return (
          <button
            key={option.value}
            type="button"
            data-active={isActive}
            aria-pressed={isActive}
            className="captain-segmented-item captain-focus-ring active:opacity-80"
            disabled={saving}
            onClick={() => void onChange(option.value)}
          >
            <span>{option.label}</span>
          </button>
        );
      })}
    </fieldset>
  );
}
