"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { AiAutoInsightsSwitch } from "@/components/captain/intelligence/ai-auto-insights-switch";
import { NoBuiltInAiNotice } from "@/components/captain/intelligence/no-built-in-ai-notice";
import {
  ProfileSettingsGroup,
  ProfileSettingsRow,
} from "@/components/captain/profile-section-card";
import { CaptainStatusDot } from "@/components/captain/status-pill";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useIntegrationsCopy } from "@/hooks/use-integrations-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type GrokPathKind,
  resolveGrokConnectionPath,
} from "@/lib/captain/integrations/grok-connection-path-shared";
import type { XaiIntegrationStatus } from "@/lib/captain/integrations/xai-integration-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

function pathTone(kind: GrokPathKind): "ok" | "warn" | "idle" {
  if (kind === "live_platform" || kind === "live_byok") return "ok";
  if (kind === "included_setup" || kind === "plan_required") return "warn";
  return "idle";
}

type IntelligenceIntegrationStatusProps = {
  initial: XaiIntegrationStatus;
};

/**
 * Platform Grok status. BYOK is not offered; legacy personal keys can be removed.
 */
export function IntelligenceIntegrationStatus({
  initial,
}: IntelligenceIntegrationStatusProps) {
  const copy = useIntegrationsCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [status, setStatus] = useState(initial);
  const [removing, setRemoving] = useState(false);

  const path = resolveGrokConnectionPath(status);
  const platformLabel = copy.platformStatusLabel(path.kind);
  const whoPays =
    path.whoPays === "platform"
      ? copy.intelligence.whoPaysPlatform
      : path.whoPays === "customer"
        ? copy.intelligence.whoPaysCustomer
        : copy.intelligence.whoPaysNone;

  async function removeLegacyByok() {
    await withBusy(setRemoving, async () => {
      try {
        const data = await captainFetchJson<{
          status?: XaiIntegrationStatus;
        }>("/api/settings/integrations/xai", {
          method: "PATCH",
          body: JSON.stringify({ apiKey: null }),
        });
        if (data.status) setStatus(data.status);
        toast.success(copy.intelligence.byokRemoved);
      } catch (err) {
        toastCaptainError(copy.intelligence.byokRemoveFailed, err);
      }
    });
  }

  return (
    <section id="intelligence" className="scroll-mt-28">
      <ProfileSettingsGroup
        id="intelligence-grok"
        title={copy.intelligence.grokTitle}
        hint={copy.intelligence.hint}
        hintAria={copy.intelligence.hint}
      >
        <ProfileSettingsRow
          label={copy.intelligence.platformLabel}
          description={whoPays}
        >
          {path.kind === "plan_required" ? (
            <Link
              href={`${SETTINGS_BILLING_PATH}?plan=solo&source=grok_hub`}
              className="profile-settings-link captain-touch captain-focus-ring captain-type-meta rounded-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
            >
              {copy.intelligence.viewPlans}
            </Link>
          ) : (
            <span className="inline-flex max-w-full items-center justify-end gap-2 text-right text-sm font-medium leading-snug text-foreground">
              <CaptainStatusDot
                tone={pathTone(path.kind)}
                className="shrink-0"
              />
              {platformLabel}
            </span>
          )}
        </ProfileSettingsRow>

        {status.hasUserApiKey && status.apiKeyMasked ? (
          <ProfileSettingsRow
            label={copy.intelligence.byokLegacyLabel}
            description={status.apiKeyMasked}
          >
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="captain-button-outline captain-touch h-9"
              disabled={removing}
              onClick={() => void removeLegacyByok()}
            >
              {removing ? (
                <Loader2 className="mr-2 size-3.5 animate-spin" aria-hidden />
              ) : null}
              {copy.intelligence.byokRemove}
            </Button>
          </ProfileSettingsRow>
        ) : null}

        {path.kind === "plan_required" ? (
          <div className="px-4 py-3">
            <NoBuiltInAiNotice source="free" />
          </div>
        ) : null}

        <AiAutoInsightsSwitch initialOff={status.autoInsightsOff === true} />

        {path.kind !== "plan_required" && status.autoInsightsOff === true ? (
          <div className="px-4 pb-3">
            <NoBuiltInAiNotice source="no_ai" />
          </div>
        ) : null}
      </ProfileSettingsGroup>
    </section>
  );
}
