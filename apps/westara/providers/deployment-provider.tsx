"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { fetchDeploymentRuntime } from "@/lib/deployment/runtime-client";
import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";
import type {
  EntitlementSnapshot,
  FeatureKey,
  QuotaKey,
} from "@/lib/entitlements/catalog-shared";
import {
  hasFeatureAccess,
  isWithinQuota,
} from "@/lib/entitlements/catalog-shared";

const AUTH_RUNTIME_POLL_MS = 4_000;
const LIVE_FETCH_HOLD_MS = 10_000;

function isAuthPath(pathname: string | null): boolean {
  if (!pathname) return false;
  return (
    pathname === "/login" ||
    pathname === "/sign-up" ||
    pathname.startsWith("/ops/login")
  );
}

type DeploymentContextValue = {
  runtime: DeploymentRuntime;
  entitlements: EntitlementSnapshot | null;
  setEntitlements: (snapshot: EntitlementSnapshot | null) => void;
  refreshEntitlements: () => Promise<void>;
  refreshRuntime: () => Promise<void>;
  hasFeature: (feature: FeatureKey) => boolean;
  isWithinQuota: (quota: QuotaKey, usage: number) => boolean;
};

const DeploymentContext = createContext<DeploymentContextValue | null>(null);

export function DeploymentProvider({
  runtime: runtimeProp,
  entitlements: initialEntitlements = null,
  children,
}: {
  runtime: DeploymentRuntime;
  entitlements?: EntitlementSnapshot | null;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const [runtime, setRuntime] = useState(runtimeProp);
  const [entitlements, setEntitlements] = useState(initialEntitlements);
  const lastLiveFetchAtRef = useRef(0);

  useEffect(() => {
    if (Date.now() - lastLiveFetchAtRef.current < LIVE_FETCH_HOLD_MS) return;
    setRuntime(runtimeProp);
  }, [runtimeProp]);

  const refreshEntitlements = useCallback(async () => {
    const res = await fetch("/api/entitlements");
    if (!res.ok) return;
    const data = (await res.json()) as {
      entitlements: EntitlementSnapshot | null;
    };
    setEntitlements(data.entitlements);
  }, []);

  const refreshRuntime = useCallback(async () => {
    const next = await fetchDeploymentRuntime();
    if (!next) return;
    lastLiveFetchAtRef.current = Date.now();
    setRuntime(next);
  }, []);

  useEffect(() => {
    if (!isAuthPath(pathname)) return;
    const first = window.setTimeout(() => {
      void refreshRuntime();
    }, 0);
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") void refreshRuntime();
    }, AUTH_RUNTIME_POLL_MS);
    const onVis = () => {
      if (document.visibilityState === "visible") void refreshRuntime();
    };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(id);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [pathname, refreshRuntime]);

  const value = useMemo<DeploymentContextValue>(
    () => ({
      runtime,
      entitlements,
      setEntitlements,
      refreshEntitlements,
      refreshRuntime,
      hasFeature: (feature) => {
        if (entitlements) return hasFeatureAccess(entitlements, feature);
        return runtime.mode !== "saas";
      },
      isWithinQuota: (quota, usage) => {
        if (entitlements) return isWithinQuota(entitlements, quota, usage);
        return runtime.mode !== "saas";
      },
    }),
    [runtime, entitlements, refreshEntitlements, refreshRuntime],
  );

  return (
    <DeploymentContext.Provider value={value}>
      {children}
    </DeploymentContext.Provider>
  );
}

export function useDeploymentContext(): DeploymentContextValue {
  const ctx = useContext(DeploymentContext);
  if (!ctx) {
    throw new Error("useDeploymentContext requires DeploymentProvider");
  }
  return ctx;
}

/** Null when rendered outside DeploymentProvider (unit tests). */
export function useOptionalDeploymentContext(): DeploymentContextValue | null {
  return useContext(DeploymentContext);
}

export function useOptionalDeploymentRuntime(): DeploymentRuntime | null {
  return useContext(DeploymentContext)?.runtime ?? null;
}
