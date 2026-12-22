"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";
import { ProfileToggleSwitch } from "@/components/captain/settings/profile-toggle-switch";
import { useLocalizeCaptainError } from "@/hooks/use-captain-error-toast";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { setCashAutoCategoryClient } from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

type CashAutoCategorySectionProps = {
  enabled: boolean;
  onChanged: (enabled: boolean) => Promise<void> | void;
};

/** Einstellungen: "Abhebungen automatisch als Bargeld ausgegeben buchen". */
export function CashAutoCategorySection({
  enabled,
  onChanged,
}: CashAutoCategorySectionProps) {
  const t = useTranslations("cash");
  const localizeError = useLocalizeCaptainError();
  const [busy, setBusy] = useState(false);
  const category = t("categoryName");

  const toggle = async (next: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      await setCashAutoCategoryClient(next);
      toast.success(t("toast.saved"));
      await onChanged(next);
    } catch (err) {
      if (err instanceof CaptainFetchError && err.code === "SPLIT_DISABLED") {
        toast.error(
          localizeError(err.message, err.code) || t("toast.splitDisabled"),
        );
      } else {
        toast.error(t("toast.error"));
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="flex flex-col gap-2" data-cash-settings>
      <h2 className="bridge-section-label">{t("page.settingsTitle")}</h2>
      <div className="flex items-start justify-between gap-4">
        <div className="flex min-w-0 flex-col gap-1">
          <span id="cash-auto-category-label" className="text-sm">
            {t("settings.autoCategory.label", { category })}
          </span>
          <span className="text-xs text-muted-foreground">
            {t("page.autoHelper")}
          </span>
        </div>
        <span data-cash-auto-category={enabled ? "on" : "off"}>
          <ProfileToggleSwitch
            checked={enabled}
            disabled={busy}
            ariaLabel={t("settings.autoCategory.label", { category })}
            ariaLabelledBy="cash-auto-category-label"
            onCheckedChange={(next) => void toggle(next)}
          />
        </span>
      </div>
    </section>
  );
}
