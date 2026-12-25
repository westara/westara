import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

vi.mock("@/lib/auth/session", () => ({
  getApiUserId: vi.fn(async () => "user-1"),
}));

vi.mock("@/lib/i18n/resolve-locale", () => ({
  resolveRequestLocale: vi.fn(async () => "de"),
}));

vi.mock("@/lib/captain/import/cash-snapshot", () => ({
  applyCashBalanceSnapshot: vi.fn(),
}));

vi.mock("@/lib/captain/import/import-persist", () => ({
  getLogbookTransactionDedupIndex: vi.fn(),
}));

vi.mock("@/lib/household/write-access", () => ({
  assertCanWriteCaptainData: vi.fn(),
  mapHouseholdWriteError: vi.fn(() => null),
}));

vi.mock("@/lib/logger", () => ({
  logger: { error: vi.fn(), warn: vi.fn(), info: vi.fn(), debug: vi.fn() },
}));

import { applyCashBalanceSnapshot } from "@/lib/captain/import/cash-snapshot";
import { CashSnapshotError } from "@/lib/captain/import/cash-snapshot-errors-shared";

import { POST } from "./route";

function cashRequest(body: Record<string, unknown>): Request {
  return new Request("http://localhost/api/import/cash", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
}

const BODY = {
  accountId: "acct-synth",
  balanceEur: 16.85,
  asOfDate: "2023-08-01",
};

describe("POST /api/import/cash snapshot errors", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("passes requireFullIbanMatch only when the body sets it to true", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockResolvedValue({
      accountId: BODY.accountId,
      balanceEur: BODY.balanceEur,
      asOfDate: BODY.asOfDate,
      message: "ok",
    } as Awaited<ReturnType<typeof applyCashBalanceSnapshot>>);
    await POST(cashRequest({ ...BODY, requireFullIbanMatch: true }));
    await POST(cashRequest({ ...BODY, requireFullIbanMatch: "yes" }));
    await POST(cashRequest(BODY));
    const flags = vi
      .mocked(applyCashBalanceSnapshot)
      .mock.calls.map(([, input]) => input.requireFullIbanMatch);
    expect(flags).toEqual([true, false, false]);
  });

  it("maps ibanNotMatched to 422 with a localized message", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockRejectedValue(
      new CashSnapshotError("ibanNotMatched"),
    );
    const response = await POST(
      cashRequest({ ...BODY, requireFullIbanMatch: true }),
    );
    expect(response.status).toBe(422);
    const json = (await response.json()) as { error: string };
    expect(json.error).toContain("IBAN");
  });

  it("maps staleAsOf to 409 with a machine code and a localized message", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockRejectedValue(
      new CashSnapshotError("staleAsOf"),
    );
    const response = await POST(cashRequest(BODY));
    expect(response.status).toBe(409);
    const json = (await response.json()) as {
      code: string;
      message: string;
      error: string;
    };
    expect(json.code).toBe("staleAsOf");
    expect(json.message).toContain("neuerer Bargeldstand");
    expect(json.error).toBe(json.message);
  });

  it("pin: other snapshot errors stay 422 without the stale code", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockRejectedValue(
      new CashSnapshotError("fxRateMissing"),
    );
    const response = await POST(cashRequest(BODY));
    expect(response.status).toBe(422);
    const json = (await response.json()) as { code?: string; error: string };
    expect(json.code).toBeUndefined();
    expect(json.error).toBeTruthy();
  });

  it("passes force only when the body says force: true", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockResolvedValue({
      accountId: BODY.accountId,
      balanceEur: BODY.balanceEur,
      asOfDate: BODY.asOfDate,
      message: "ok",
    });
    await POST(cashRequest(BODY));
    await POST(cashRequest({ ...BODY, force: "yes" }));
    await POST(cashRequest({ ...BODY, force: true }));
    const forces = vi
      .mocked(applyCashBalanceSnapshot)
      .mock.calls.map(([, input]) => input.force);
    expect(forces).toEqual([false, false, true]);
  });

  it("a negative card balance reaches the snapshot unchanged", async () => {
    vi.mocked(applyCashBalanceSnapshot).mockResolvedValue({
      accountId: BODY.accountId,
      balanceEur: -123.45,
      asOfDate: "2024-12-01",
      message: "ok",
    });
    const response = await POST(
      cashRequest({ ...BODY, balanceEur: -123.45, asOfDate: "2024-12-01" }),
    );
    expect(response.status).toBe(200);
    const [, input] = vi.mocked(applyCashBalanceSnapshot).mock.calls[0] ?? [];
    expect(input?.balanceEur).toBe(-123.45);
    expect(input?.asOfDate).toBe("2024-12-01");
  });
});
