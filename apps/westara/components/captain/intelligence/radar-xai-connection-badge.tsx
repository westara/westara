"use client";

/**
 * Calm connection badge for Radar War Room + watchlist scan sheets.
 * Labels live key paths vs setup/plan gaps — never a vague "demo" for missing config.
 * Uses CaptainStatusPill so light + dark stay legible (no pale gold-on-cream).
 */

import { CaptainStatusPill } from "@/components/captain/status-pill";
import { useWarRoomCopy } from "@/hooks/use-war-room-copy";
import {
  type RadarXaiConnectionStatus,
  radarXaiStatusPillTone,
  resolveRadarXaiBadgeKind,
} from "@/lib/captain/ai/stock-intelligence-status-shared";
import { cn } from "@/lib/utils";

type RadarXaiConnectionBadgeProps = {
  xaiStatus: RadarXaiConnectionStatus;
  className?: string;
};

export function RadarXaiConnectionBadge({
  xaiStatus,
  className,
}: RadarXaiConnectionBadgeProps) {
  const copy = useWarRoomCopy();
  const kind = resolveRadarXaiBadgeKind(xaiStatus);
  const label = copy.connectionBadgeLabel(kind);

  return (
    <CaptainStatusPill
      tone={radarXaiStatusPillTone(kind)}
      label={label}
      title={label}
      className={className}
    />
  );
}

export function RadarXaiConnectionHint({
  xaiStatus,
  className,
}: RadarXaiConnectionBadgeProps) {
  const copy = useWarRoomCopy();
  const kind = resolveRadarXaiBadgeKind(xaiStatus);
  const hint = copy.connectionHint(kind);
  if (!hint) return null;

  return (
    <p className={cn("captain-type-meta text-muted-foreground", className)}>
      {hint}{" "}
      <a
        href="/settings/integrations#intelligence"
        className="font-medium text-foreground underline-offset-2 hover:underline"
      >
        {copy.grokHub}
      </a>
    </p>
  );
}
