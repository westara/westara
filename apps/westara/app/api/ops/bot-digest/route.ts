import { isSaaS } from "@/lib/deployment/mode";
import {
  buildBotDigest,
  consumeBotDigestBudget,
  recordBotDigestRead,
} from "@/lib/ops/bot-digest";
import {
  BOT_DIGEST_RL_SECRET_ENV,
  BOT_DIGEST_TOKEN_ENV,
  botDigestClientKey,
  findBotDigestPrivacyLeaks,
  verifyBotDigestToken,
} from "@/lib/ops/bot-digest-shared";
import { getClientIp } from "@/lib/request-ip";

export const dynamic = "force-dynamic";

const NO_STORE = {
  "Cache-Control": "no-store",
  "X-Robots-Tag": "noindex, nofollow",
};

function json(body: unknown, status: number, extra?: Record<string, string>) {
  return Response.json(body, { status, headers: { ...NO_STORE, ...extra } });
}

/**
 * Read-only, aggregate-only Ops digest for internal bots (L-33: no PII).
 * Feature is off (404) unless OPS_BOT_DIGEST_TOKEN_SHA256 and
 * OPS_BOT_DIGEST_RL_SECRET (≥32 chars, HMAC key for the rate-limit key) are set.
 */
export async function GET(request: Request) {
  const expected = process.env[BOT_DIGEST_TOKEN_ENV]?.trim();
  if (!isSaaS() || !expected) {
    return json({ error: "Not found", code: "NOT_FOUND" }, 404);
  }

  const clientKey = botDigestClientKey(
    getClientIp(request.headers),
    process.env[BOT_DIGEST_RL_SECRET_ENV],
  );
  if (!clientKey) {
    return json({ error: "Not found", code: "NOT_FOUND" }, 404);
  }

  try {
    if (!(await consumeBotDigestBudget(clientKey))) {
      await recordBotDigestRead(clientKey, "rate_limited");
      return json({ error: "Too many requests", code: "RATE_LIMITED" }, 429, {
        "Retry-After": "3600",
      });
    }

    if (!verifyBotDigestToken(request.headers.get("authorization"), expected)) {
      await recordBotDigestRead(clientKey, "unauthorized");
      return json({ error: "Unauthorized", code: "UNAUTHORIZED" }, 401);
    }

    const digest = await buildBotDigest();
    const leaks = findBotDigestPrivacyLeaks(digest);
    if (leaks.length > 0) {
      // Paths only, never values.
      console.error("[api/ops/bot-digest] privacy guard", leaks);
      return json(
        { error: "Could not load bot digest", code: "PRIVACY_GUARD" },
        500,
      );
    }
    await recordBotDigestRead(clientKey, "ok");
    return json({ digest }, 200);
  } catch (err) {
    console.error(
      "[api/ops/bot-digest]",
      err instanceof Error ? err.name : "error",
    );
    return json({ error: "Could not load bot digest", code: "INTERNAL" }, 500);
  }
}
