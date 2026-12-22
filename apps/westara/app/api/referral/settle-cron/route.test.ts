import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const settleDueReferralRewards = vi.hoisted(() =>
  vi.fn(async () => ({ scanned: 1, due: 1, settled: 1, errors: 0 })),
);

vi.mock("@/lib/captain/referral/referral-reward-settle", () => ({
  settleDueReferralRewards: () => settleDueReferralRewards(),
}));

vi.mock("@/lib/cron/cron-run-handler", () => ({
  runCronJob: async (input: { handler: () => Promise<unknown> }) =>
    input.handler(),
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const withSentryCronMonitor = vi.hoisted(() =>
  vi.fn(
    async (
      _monitor: unknown,
      run: () => Promise<unknown>,
      _options?: { isFailure?: (result: { errors: number }) => boolean },
    ) => run(),
  ),
);

vi.mock("@/lib/observability/report-exception", () => ({
  reportException: vi.fn(),
}));

vi.mock("@/lib/observability/with-sentry-cron-monitor", () => ({
  withSentryCronMonitor,
}));

import { GET, POST } from "./route";

const PATH = "http://localhost/api/referral/settle-cron";

function request(method: "GET" | "POST", authorization?: string) {
  return new Request(PATH, {
    method,
    headers: authorization ? { authorization } : undefined,
  });
}

describe("referral settle cron route", () => {
  const previousSecret = process.env.CRON_SECRET;

  beforeEach(() => {
    settleDueReferralRewards.mockClear();
    withSentryCronMonitor.mockClear();
    process.env.CRON_SECRET = "cron-test-secret";
  });

  afterEach(() => {
    if (previousSecret !== undefined) process.env.CRON_SECRET = previousSecret;
    else delete process.env.CRON_SECRET;
  });

  it("returns 401 without an authorization header", async () => {
    const res = await POST(request("POST"));
    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({
      error: "Unauthorized",
      code: "UNAUTHORIZED",
    });
    expect(settleDueReferralRewards).not.toHaveBeenCalled();
  });

  it("returns 401 with the wrong bearer token", async () => {
    const res = await POST(request("POST", "Bearer wrong"));
    expect(res.status).toBe(401);
    expect(settleDueReferralRewards).not.toHaveBeenCalled();
  });

  it("returns 401 when CRON_SECRET is unset", async () => {
    delete process.env.CRON_SECRET;
    const res = await POST(request("POST", "Bearer cron-test-secret"));
    expect(res.status).toBe(401);
    expect(settleDueReferralRewards).not.toHaveBeenCalled();
  });

  it("GET uses the same guard and handler as POST", async () => {
    const auth = "Bearer cron-test-secret";
    const post = await POST(request("POST", auth));
    const get = await GET(request("GET", auth));
    expect(post.status).toBe(200);
    expect(get.status).toBe(200);
    expect(await post.json()).toEqual({
      ok: true,
      settle: { scanned: 1, due: 1, settled: 1, errors: 0 },
    });
    expect(await get.json()).toEqual({
      ok: true,
      settle: { scanned: 1, due: 1, settled: 1, errors: 0 },
    });
    expect(settleDueReferralRewards).toHaveBeenCalledTimes(2);

    settleDueReferralRewards.mockClear();
    const unauthorizedGet = await GET(request("GET"));
    const unauthorizedPost = await POST(request("POST"));
    expect(unauthorizedGet.status).toBe(401);
    expect(unauthorizedPost.status).toBe(401);
    expect(settleDueReferralRewards).not.toHaveBeenCalled();
  });

  it("runs the settle pass inside the Sentry cron monitor", async () => {
    const res = await POST(request("POST", "Bearer cron-test-secret"));
    expect(res.status).toBe(200);
    expect(withSentryCronMonitor).toHaveBeenCalledTimes(1);
    const [monitor, , options] = withSentryCronMonitor.mock.calls[0] ?? [];
    expect(monitor).toMatchObject({
      slug: "referral-reward-settle",
      cronPath: "/api/referral/settle-cron",
    });
    expect(options?.isFailure?.({ errors: 0 })).toBe(false);
    expect(options?.isFailure?.({ errors: 1 })).toBe(true);
  });

  it("does not open a check-in for an unauthorized call", async () => {
    await POST(request("POST"));
    expect(withSentryCronMonitor).not.toHaveBeenCalled();
  });
});
