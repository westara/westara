"use client";

import {
  useDeploymentContext,
  useOptionalDeploymentRuntime,
} from "@/providers/deployment-provider";

export function useDeployment() {
  const { runtime } = useDeploymentContext();
  return runtime;
}

export function useIsSovereign(): boolean {
  return useDeployment().mode === "sovereign";
}

export function useIsSaaS(): boolean {
  return useDeployment().mode === "saas";
}

/**
 * Westara GbR's imprint, privacy, terms and contract links (§ 312k, § 356a).
 * The GbR runs the hosted app only; on a self-hosted install they would name
 * the wrong operator. An unknown mode keeps them, because the hosted app must
 * always show them.
 */
export function useShowsWestaraLegal(): boolean {
  return useOptionalDeploymentRuntime()?.mode !== "sovereign";
}
