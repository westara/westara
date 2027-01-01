"use client";

import { useTranslations } from "next-intl";

import { BridgeMarketingPreview } from "@/components/auth/bridge-marketing-preview";
import { MarketingSampleBadge } from "@/components/auth/marketing-sample-badge";
import { CalmHeading } from "@/components/onboarding/calm-onboarding-shell";
import { Button } from "@/components/ui/button";

/**
 * Read-only look at a filled overview, drawn from the fixed marketing figures.
 * Nothing is written, so it never counts as the captain's own data.
 */
export function CalmSampleOverview({
  busy,
  error,
  onExit,
  embedded = false,
}: {
  /** Inside the captain shell, whose page header already names the sample. */
  embedded?: boolean;
  busy: boolean;
  error: string | null;
  onExit: () => void;
}) {
  const t = useTranslations("calmOnboarding.sample");
  return (
    <div data-testid="calm-sample">
      {embedded ? null : <CalmHeading title={t("title")} sub={t("sub")} />}
      <div
        className={
          embedded ? "calm__sample calm__sample--embedded" : "calm__sample"
        }
      >
        <BridgeMarketingPreview density="hero" showSampleBadge={false} />
      </div>
      <div className="calm__sample-actions">
        <MarketingSampleBadge label={t("badge")} ariaLabel={t("title")} />
        {error ? (
          <p role="alert" className="calm__note calm__error">
            {error}
          </p>
        ) : null}
        <Button
          type="button"
          variant="gold"
          className="onboarding-primary-cta captain-touch h-auto min-h-11 max-w-full shrink px-6 py-1 whitespace-normal"
          disabled={busy}
          onClick={onExit}
        >
          {t("exit")}
        </Button>
      </div>
    </div>
  );
}
