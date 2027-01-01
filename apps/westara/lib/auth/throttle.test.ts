import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const selectMock = vi.fn();
const insertValuesMock = vi.fn();

vi.mock("server-only", () => ({}));

const executeMock = vi.fn();
const db = {
  select: (fields: unknown) => {
    selectMock(fields);
    return {
      from: () => ({
        where: async () => [{ attempts: attemptCount, n: attemptCount }],
      }),
    };
  },
  insert: () => ({
    values: async (row: unknown) => {
      insertValuesMock(row);
    },
  }),
  execute: async () => executeMock(),
  transaction: (fn: (tx: unknown) => Promise<unknown>) => fn(db),
};
vi.mock("@/lib/db", () => ({
  withOwnerDb: (fn: (tx: unknown) => Promise<unknown>) => fn(db),
}));

let attemptCount = 0;

describe("auth throttle", () => {
  beforeEach(() => {
    attemptCount = 0;
    executeMock.mockReset();
    selectMock.mockReset();
    insertValuesMock.mockReset();
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("selects a count aggregate instead of row ids", async () => {
    const { assertWithinAuthRateLimit } = await import("./throttle");
    await assertWithinAuthRateLimit("login", "a@example.com|1.2.3.4");
    const fields = selectMock.mock.calls[0]?.[0] as Record<string, unknown>;
    expect(Object.keys(fields)).toEqual(["attempts"]);
  });

  it("throws once the email+IP login budget is reached", async () => {
    const { assertWithinAuthRateLimit, AuthRateLimitError } = await import(
      "./throttle"
    );
    attemptCount = 5;
    await expect(
      assertWithinAuthRateLimit("login", "a@example.com|1.2.3.4"),
    ).rejects.toBeInstanceOf(AuthRateLimitError);
  });

  it("caps anonymous MCP discovery at 30 per minute", async () => {
    const { assertWithinAuthRateLimit, AuthRateLimitError } = await import(
      "./throttle"
    );
    attemptCount = 29;
    await expect(
      assertWithinAuthRateLimit("mcp_discovery_ip", "203.0.113.7"),
    ).resolves.toBeUndefined();
    attemptCount = 30;
    await expect(
      assertWithinAuthRateLimit("mcp_discovery_ip", "203.0.113.7"),
    ).rejects.toBeInstanceOf(AuthRateLimitError);
  });

  it("gives the per-account login scope a higher budget", async () => {
    const { assertWithinAuthRateLimit, AuthRateLimitError } = await import(
      "./throttle"
    );
    attemptCount = 19;
    await expect(
      assertWithinAuthRateLimit("login_account", "a@example.com"),
    ).resolves.toBeUndefined();
    attemptCount = 20;
    await expect(
      assertWithinAuthRateLimit("login_account", "a@example.com"),
    ).rejects.toBeInstanceOf(AuthRateLimitError);
  });

  it("consumeAuthAttemptBudget records under budget and refuses over it", async () => {
    const { consumeAuthAttemptBudget } = await import("./throttle");
    attemptCount = 4;
    await expect(
      consumeAuthAttemptBudget("verification_email_send", "a@example.com"),
    ).resolves.toBe(true);
    expect(insertValuesMock).toHaveBeenCalledTimes(1);
    // The lock that keeps many requests at once from passing together.
    expect(executeMock).toHaveBeenCalledTimes(1);

    attemptCount = 5;
    await expect(
      consumeAuthAttemptBudget("verification_email_send", "a@example.com"),
    ).resolves.toBe(false);
    expect(insertValuesMock).toHaveBeenCalledTimes(1);
  });

  it("caps magic-link requests per IP at five in the same window", async () => {
    const { consumeAuthAttemptBudget } = await import("./throttle");
    attemptCount = 5;
    await expect(
      consumeAuthAttemptBudget("magic_link_ip", "203.0.113.4"),
    ).resolves.toBe(false);
    expect(insertValuesMock).not.toHaveBeenCalled();

    attemptCount = 4;
    await expect(
      consumeAuthAttemptBudget("magic_link_ip", "203.0.113.4"),
    ).resolves.toBe(true);
    expect(insertValuesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        metadata: { scope: "magic_link_ip" },
      }),
    );
  });

  it("skips the DB entirely in development", async () => {
    vi.stubEnv("NODE_ENV", "development");
    const { assertWithinAuthRateLimit } = await import("./throttle");
    attemptCount = 999;
    await expect(
      assertWithinAuthRateLimit("login_account", "a@example.com"),
    ).resolves.toBeUndefined();
    expect(selectMock).not.toHaveBeenCalled();
  });
});

describe("throttle key hashing", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keys the IP hash with a secret-derived salt, stable within a window", async () => {
    const { createHash } = await import("node:crypto");
    const { entityKey } = await import("./throttle");
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret-a");
    const first = entityKey("mcp_discovery_ip", "203.0.113.7");
    const second = entityKey("mcp_discovery_ip", "203.0.113.7");
    expect(first).toBe(second);
    const plain = createHash("sha256")
      .update("mcp_discovery_ip:203.0.113.7")
      .digest("hex");
    expect(first).not.toBe(`mcp_discovery_ip:${plain}`);
    expect(first.startsWith("mcp_discovery_ip:")).toBe(true);
    vi.stubEnv("NEXTAUTH_SECRET", "test-secret-b");
    expect(entityKey("mcp_discovery_ip", "203.0.113.7")).not.toBe(first);
  });
});
