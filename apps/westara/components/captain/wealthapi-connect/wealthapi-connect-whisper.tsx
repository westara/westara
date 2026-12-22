"use client";

import { useEffect, useState } from "react";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export function WealthapiConnectIntegrationsRow() {
  const copy = useWealthapiConnectCopy();
  const [liveCount, setLiveCount] = useState<number | null>(null);
  const [enabled, setEnabled] = useState(false);
  const [labels, setLabels] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() =>
        captainFetchJson<{
          enabled?: boolean;
          liveCount?: number;
          connections?: Array<{ brandLabel?: string; status?: string }>;
        }>(withHouseholdPersonQuery("/api/wealthapi-connect/status")),
      )
      .then((data) => {
        if (cancelled) return;
        setEnabled(Boolean(data.enabled));
        setLiveCount(data.liveCount ?? 0);
        const brands = [
          ...new Set(
            (data.connections ?? [])
              .filter((c) => c.status === "active" || c.status === "error")
              .map((c) => c.brandLabel?.trim() ?? "")
              .filter(Boolean),
          ),
        ];
        setLabels(brands);
      })
      .catch(() => {
        if (cancelled) return;
        setEnabled(false);
        setLiveCount(0);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!enabled && !liveCount) return null;
  const name = labels.join(" · ");

  return (
    <p className="captain-type-meta text-muted-foreground">
      {name ? `${name} · ` : ""}
      {liveCount && liveCount > 0
        ? copy.integrationsConnected
        : copy.integrationsIdle}
    </p>
  );
}
