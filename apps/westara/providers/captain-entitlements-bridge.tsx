"use client";

import { useEffect } from "react";
import { useEntitlements } from "@/hooks/use-entitlements";
import type { EntitlementSnapshot } from "@/lib/entitlements/catalog-shared";

/** Hydrates client entitlement state from the authenticated captain layout. */
export function CaptainEntitlementsBridge({
  entitlements,
}: {
  entitlements: EntitlementSnapshot | null;
}) {
  const { setEntitlements } = useEntitlements();

  useEffect(() => {
    setEntitlements(entitlements);
  }, [entitlements, setEntitlements]);

  return null;
}
