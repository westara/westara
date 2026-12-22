import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import type {
  StatementLine,
  StatementSleeveView,
} from "@/lib/captain/statements/statement-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

export type { StatementSleeveView };

async function readJson<T>(
  path: string,
  init: RequestInit,
): Promise<{ ok: true; data: T } | { ok: false; error: string }> {
  const result = await captainFetchResult<T>(
    withHouseholdPersonQuery(path),
    init,
  );
  if (!result.ok) return { ok: false, error: result.error };
  return { ok: true, data: result.data };
}

export async function listStatementSleevesClient() {
  return readJson<{ ok: true; sleeves: StatementSleeveView[] }>(
    "/api/fleet/statements",
    { method: "GET" },
  );
}

export async function listStatementLinesClient() {
  return readJson<{ ok: true; lines: StatementLine[] }>(
    "/api/fleet/statements",
    {
      method: "GET",
    },
  );
}

export async function createStatementEntry(body: unknown) {
  return readJson<{ ok: true }>("/api/fleet/statements", {
    method: "POST",
    body: JSON.stringify(body),
  });
}

export async function updateStatementStrategy(id: string, body: unknown) {
  return readJson<{ ok: true; sleeve: StatementSleeveView }>(
    `/api/fleet/statements/strategies/${encodeURIComponent(id)}`,
    { method: "PATCH", body: JSON.stringify(body) },
  );
}

export async function deleteStatementStrategy(id: string) {
  return readJson<{ ok: true }>(
    `/api/fleet/statements/strategies/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
}

export async function deleteStatementStrategyMark(id: string, asOf: string) {
  return readJson<{ ok: true; sleeve: StatementSleeveView }>(
    `/api/fleet/statements/strategies/${encodeURIComponent(id)}?asOf=${encodeURIComponent(asOf)}`,
    {
      method: "DELETE",
    },
  );
}

export async function deleteStatementFund(id: string) {
  return readJson<{ ok: true }>(
    `/api/fleet/statements/funds/${encodeURIComponent(id)}`,
    {
      method: "DELETE",
    },
  );
}

export async function updateStatementFund(id: string, body: unknown) {
  return readJson<{ ok: true }>(
    `/api/fleet/statements/funds/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      body: JSON.stringify(body),
    },
  );
}
