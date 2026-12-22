import {
  type ParsedTradingViewPayload,
  parseTradingViewPayload,
  TRADINGVIEW_MAX_BODY_BYTES,
  tradingViewBodyTooLarge,
  tradingViewContentKind,
} from "@/lib/captain/tradingview/tradingview-payload-shared";
import {
  TRADINGVIEW_IP_BURST,
  TRADINGVIEW_IP_LIMIT,
  TRADINGVIEW_TOKEN_BURST,
  TRADINGVIEW_TOKEN_LIMIT,
  type TradingViewRateLimiter,
} from "@/lib/captain/tradingview/tradingview-rate-limit-shared";
import { isPlausibleTradingViewToken } from "@/lib/captain/tradingview/tradingview-token-shared";

export type TradingViewTokenRecord = {
  tokenId: string;
  userId: string;
  householdId: string | null;
  tokenHash: string;
  revoked: boolean;
};

export type TradingViewPersistInput = {
  userId: string;
  householdId: string | null;
  tokenId: string;
  parsed: ParsedTradingViewPayload;
};

export type TradingViewWebhookDeps = {
  clientIp: (request: Request) => string | null;
  rateLimit: TradingViewRateLimiter;
  lookupToken: (token: string) => Promise<TradingViewTokenRecord | null>;
  persist: (input: TradingViewPersistInput) => Promise<void>;
};

/**
 * Public webhook contract. Size and content type fail before storage.
 * The per-token limit runs only after the token is accepted.
 */
export async function handleTradingViewWebhook(
  request: Request,
  token: string,
  deps: TradingViewWebhookDeps,
): Promise<Response> {
  if (tradingViewBodyTooLarge(request.headers.get("content-length"))) {
    return json({ ok: false }, 413);
  }

  const contentKind = tradingViewContentKind(
    request.headers.get("content-type"),
  );
  if (!contentKind) return json({ ok: false }, 415);

  // A known address is limited before the token lookup. An unknown address
  // is not folded into one shared bucket. Live tokens are not charged here,
  // so one TradingView egress address cannot drop another captain's alert.
  const ip = deps.clientIp(request);
  if (ip) {
    const ipLimit = await deps.rateLimit.consume(
      `ip:${ip}`,
      TRADINGVIEW_IP_LIMIT,
      TRADINGVIEW_IP_BURST,
    );
    if (!ipLimit.ok) return tooMany(ipLimit.retryAfterSec);
  }

  const body = await readCappedBody(request);
  if (body === "too_large") return json({ ok: false }, 413);

  if (!isPlausibleTradingViewToken(token)) return json({ ok: false }, 404);

  const record = await deps.lookupToken(token);
  if (!record || record.revoked) return json({ ok: false }, 404);

  const tokenLimit = await deps.rateLimit.consume(
    `token:${record.tokenHash}`,
    TRADINGVIEW_TOKEN_LIMIT,
    TRADINGVIEW_TOKEN_BURST,
  );
  if (!tokenLimit.ok) return tooMany(tokenLimit.retryAfterSec);

  const raw = new TextDecoder("utf-8", { fatal: false }).decode(body);
  const parsed = parseTradingViewPayload(contentKind, raw);
  if (parsed.reject) return json({ ok: false }, 400);

  await deps.persist({
    userId: record.userId,
    householdId: record.householdId,
    tokenId: record.tokenId,
    parsed,
  });
  return json({ ok: true }, 200);
}

function tooMany(retryAfterSec: number): Response {
  return json({ ok: false }, 429, { "retry-after": String(retryAfterSec) });
}

function json(
  body: { ok: boolean },
  status: number,
  extra?: Record<string, string>,
): Response {
  const headers = new Headers({ "content-type": "application/json", ...extra });
  return new Response(JSON.stringify(body), { status, headers });
}

async function readCappedBody(
  request: Request,
): Promise<Uint8Array | "too_large"> {
  if (!request.body) return new Uint8Array();
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (!value) continue;
    total += value.byteLength;
    if (total > TRADINGVIEW_MAX_BODY_BYTES) {
      await reader.cancel();
      return "too_large";
    }
    chunks.push(value);
  }
  const out = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out;
}
