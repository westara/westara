import { describe, expect, it, vi } from "vitest";
import { z } from "zod";

import {
  ACCOUNTS_DOMAIN_ERROR_MAP,
  BUDGET_DOMAIN_ERROR_MAP,
  PROFILE_DOMAIN_ERROR_MAP,
} from "@/lib/api/domain-error-catalog-shared";
import { DomainError } from "@/lib/api/domain-error-shared";
import { mapApiError } from "@/lib/api/map-api-error";
import { REQUEST_ID_HEADER } from "@/lib/api/request-id-shared";
import { HouseholdWriteAccessError } from "@/lib/household/write-access";

vi.mock("@/lib/logger", () => ({
  logger: {
    error: vi.fn(),
    warn: vi.fn(),
    info: vi.fn(),
    debug: vi.fn(),
  },
}));

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

vi.mock("@/lib/rate-limit", () => ({
  isRateLimitExceededError: (err: unknown) =>
    Boolean(
      err &&
        typeof err === "object" &&
        "name" in err &&
        (err as { name: string }).name === "RateLimitExceededError",
    ),
}));

describe("mapApiError", () => {
  it("maps rate limit exceeded to 429 with requestId", async () => {
    const err = Object.assign(new Error("Rate limit reached (2 per 1 min)."), {
      name: "RateLimitExceededError",
    });
    const res = mapApiError(err, {
      route: "prices.refresh",
      requestId: "req_rl",
    });
    expect(res.status).toBe(429);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_rl");
    await expect(res.json()).resolves.toMatchObject({
      code: "RATE_LIMITED",
      requestId: "req_rl",
    });
  });

  it("maps catalog domain codes", async () => {
    const res = mapApiError(new DomainError("INVALID_CATEGORY"), {
      route: "budget.rules.create",
      userId: "u1",
      requestId: "req_test_1",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save rule.",
    });
    expect(res.status).toBe(400);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_test_1");
    await expect(res.json()).resolves.toMatchObject({
      code: "INVALID_CATEGORY",
      requestId: "req_test_1",
      error: BUDGET_DOMAIN_ERROR_MAP.INVALID_CATEGORY.message,
    });
  });

  it("maps legacy string code throws via catalog", async () => {
    const res = mapApiError(new Error("INVALID_PAYEE"), {
      route: "budget.rules.create",
      requestId: "req_legacy",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      code: "INVALID_PAYEE",
      requestId: "req_legacy",
    });
  });

  it("maps Zod errors", async () => {
    const parsed = z.object({ n: z.number() }).safeParse({ n: "x" });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const res = mapApiError(parsed.error, {
      route: "budget.rules.create",
      requestId: "req_zod",
    });
    expect(res.status).toBe(400);
    await expect(res.json()).resolves.toMatchObject({
      code: "VALIDATION_ERROR",
      requestId: "req_zod",
    });
  });

  it("maps household write forbidden with requestId body + header", async () => {
    const res = mapApiError(new HouseholdWriteAccessError(), {
      route: "budget.transactions.create",
      requestId: "req_viewer",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
    });
    expect(res.status).toBe(403);
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_viewer");
    await expect(res.json()).resolves.toMatchObject({
      code: "VIEWER_READ_ONLY",
      requestId: "req_viewer",
    });
  });

  it("defaults unknown errors to 500 when fallbackStatus is omitted", async () => {
    const res = mapApiError(new Error("db exploded"), {
      route: "settings.profile.get",
      requestId: "req_profile",
      domainMessages: {},
      fallbackMessage: "Could not load profile.",
    });
    expect(res.status).toBe(500);
    await expect(res.json()).resolves.toMatchObject({
      error: "Could not load profile.",
      code: "INTERNAL",
      requestId: "req_profile",
    });
  });

  it("logs and returns safe 500 for unknown errors", async () => {
    const { logger } = await import("@/lib/logger");
    const { reportException } = await import(
      "@/lib/observability/report-exception"
    );
    const boom = new Error("db exploded");
    const res = mapApiError(boom, {
      route: "budget.transactions.create",
      userId: "u1",
      requestId: "req_500",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not save transaction.",
    });
    expect(res.status).toBe(500);
    expect(logger.error).toHaveBeenCalled();
    expect(reportException).toHaveBeenCalledWith(
      boom,
      expect.objectContaining({
        requestId: "req_500",
        route: "budget.transactions.create",
        userId: "u1",
      }),
    );
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe("req_500");
    await expect(res.json()).resolves.toMatchObject({
      error: "Could not save transaction.",
      code: "INTERNAL",
      requestId: "req_500",
    });
  });

  it("maps uncatalogued DomainError 500 without leaking the code as message", async () => {
    const { logger } = await import("@/lib/logger");
    const err = new DomainError("SPLIT_IDENTITY_MISSING", { httpStatus: 500 });
    const res = mapApiError(err, {
      route: "budget.transactions.split",
      userId: "u1",
      requestId: "req_split_inv",
      domainMessages: BUDGET_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not split booking.",
    });
    expect(res.status).toBe(500);
    expect(logger.error).toHaveBeenCalled();
    await expect(res.json()).resolves.toMatchObject({
      error: "Could not split booking.",
      code: "SPLIT_IDENTITY_MISSING",
      requestId: "req_split_inv",
    });
  });

  it("maps a missing users row to 401 when the route catalog has no entry", async () => {
    const { logger } = await import("@/lib/logger");
    const { reportException } = await import(
      "@/lib/observability/report-exception"
    );
    vi.mocked(logger.error).mockClear();
    vi.mocked(reportException).mockClear();

    const res = mapApiError(new Error("PROFILE_NOT_FOUND"), {
      route: "settings.accounts.list",
      requestId: "req_stale",
      domainMessages: ACCOUNTS_DOMAIN_ERROR_MAP,
      fallbackMessage: "Could not load accounts.",
    });

    expect(res.status).toBe(401);
    expect(logger.error).not.toHaveBeenCalled();
    expect(reportException).not.toHaveBeenCalled();
    await expect(res.json()).resolves.toMatchObject({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
      requestId: "req_stale",
    });
  });

  it("keeps the profile catalog 404 for PROFILE_NOT_FOUND", async () => {
    const res = mapApiError(new Error("PROFILE_NOT_FOUND"), {
      route: "settings.profile.patch",
      requestId: "req_profile",
      domainMessages: PROFILE_DOMAIN_ERROR_MAP,
    });
    expect(res.status).toBe(404);
    await expect(res.json()).resolves.toMatchObject({
      error: "Profile not found.",
      code: "PROFILE_NOT_FOUND",
      requestId: "req_profile",
    });
  });

  it("always mints a requestId when none is provided", async () => {
    const res = mapApiError(new Error("oops"), {
      route: "fleet.rebuild",
      fallbackMessage: "Could not rebuild.",
    });
    const body = (await res.json()) as { requestId?: string };
    expect(body.requestId).toBeTruthy();
    expect(res.headers.get(REQUEST_ID_HEADER)).toBe(body.requestId);
  });
});
