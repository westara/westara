"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Landmark, RefreshCw, Save } from "lucide-react";
import { useState } from "react";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  STARTER_ACCOUNT_NAMES_EN,
  STARTER_SHELL_PRESETS,
  type StarterShellPreset,
  starterSeedIdsForPolicy,
} from "@/lib/onboarding/starter-accounts-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import {
  type PlatformOnboardingSettingsPublic,
  platformOnboardingSettingsEqual,
  STARTER_SHELL_PRESET_COPY,
} from "@/lib/ops/platform-onboarding-settings-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["ops-marketing-onboarding-settings"] as const;

const PRESET_OPTIONS = STARTER_SHELL_PRESETS.map((value) => ({
  value,
  label: STARTER_SHELL_PRESET_COPY[value].label,
  description: STARTER_SHELL_PRESET_COPY[value].description,
}));

const MATCH_FOCUS_OPTIONS = [
  {
    value: "on" as const,
    label: "On",
    description: "Household → cash only · Wealth → depot / BTC",
  },
  {
    value: "off" as const,
    label: "Off",
    description: "Same pack for every focus",
  },
];

function previewLine(preset: StarterShellPreset, matchFocus: boolean): string {
  const unified = starterSeedIdsForPolicy({
    preset,
    matchFocus,
    focus: "unified",
  }).map((id) => STARTER_ACCOUNT_NAMES_EN[id]);
  if (unified.length === 0) return "No shells";
  if (!matchFocus) return unified.join(" · ");
  const household = starterSeedIdsForPolicy({
    preset,
    matchFocus: true,
    focus: "household",
  }).map((id) => STARTER_ACCOUNT_NAMES_EN[id]);
  const portfolio = starterSeedIdsForPolicy({
    preset,
    matchFocus: true,
    focus: "portfolio",
  }).map((id) => STARTER_ACCOUNT_NAMES_EN[id]);
  return `All: ${unified.join(" · ")} · Household: ${household.join(" · ") || "none"} · Wealth: ${portfolio.join(" · ") || "none"}`;
}

/**
 * Marketing Ops — which empty account shells new tenants get at onboarding.
 * Does not delete existing shells.
 */
export function OpsMarketingStarterShellsCard() {
  const queryClient = useQueryClient();
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: async () => {
      const body = await captainFetchJson<{
        settings: PlatformOnboardingSettingsPublic;
      }>("/api/ops/marketing/onboarding-settings");
      if (!body.settings) throw new Error("Invalid settings response");
      return body.settings;
    },
  });

  const [draftPreset, setDraftPreset] = useState<StarterShellPreset | null>(
    null,
  );
  const [draftMatch, setDraftMatch] = useState<boolean | null>(null);
  const [syncedKey, setSyncedKey] = useState<string | null>(null);

  const serverKey = data ? `${data.starterShells}:${data.matchFocus}` : null;
  if (data && serverKey && serverKey !== syncedKey) {
    setSyncedKey(serverKey);
    setDraftPreset(data.starterShells);
    setDraftMatch(data.matchFocus);
  }

  const preset = draftPreset ?? data?.starterShells ?? "off";
  const matchFocus = draftMatch ?? data?.matchFocus ?? true;
  const dirty =
    data != null &&
    !platformOnboardingSettingsEqual(
      { starterShells: preset, matchFocus },
      { starterShells: data.starterShells, matchFocus: data.matchFocus },
    );

  const save = useMutation({
    mutationFn: async () => {
      const body = await captainFetchJson<{
        settings: PlatformOnboardingSettingsPublic;
      }>("/api/ops/marketing/onboarding-settings", {
        method: "PATCH",
        body: JSON.stringify({ starterShells: preset, matchFocus }),
      });
      return body.settings;
    },
    onSuccess: (settings) => {
      void queryClient.setQueryData(QUERY_KEY, settings);
      setSyncedKey(`${settings.starterShells}:${settings.matchFocus}`);
      setDraftPreset(settings.starterShells);
      setDraftMatch(settings.matchFocus);
      toast.success("Starter accounts policy saved");
    },
    onError: (err) => {
      toast.error(err instanceof Error ? err.message : "Could not save");
    },
  });

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Landmark className="size-4 text-[var(--ops-muted)]" />
              Starter accounts
            </CardTitle>
            <CardDescription className="max-w-2xl text-sm leading-relaxed">
              Empty manual shells created when a captain finishes preferences.
              Off leaves Accounts empty so Getting started “Set up accounts”
              stays open. Existing tenants are not changed; reopen wizard only
              fills missing slots for the current policy.
            </CardDescription>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw
              className={cn("size-3.5", isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        </div>
      </CardHeader>
      <CardContent className="space-y-4">
        {error ? (
          <OpsErrorCard
            title="Could not load starter account policy"
            message={error.message}
            onRetry={() => void refetch()}
            retrying={isFetching}
          />
        ) : null}

        {isLoading && !data ? (
          <p className="text-sm text-[var(--ops-muted)]">Loading…</p>
        ) : (
          <>
            <div className="space-y-2">
              <Label>Preset</Label>
              <SegmentedControl
                aria-label="Starter account preset"
                value={preset}
                onChange={setDraftPreset}
                disabled={save.isPending}
                options={PRESET_OPTIONS}
              />
            </div>

            <div className="space-y-2">
              <Label>Match captain focus</Label>
              <SegmentedControl
                aria-label="Match starter accounts to captain focus"
                value={matchFocus ? "on" : "off"}
                onChange={(next) => setDraftMatch(next === "on")}
                disabled={save.isPending || preset === "off"}
                options={MATCH_FOCUS_OPTIONS}
              />
            </div>

            <p className="text-xs leading-relaxed text-[var(--ops-muted)]">
              {previewLine(preset, matchFocus && preset !== "off")}
            </p>

            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                disabled={!dirty || save.isPending}
                onClick={() => save.mutate()}
              >
                <Save className="size-3.5" aria-hidden />
                {save.isPending ? "Saving…" : "Save"}
              </Button>
              {data?.updatedAt ? (
                <span className="text-xs text-[var(--ops-muted)]">
                  Last updated {formatOpsWhen(data.updatedAt)}
                  {data.source === "defaults" ? " · code defaults" : ""}
                </span>
              ) : (
                <span className="text-xs text-[var(--ops-muted)]">
                  Using code default (off) until saved
                </span>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
