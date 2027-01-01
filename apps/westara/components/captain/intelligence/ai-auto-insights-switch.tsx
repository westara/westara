"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { useId, useState } from "react";
import { ProfileToggleSwitch } from "@/components/captain/settings/profile-toggle-switch";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  AI_AUTO_INSIGHTS_HELP_HREF,
  AI_AUTO_INSIGHTS_SETTINGS_PATH,
  autoInsightsOffFromResponse,
  toggleAutoInsightsOptimistic,
} from "@/lib/captain/ai/ai-auto-insights-toggle-shared";
import { useSetAiAutoInsightsOffOptional } from "@/providers/ai-auto-insights-provider";

type AiAutoInsightsSwitchProps = {
  /** Stored objection flag; the switch shows the inverse (on = AI allowed). */
  initialOff: boolean;
};

/**
 * Per-user objection to automatic AI phrasing (GDPR Art. 21). Any member can
 * flip it for themselves; the household Ops switch still wins server-side.
 */
export function AiAutoInsightsSwitch({
  initialOff,
}: AiAutoInsightsSwitchProps) {
  const t = useTranslations("grokHub");
  const { toastCaptainError } = useCaptainErrorToast();
  const [off, setOff] = useState(initialOff);
  const [saving, setSaving] = useState(false);
  const baseId = useId();
  // Mirror the optimistic value (and rollback) into the shared provider so
  // inline NoBuiltInAiHint spots update without a reload (card 364692990).
  const setSharedOff = useSetAiAutoInsightsOffOptional();
  const labelId = `${baseId}-label`;
  const helpId = `${baseId}-help`;

  async function onCheckedChange(checked: boolean) {
    if (saving) return;
    setSaving(true);
    await toggleAutoInsightsOptimistic({
      previousOff: off,
      nextOff: !checked,
      apply: (next: boolean) => {
        setOff(next);
        setSharedOff(next);
      },
      persist: async (next) => {
        const body = await captainFetchJson<unknown>(
          AI_AUTO_INSIGHTS_SETTINGS_PATH,
          {
            method: "PATCH",
            body: JSON.stringify({ autoInsightsOff: next }),
          },
        );
        return autoInsightsOffFromResponse(body, next);
      },
      onError: (err) => toastCaptainError(t("autoInsights.saveFailed"), err),
    });
    setSaving(false);
  }

  return (
    <div
      className="profile-settings-row flex flex-col gap-1"
      data-slot="ai-auto-insights-row"
    >
      <div className="flex min-w-0 items-center justify-between gap-3 sm:gap-6">
        <p
          id={labelId}
          className="min-w-0 flex-1 pr-2 text-[0.9375rem] font-medium leading-snug text-card-foreground sm:text-sm"
        >
          {t("autoInsights.label")}
        </p>
        <ProfileToggleSwitch
          checked={!off}
          disabled={saving}
          ariaLabelledBy={labelId}
          ariaDescribedBy={helpId}
          ariaLabel={t("autoInsights.label")}
          onCheckedChange={(checked) => void onCheckedChange(checked)}
        />
      </div>
      <p
        id={helpId}
        className="captain-type-meta leading-snug text-pretty text-muted-foreground"
      >
        {t("autoInsights.help")}{" "}
        <Link
          href={AI_AUTO_INSIGHTS_HELP_HREF}
          className="profile-settings-link captain-focus-ring rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
        >
          {t("autoInsights.learnMore")}
        </Link>
      </p>
    </div>
  );
}
