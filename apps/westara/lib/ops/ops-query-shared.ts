/** Browser-safe JSON fetch for Ops React Query — one envelope, one error path. */

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";

export async function fetchOpsJson<T>(
  input: string,
  init?: RequestInit,
): Promise<T> {
  return captainFetchJson<T>(input, { ...init, cache: "no-store" });
}

export async function fetchOpsReport<T>(input: string): Promise<{ report: T }> {
  return fetchOpsJson<{ report: T }>(input);
}
