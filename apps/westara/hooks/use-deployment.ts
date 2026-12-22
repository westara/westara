"use client";

import { useDeploymentContext } from "@/providers/deployment-provider";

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
