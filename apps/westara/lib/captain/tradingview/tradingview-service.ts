import "server-only";

import { and, asc, desc, eq, isNull, sql } from "drizzle-orm";
import { pickTradingViewHoldingMatch } from "@/lib/captain/tradingview/tradingview-match-shared";
import {
  normalizeTradingViewSymbol,
  TRADINGVIEW_RETENTION_DAYS,
  TRADINGVIEW_SIGNAL_CAP,
} from "@/lib/captain/tradingview/tradingview-payload-shared";
import {
  nextTradingViewFixedWindow,
  TRADINGVIEW_RATE_WINDOW_MS,
  TRADINGVIEW_TOKEN_BURST,
  TRADINGVIEW_TOKEN_LIMIT,
  type TradingViewRateDecision,
  type TradingViewRateLimiter,
  tradingViewWebhookLimiter,
} from "@/lib/captain/tradingview/tradingview-rate-limit-shared";
import {
  generateTradingViewToken,
  hashTradingViewToken,
  tradingViewTokenHint,
  tradingViewWebhookUrl,
} from "@/lib/captain/tradingview/tradingview-token-shared";
import type {
  TradingViewSignalDetail,
  TradingViewSignalListItem,
  TradingViewWebhookIssued,
  TradingViewWebhookStatus,
} from "@/lib/captain/tradingview/tradingview-types-shared";
import {
  handleTradingViewWebhook,
  type TradingViewPersistInput,
  type TradingViewTokenRecord,
} from "@/lib/captain/tradingview/tradingview-webhook-handler";
import { withServiceDb, withServiceDbTransaction, withUserDb } from "@/lib/db";
import { auditLog, holdings } from "@/lib/db/domain-schema";
import {
  tradingviewSignals,
  tradingviewWebhookTokens,
} from "@/lib/db/tradingview-schema";
import { getHouseholdForDataScope } from "@/lib/entitlements/household";
import { logger } from "@/lib/logger";
import { getClientIp } from "@/lib/request-ip";

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * TradingView alerts are notes. This module stores them and may link a
 * holding id. It does not change quantities, cash, or orders.
 */

export async function receiveTradingViewWebhook(
  request: Request,
  token: string,
): Promise<Response> {
  try {
    const response = await handleTradingViewWebhook(request, token, {
      clientIp: (incoming) => getClientIp(incoming.headers),
      rateLimit: webhookRateLimit(),
      lookupToken: lookupTradingViewToken,
      persist: persistTradingViewSignal,
    });
    if (response.status !== 200) {
      logger.info("tradingview.webhook.rejected", { status: response.status });
    }
    return response;
  } catch (error) {
    if (
      error instanceof TradingViewPayloadRejected ||
      isStoredPayloadRejected(error)
    ) {
      return Response.json({ ok: false }, { status: 400 });
    }
    logger.error("tradingview.webhook.failed", {
      name: error instanceof Error ? error.name : "Error",
    });
    return Response.json({ ok: false }, { status: 500 });
  }
}

export async function issueTradingViewWebhook(
  userId: string,
  origin: string,
): Promise<TradingViewWebhookIssued> {
  const household = await getHouseholdForDataScope(userId);
  const issued = await withUserDb(userId, (db) =>
    db.transaction(async (tx) => {
      await tx
        .update(tradingviewWebhookTokens)
        .set({ revokedAt: new Date() })
        .where(
          and(
            eq(tradingviewWebhookTokens.userId, userId),
            isNull(tradingviewWebhookTokens.revokedAt),
          ),
        );
      const token = generateTradingViewToken();
      const hint = tradingViewTokenHint(token);
      const [row] = await tx
        .insert(tradingviewWebhookTokens)
        .values({
          userId,
          householdId: household?.id ?? null,
          tokenHash: hashTradingViewToken(token),
          tokenHint: hint,
        })
        .returning({ createdAt: tradingviewWebhookTokens.createdAt });
      return {
        url: tradingViewWebhookUrl(origin, token),
        hint,
        createdAt: row?.createdAt ?? new Date(),
      };
    }),
  );
  return {
    active: true,
    url: issued.url,
    hint: issued.hint,
    createdAt: iso(issued.createdAt) ?? new Date().toISOString(),
  };
}

export async function revokeTradingViewWebhook(
  userId: string,
): Promise<TradingViewWebhookStatus> {
  await withUserDb(userId, (db) =>
    db
      .update(tradingviewWebhookTokens)
      .set({ revokedAt: new Date() })
      .where(
        and(
          eq(tradingviewWebhookTokens.userId, userId),
          isNull(tradingviewWebhookTokens.revokedAt),
        ),
      ),
  );
  return { active: false, hint: null, createdAt: null, lastUsedAt: null };
}

export async function getTradingViewWebhookStatus(
  userId: string,
): Promise<TradingViewWebhookStatus> {
  const [row] = await withUserDb(userId, (db) =>
    db
      .select({
        hint: tradingviewWebhookTokens.tokenHint,
        createdAt: tradingviewWebhookTokens.createdAt,
        lastUsedAt: tradingviewWebhookTokens.lastUsedAt,
      })
      .from(tradingviewWebhookTokens)
      .where(
        and(
          eq(tradingviewWebhookTokens.userId, userId),
          isNull(tradingviewWebhookTokens.revokedAt),
        ),
      )
      .limit(1),
  );
  if (!row) {
    return { active: false, hint: null, createdAt: null, lastUsedAt: null };
  }
  return {
    active: true,
    hint: row.hint,
    createdAt: iso(row.createdAt),
    lastUsedAt: iso(row.lastUsedAt),
  };
}

export async function listTradingViewSignals(
  userId: string,
  filter: { symbol?: string; holdingId?: string; limit?: number },
): Promise<TradingViewSignalListItem[]> {
  const limit = Math.min(50, Math.max(1, filter.limit ?? 50));
  const symbol = filter.symbol
    ? normalizeTradingViewSymbol(filter.symbol)
    : null;
  if (filter.symbol && !symbol) return [];

  const filters = [
    eq(tradingviewSignals.userId, userId),
    isNull(tradingviewSignals.archivedAt),
  ];
  if (symbol) filters.push(eq(tradingviewSignals.symbol, symbol));
  if (filter.holdingId) {
    filters.push(eq(tradingviewSignals.holdingId, filter.holdingId));
  }

  const rows = await withUserDb(userId, (db) =>
    db
      .select({
        id: tradingviewSignals.id,
        receivedAt: tradingviewSignals.receivedAt,
        symbol: tradingviewSignals.symbol,
        action: tradingviewSignals.action,
        price: tradingviewSignals.price,
        message: tradingviewSignals.message,
        parseError: tradingviewSignals.parseError,
        holdingId: tradingviewSignals.holdingId,
        accountId: tradingviewSignals.accountId,
        eventAt: tradingviewSignals.eventAt,
      })
      .from(tradingviewSignals)
      .where(and(...filters))
      .orderBy(desc(tradingviewSignals.receivedAt))
      .limit(limit),
  );
  return rows.map((row) => ({
    id: row.id,
    receivedAt: iso(row.receivedAt) ?? new Date(0).toISOString(),
    symbol: row.symbol,
    action: row.action,
    price: row.price,
    message: row.message,
    parseError: row.parseError,
    holdingId: row.holdingId,
    accountId: row.accountId,
    eventAt: iso(row.eventAt),
  }));
}

export async function getTradingViewSignal(
  userId: string,
  id: string,
): Promise<TradingViewSignalDetail | null> {
  const [row] = await withUserDb(userId, (db) =>
    db
      .select({
        id: tradingviewSignals.id,
        receivedAt: tradingviewSignals.receivedAt,
        symbol: tradingviewSignals.symbol,
        action: tradingviewSignals.action,
        price: tradingviewSignals.price,
        message: tradingviewSignals.message,
        parseError: tradingviewSignals.parseError,
        holdingId: tradingviewSignals.holdingId,
        accountId: tradingviewSignals.accountId,
        eventAt: tradingviewSignals.eventAt,
        rawPayload: tradingviewSignals.rawPayload,
        contentKind: tradingviewSignals.contentKind,
      })
      .from(tradingviewSignals)
      .where(
        and(
          eq(tradingviewSignals.userId, userId),
          eq(tradingviewSignals.id, id),
        ),
      )
      .limit(1),
  );
  if (!row) return null;
  if (row.contentKind !== "json" && row.contentKind !== "text") return null;
  return {
    id: row.id,
    receivedAt: iso(row.receivedAt) ?? new Date(0).toISOString(),
    symbol: row.symbol,
    action: row.action,
    price: row.price,
    message: row.message,
    parseError: row.parseError,
    holdingId: row.holdingId,
    accountId: row.accountId,
    eventAt: iso(row.eventAt),
    rawPayload: row.rawPayload,
    contentKind: row.contentKind,
  };
}

export async function archiveTradingViewSignal(
  userId: string,
  id: string,
): Promise<boolean> {
  const updated = await withUserDb(userId, (db) =>
    db
      .update(tradingviewSignals)
      .set({ archivedAt: new Date() })
      .where(
        and(
          eq(tradingviewSignals.userId, userId),
          eq(tradingviewSignals.id, id),
          isNull(tradingviewSignals.archivedAt),
        ),
      )
      .returning({ id: tradingviewSignals.id }),
  );
  return updated.length > 0;
}

async function lookupTradingViewToken(
  token: string,
): Promise<TradingViewTokenRecord | null> {
  const tokenHash = hashTradingViewToken(token);
  const [row] = await withServiceDb((db) =>
    db
      .select({
        id: tradingviewWebhookTokens.id,
        userId: tradingviewWebhookTokens.userId,
        householdId: tradingviewWebhookTokens.householdId,
        revokedAt: tradingviewWebhookTokens.revokedAt,
      })
      .from(tradingviewWebhookTokens)
      .where(eq(tradingviewWebhookTokens.tokenHash, tokenHash))
      .limit(1),
  );
  if (!row) return null;
  return {
    tokenId: row.id,
    userId: row.userId,
    householdId: row.householdId,
    tokenHash,
    revoked: row.revokedAt != null,
  };
}

async function persistTradingViewSignal(
  input: TradingViewPersistInput,
): Promise<void> {
  const receivedAt = new Date();
  const purgeAfter = new Date(
    receivedAt.getTime() + TRADINGVIEW_RETENTION_DAYS * DAY_MS,
  );
  const { parsed } = input;
  if (parsed.raw.includes("\u0000")) throw new TradingViewPayloadRejected();

  const matched = await withUserDb(input.userId, (db) =>
    db.transaction(async (tx) => {
      const candidates = parsed.symbol
        ? await tx
            .select({
              id: holdings.id,
              accountId: holdings.accountId,
              symbol: holdings.symbol,
            })
            .from(holdings)
            .where(
              and(
                eq(holdings.userId, input.userId),
                sql`(
                  upper(${holdings.symbol}) = ${parsed.symbol}
                  or upper(${holdings.symbol}) = split_part(${parsed.symbol}, '.', 1)
                  or split_part(upper(${holdings.symbol}), '.', 1) = split_part(${parsed.symbol}, '.', 1)
                )`,
              ),
            )
            .orderBy(asc(holdings.id))
        : [];
      const match = pickTradingViewHoldingMatch(parsed.symbol, candidates);
      const [inserted] = await tx
        .insert(tradingviewSignals)
        .values({
          userId: input.userId,
          householdId: input.householdId,
          tokenId: input.tokenId,
          source: "tradingview",
          receivedAt,
          contentKind: parsed.contentKind,
          rawPayload: parsed.raw,
          parseError: parsed.parseError,
          suspicious: parsed.suspicious,
          symbol: parsed.symbol,
          action: parsed.action,
          price: parsed.price,
          message: parsed.message,
          eventAt: parsed.eventAt ? new Date(parsed.eventAt) : null,
          holdingId: match?.holdingId ?? null,
          accountId: match?.accountId ?? null,
          purgeAfter,
        })
        .returning({ id: tradingviewSignals.id });

      await tx
        .update(tradingviewWebhookTokens)
        .set({ lastUsedAt: receivedAt })
        .where(eq(tradingviewWebhookTokens.id, input.tokenId));

      if (inserted) {
        await tx.insert(auditLog).values({
          userId: input.userId,
          action: "tradingview_signal_received",
          entityType: "tradingview_signal",
          entityId: inserted.id,
          metadata: {
            matched: Boolean(match),
            parseError: parsed.parseError,
          },
        });
      }

      await tx
        .delete(tradingviewSignals)
        .where(
          and(
            eq(tradingviewSignals.userId, input.userId),
            sql`${tradingviewSignals.purgeAfter} < now()`,
          ),
        );
      await tx.delete(tradingviewSignals).where(
        and(
          eq(tradingviewSignals.userId, input.userId),
          sql`${tradingviewSignals.id} in (
            select id from tradingview_signals
            where user_id = ${input.userId}
            order by received_at desc
            offset ${TRADINGVIEW_SIGNAL_CAP}
          )`,
        ),
      );
      return Boolean(match);
    }),
  );

  logger.info("tradingview.webhook.accepted", {
    userId: input.userId,
    matched,
    parseError: parsed.parseError,
  });
}

class TradingViewPayloadRejected extends Error {
  constructor() {
    super("TradingView payload rejected");
    this.name = "TradingViewPayloadRejected";
  }
}

function isStoredPayloadRejected(error: unknown): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 6; depth += 1) {
    if (!current || typeof current !== "object") return false;
    const code = (current as { code?: string }).code;
    if (
      code === "23514" ||
      code === "22021" ||
      code === "22P02" ||
      code === "22003"
    ) {
      return true;
    }
    current = (current as { cause?: unknown }).cause;
  }
  return false;
}

function webhookRateLimit(): TradingViewRateLimiter {
  const memory = tradingViewWebhookLimiter();
  return {
    consume(key, limit, burst, windowMs) {
      if (key.startsWith("token:")) {
        const capacity =
          (limit ?? TRADINGVIEW_TOKEN_LIMIT) +
          (burst ?? TRADINGVIEW_TOKEN_BURST);
        return consumeSharedTokenWindow(
          key.slice("token:".length),
          capacity,
          windowMs ?? TRADINGVIEW_RATE_WINDOW_MS,
        );
      }
      if (key.startsWith("ip:")) {
        return memory.consume(key, limit, burst, windowMs);
      }
      return { ok: true };
    },
  };
}

async function consumeSharedTokenWindow(
  tokenHash: string,
  capacity: number,
  windowMs: number,
): Promise<TradingViewRateDecision> {
  return withServiceDbTransaction(async (db) => {
    const [row] = await db
      .select({
        count: tradingviewWebhookTokens.rateWindowCount,
        startedAt: tradingviewWebhookTokens.rateWindowStartedAt,
      })
      .from(tradingviewWebhookTokens)
      .where(
        and(
          eq(tradingviewWebhookTokens.tokenHash, tokenHash),
          isNull(tradingviewWebhookTokens.revokedAt),
        ),
      )
      .for("update")
      .limit(1);
    if (!row) return { ok: false, retryAfterSec: 60 };
    const nowMs = Date.now();
    const next = nextTradingViewFixedWindow({
      count: row.count,
      startedAtMs: row.startedAt ? new Date(row.startedAt).getTime() : null,
      nowMs,
      capacity,
      windowMs,
    });
    await db
      .update(tradingviewWebhookTokens)
      .set({
        rateWindowCount: next.count,
        rateWindowStartedAt: new Date(next.startedAtMs),
      })
      .where(
        and(
          eq(tradingviewWebhookTokens.tokenHash, tokenHash),
          isNull(tradingviewWebhookTokens.revokedAt),
        ),
      );
    if (next.ok) return { ok: true };
    return { ok: false, retryAfterSec: next.retryAfterSec };
  });
}

function iso(value: Date | string | null): string | null {
  if (value == null) return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date.toISOString();
}
