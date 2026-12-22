"use client";

import { useEffect, useState } from "react";
import { useEtoroConnectCopy } from "@/hooks/use-etoro-connect-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export function EtoroConnectIntegrationsRow() {
  const copy = useEtoroConnectCopy();
  const [liveCount, setLiveCount] = useState<number | null>(null);
  const [enabled, setEnabled] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void Promise.resolve()
      .then(() =>
        captainFetchJson<{ enabled?: boolean; liveCount?: number }>(
          withHouseholdPersonQuery("/api/etoro-connect/status"),
        ),
      )
      .then((data) => {
        if (cancelled) return;
        setEnabled(Boolean(data.enabled));
        setLiveCount(data.liveCount ?? 0);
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

  return (
    <p className="captain-type-meta text-muted-foreground">
      eToro ·{" "}
      {liveCount && liveCount > 0
        ? copy.integrationsConnected
        : copy.integrationsIdle}
    </p>
  );
}
