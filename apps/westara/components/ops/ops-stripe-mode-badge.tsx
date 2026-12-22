"use client";

import { useQuery } from "@tanstack/react-query";

import { StatusPill } from "@/components/ops/status-pill";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";

export const OPS_STRIPE_MODE_QUERY_KEY = ["ops-stripe-mode"] as const;

type StripeModeStatus = {
  mode: "live" | "sandbox" | null;
  configured?: boolean;
  secretReady: boolean;
};

export function OpsStripeModeBadge() {
  const query = useQuery({
    queryKey: OPS_STRIPE_MODE_QUERY_KEY,
    queryFn: () =>
      fetchOpsJson<StripeModeStatus>("/api/ops/billing/stripe-mode"),
    staleTime: 15_000,
  });

  const data = query.data;
  if (!data) return null;
  if (data.mode == null || data.configured === false) {
    return (
      <StatusPill status="missing_required" label="Stripe not configured" />
    );
  }

  const mode = data.mode;

  const ready = query.data?.secretReady === true;
  return (
    <StatusPill
      status={mode === "sandbox" ? "test_mode" : "live"}
      label={
        mode === "sandbox"
          ? ready
            ? "Sandbox"
            : "Sandbox keys missing"
          : ready
            ? "Live"
            : "Live keys missing"
      }
    />
  );
}
