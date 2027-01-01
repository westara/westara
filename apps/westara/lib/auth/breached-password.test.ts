import { createHash } from "node:crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mode = vi.hoisted(() => ({ sovereign: false }));
vi.mock("@/lib/deployment/mode", () => ({
  isSovereign: () => mode.sovereign,
}));

const log = vi.hoisted(() => ({
  debug: vi.fn(),
  info: vi.fn(),
  warn: vi.fn(),
  error: vi.fn(),
}));
vi.mock("@/lib/logger", () => ({ logger: log }));

import {
  assertPasswordNotBreached,
  breachCountFromRangeBody,
  isBreachCheckDisabled,
  isPasswordBreached,
} from "./breached-password";

// Synthetic test value, not a real user password.
const PASSWORD = "vitest-Harbour-Kite-42";
const SHA1 = createHash("sha1").update(PASSWORD).digest("hex").toUpperCase();
const PREFIX = SHA1.slice(0, 5);
const SUFFIX = SHA1.slice(5);
const OTHER_SUFFIX = "0".repeat(35);
const ENV = {} as Record<string, string | undefined>;

function okBody(lines: string[]) {
  return new Response(lines.join("\r\n"), { status: 200 });
}

beforeEach(() => {
  mode.sovereign = false;
  for (const fn of Object.values(log)) fn.mockClear();
});

describe("isPasswordBreached k-anonymity", () => {
  it("requests only the 5-char prefix with padding and never sends the secret", async () => {
    const fetchImpl = vi.fn(async (_url: string, _init?: RequestInit) =>
      okBody([`${OTHER_SUFFIX}:3`]),
    );
    await isPasswordBreached(PASSWORD, { fetchImpl, env: ENV });

    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const [url, init] = fetchImpl.mock.calls[0] ?? [];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${PREFIX}`);
    expect(String(url).split("/").pop()).toHaveLength(5);

    const headers = new Headers(init?.headers);
    expect(headers.get("Add-Padding")).toBe("true");
    expect(headers.get("User-Agent")).toBe("Westara-PasswordCheck");
    expect(init?.body).toBeUndefined();
    expect(init?.signal).toBeInstanceOf(AbortSignal);

    const sent = JSON.stringify({
      url,
      headers: [...headers.entries()],
      body: init?.body ?? null,
    }).toUpperCase();
    expect(sent).not.toContain(PASSWORD.toUpperCase());
    expect(sent).not.toContain(SHA1);
    expect(sent).not.toContain(SUFFIX);
  });
});

describe("isPasswordBreached matching", () => {
  it("is breached when the suffix is listed with a count above 0 (case-insensitive)", async () => {
    const fetchImpl = vi.fn(async () =>
      okBody([`${OTHER_SUFFIX}:5`, `${SUFFIX.toLowerCase()}:12`]),
    );
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(true);
    await expect(
      assertPasswordNotBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).rejects.toThrow("BREACHED_PASSWORD");
  });

  it("is not breached when the suffix is absent", async () => {
    const fetchImpl = vi.fn(async () => okBody([`${OTHER_SUFFIX}:5`]));
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(false);
    await expect(
      assertPasswordNotBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBeUndefined();
  });

  it("treats a padding entry (count 0) as not breached", async () => {
    const fetchImpl = vi.fn(async () =>
      okBody([`${OTHER_SUFFIX}:5`, `${SUFFIX}:0`]),
    );
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(false);
  });

  it("parses counts and rejects bodies without range lines", () => {
    expect(breachCountFromRangeBody(`${SUFFIX}:7\n`, SUFFIX)).toBe(7);
    expect(breachCountFromRangeBody(`${OTHER_SUFFIX}:7`, SUFFIX)).toBe(0);
    expect(breachCountFromRangeBody("<html>oops</html>", SUFFIX)).toBeNull();
    expect(breachCountFromRangeBody("", SUFFIX)).toBeNull();
  });
});

describe("isPasswordBreached fails open", () => {
  it("returns false on timeout and aborts the request", async () => {
    let seenSignal: AbortSignal | undefined;
    const fetchImpl = vi.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seenSignal = init?.signal ?? undefined;
          init?.signal?.addEventListener("abort", () => {
            const err = new Error("aborted");
            err.name = "AbortError";
            reject(err);
          });
        }),
    );
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV, timeoutMs: 5 }),
    ).resolves.toBe(false);
    expect(seenSignal?.aborted).toBe(true);
    expect(log.warn).toHaveBeenCalledWith("auth.breach_check.unavailable", {
      reason: "timeout",
    });
  });

  it("returns false when fetch rejects", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(false);
    expect(log.warn).toHaveBeenCalledTimes(1);
    expect(log.error).not.toHaveBeenCalled();
  });

  it("returns false on a non-2xx response", async () => {
    const fetchImpl = vi.fn(async () => new Response("busy", { status: 503 }));
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(false);
    expect(log.warn).toHaveBeenCalledWith("auth.breach_check.unavailable", {
      reason: "http_503",
    });
  });

  it("returns false on an unparseable body", async () => {
    const fetchImpl = vi.fn(async () => okBody(["not a range"]));
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(false);
  });

  it("keeps self-hosted offline failures quiet (no warn or error)", async () => {
    mode.sovereign = true;
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("getaddrinfo ENOTFOUND");
    });
    await expect(
      isPasswordBreached(PASSWORD, { fetchImpl, env: ENV }),
    ).resolves.toBe(false);
    expect(log.error).not.toHaveBeenCalled();
    expect(log.warn).not.toHaveBeenCalled();
    expect(log.debug).toHaveBeenCalledTimes(1);
  });

  it("never logs the password, hash, prefix or suffix", async () => {
    const fetchImpl = vi.fn(async () => {
      throw new TypeError("fetch failed");
    });
    await isPasswordBreached(PASSWORD, { fetchImpl, env: ENV });
    const logged = JSON.stringify(log.warn.mock.calls).toUpperCase();
    for (const secret of [PASSWORD.toUpperCase(), SHA1, PREFIX, SUFFIX]) {
      expect(logged).not.toContain(secret);
    }
  });
});

describe("opt-out", () => {
  it.each(["off", "OFF", "false", "0", "disabled"])(
    "HIBP_BREACH_CHECK=%s skips the call",
    async (value) => {
      const fetchImpl = vi.fn(async () => okBody([`${SUFFIX}:99`]));
      await expect(
        isPasswordBreached(PASSWORD, {
          fetchImpl,
          env: { HIBP_BREACH_CHECK: value },
        }),
      ).resolves.toBe(false);
      expect(fetchImpl).not.toHaveBeenCalled();
    },
  );

  it("stays on by default and for other values, also when self-hosted", () => {
    mode.sovereign = true;
    expect(isBreachCheckDisabled({})).toBe(false);
    expect(isBreachCheckDisabled({ HIBP_BREACH_CHECK: "on" })).toBe(false);
  });

  it("does not call the network under Vitest without an injected fetch", async () => {
    const globalFetch = vi.spyOn(globalThis, "fetch");
    await expect(
      isPasswordBreached(PASSWORD, { env: { VITEST: "true" } }),
    ).resolves.toBe(false);
    expect(globalFetch).not.toHaveBeenCalled();
    globalFetch.mockRestore();
  });
});
