"use client";

/**
 * Calm callout when Radar Watchlist / War Room Grok path is not live.
 * Scan tab does not use this — local momentum only.
 */

import Link from "next/link";

import { Button } from "@/components/ui/button";
import type { RadarXaiConnectionStatus } from "@/lib/captain/ai/stock-intelligence-status-shared";
import {
  radarXaiBadgeTone,
  resolveRadarXaiBadgeKind,
} from "@/lib/captain/ai/stock-intelligence-status-shared";
import { resolveGrokConnectionPath } from "@/lib/captain/integrations/grok-connection-path-shared";
import { cn } from "@/lib/utils";

export type RadarGrokPathCalloutCopy = {
  title: string;
  planBody: string;
  setupBody: string;
  hubLabel: string;
  plansLabel: string;
};

type RadarGrokPathCalloutProps = {
  xaiStatus: RadarXaiConnectionStatus;
  copy: RadarGrokPathCalloutCopy;
  className?: string;
};

export function RadarGrokPathCallout({
  xaiStatus,
  copy,
  className,
}: RadarGrokPathCalloutProps) {
  const path = resolveGrokConnectionPath(xaiStatus);
  if (path.live) return null;

  const tone = radarXaiBadgeTone(resolveRadarXaiBadgeKind(xaiStatus));
  const body = path.kind === "included_setup" ? copy.setupBody : copy.planBody;

  return (
    <div
      role="status"
      className={cn(
        "rounded-xl border px-4 py-3",
        tone === "warn"
          ? "border-amber-500/25 bg-amber-500/5"
          : "border-border/60 bg-muted/15",
        className,
      )}
    >
      <p className="text-sm font-medium text-foreground">{copy.title}</p>
      <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
        {body}
      </p>
      <div className="mt-2.5 flex flex-wrap gap-2">
        {path.kind === "plan_required" ? (
          <Button
            variant="gold"
            type="button"
            size="sm"
            className="captain-touch h-9 gap-1.5 text-xs captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
            render={<Link href="/settings/billing?plan=solo&source=ai_gate" />}
          >
            {copy.plansLabel}
          </Button>
        ) : (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="captain-touch h-9 gap-1.5 border-border/70 text-xs"
            render={<Link href="/settings/integrations#intelligence" />}
          >
            {copy.hubLabel}
          </Button>
        )}
      </div>
    </div>
  );
}
