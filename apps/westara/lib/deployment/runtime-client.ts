import type { DeploymentRuntime } from "@/lib/deployment/runtime-shared";

/** Fetch live deployment runtime (no-store). Null on network / shape errors. */
export async function fetchDeploymentRuntime(): Promise<DeploymentRuntime | null> {
  try {
    const res = await fetch("/api/deployment/runtime", { cache: "no-store" });
    if (!res.ok) return null;
    const body = (await res.json()) as { runtime?: DeploymentRuntime };
    const runtime = body.runtime;
    if (!runtime || typeof runtime.turnstileEnforced !== "boolean") {
      return null;
    }
    return runtime;
  } catch {
    return null;
  }
}
