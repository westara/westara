import { describe, expect, it } from "vitest";

import { TRADINGVIEW_MAX_BODY_BYTES } from "@/lib/captain/tradingview/tradingview-payload-shared";
import {
  createTradingViewRateLimiter,
  TRADINGVIEW_TOKEN_BURST,
  TRADINGVIEW_TOKEN_LIMIT,
} from "@/lib/captain/tradingview/tradingview-rate-limit-shared";
import { generateTradingViewToken } from "@/lib/captain/tradingview/tradingview-token-shared";
import {
  handleTradingViewWebhook,
  type TradingViewPersistInput,
  type TradingViewTokenRecord,
  type TradingViewWebhookDeps,
} from "@/lib/captain/tradingview/tradingview-webhook-handler";

const TOKEN = generateTradingViewToken();

function activeRecord(): TradingViewTokenRecord {
  return {
    tokenId: "token-1",
    userId: "user-1",
    householdId: "household-1",
    tokenHash: "ab".repeat(32),
    revoked: false,
  };
}

function harness(overrides?: Partial<TradingViewWebhookDeps>) {
  const persisted: TradingViewPersistInput[] = [];
  const deps: TradingViewWebhookDeps = {
    clientIp: () => "203.0.113.8",
    rateLimit: createTradingViewRateLimiter({ now: () => 1_700_000_000_000 }),
    lookupToken: async () => activeRecord(),
    persist: async (input) => {
      persisted.push(input);
    },
    ...overrides,
  };
  return { deps, persisted };
}

function post(
  body: string,
  contentType: string,
  deps: TradingViewWebhookDeps,
  token = TOKEN,
) {
  const request = new Request(
    "https://app.westara.io/api/webhooks/tradingview/token",
    {
      method: "POST",
      headers: { "content-type": contentType },
      body,
    },
  );
  return handleTradingViewWebhook(request, token, deps);
}

describe("TradingView webhook endpoint", () => {
  it("stores a valid JSON alert", async () => {
    const { deps, persisted } = harness();
    const started = performance.now();
    const response = await post(
      JSON.stringify({ ticker: "AAPL", action: "buy", price: 190.5 }),
      "application/json",
      deps,
    );
    expect(performance.now() - started).toBeLessThan(250);
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
    expect(persisted).toHaveLength(1);
    expect(persisted[0]?.parsed.symbol).toBe("AAPL");
    expect(persisted[0]?.parsed.parseError).toBe(false);
    expect(persisted[0]?.userId).toBe("user-1");
  });

  it("stores plain text", async () => {
    const { deps, persisted } = harness();
    const response = await post("ticker=MSFT action=buy", "text/plain", deps);
    expect(response.status).toBe(200);
    expect(persisted[0]?.parsed.symbol).toBe("MSFT");
    expect(persisted[0]?.parsed.contentKind).toBe("text");
  });

  it("stores malformed JSON as text instead of failing the alert", async () => {
    const { deps, persisted } = harness();
    const response = await post("{nope", "application/json", deps);
    expect(response.status).toBe(200);
    expect(persisted[0]?.parsed.parseError).toBe(true);
    expect(persisted[0]?.parsed.raw).toBe("{nope");
  });

  it("rejects an oversized body before storage", async () => {
    const { deps, persisted } = harness();
    const response = await post(
      "x".repeat(TRADINGVIEW_MAX_BODY_BYTES + 1),
      "text/plain",
      deps,
    );
    expect(response.status).toBe(413);
    expect(persisted).toHaveLength(0);
  });

  it("rejects a content type TradingView did not declare", async () => {
    const { deps, persisted } = harness();
    const response = await post("hello", "text/html", deps);
    expect(response.status).toBe(415);
    expect(persisted).toHaveLength(0);
  });

  it("rejects a deeply nested JSON body without storing it", async () => {
    const { deps, persisted } = harness();
    let body = "1";
    for (let depth = 0; depth < 12; depth += 1) body = `{"a":${body}}`;
    const response = await post(body, "application/json", deps);
    expect(response.status).toBe(400);
    expect(persisted).toHaveLength(0);
  });

  it("limits a known address before it looks up the token", async () => {
    let lookedUp = false;
    const { deps, persisted } = harness({
      clientIp: () => "203.0.113.9",
      rateLimit: {
        consume(key) {
          if (key.startsWith("ip:")) return { ok: false, retryAfterSec: 3 };
          return { ok: true };
        },
      },
      lookupToken: async () => {
        lookedUp = true;
        return activeRecord();
      },
    });
    const response = await post("{}", "application/json", deps);
    expect(response.status).toBe(429);
    expect(response.headers.get("retry-after")).toBe("3");
    expect(lookedUp).toBe(false);
    expect(persisted).toHaveLength(0);
  });

  it("does not share one bucket when the address is unknown", async () => {
    const keys: string[] = [];
    const { deps } = harness({
      clientIp: () => null,
      rateLimit: {
        consume(key) {
          keys.push(key);
          return { ok: true };
        },
      },
    });
    const response = await post("{}", "application/json", deps, "short");
    expect(response.status).toBe(404);
    expect(keys).toEqual([]);
  });

  it("hides a missing token", async () => {
    const { deps, persisted } = harness({
      lookupToken: async () => null,
    });
    const response = await post("{}", "application/json", deps);
    expect(response.status).toBe(404);
    expect(persisted).toHaveLength(0);
  });

  it("hides a revoked token the same way", async () => {
    const { deps, persisted } = harness({
      lookupToken: async () => ({ ...activeRecord(), revoked: true }),
    });
    const response = await post("{}", "application/json", deps);
    expect(response.status).toBe(404);
    expect(persisted).toHaveLength(0);
  });

  it("returns 429 once the token is over the limit and does not store", async () => {
    const { deps, persisted } = harness();
    const room = TRADINGVIEW_TOKEN_LIMIT + TRADINGVIEW_TOKEN_BURST;
    for (let count = 0; count < room; count += 1) {
      const response = await post("{}", "application/json", deps);
      expect(response.status).toBe(200);
    }
    const blocked = await post("{}", "application/json", deps);
    expect(blocked.status).toBe(429);
    expect(blocked.headers.get("retry-after")).toMatch(/^[1-9]\d*$/);
    expect(persisted).toHaveLength(room);
  });
});
