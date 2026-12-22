/**
 * Opaque `after` cursors for MCP Card B pagination.
 *
 * The payload carries the row id (and, for bookings, the newest-first sort
 * key). HMAC-SHA256 over the payload stops casual tampering. Callers that
 * omit `after` keep the pre-Card-B page behaviour.
 */

import { createHmac, timingSafeEqual } from "node:crypto";

export type McpAfterCursorTool = "list_budget_rules" | "list_transactions";

export type McpRulesAfterCursor = {
  tool: "list_budget_rules";
  id: string;
};

export type McpTransactionsAfterCursor = {
  tool: "list_transactions";
  id: string;
  date: string;
  createdAt: string;
};

export type McpAfterCursor = McpRulesAfterCursor | McpTransactionsAfterCursor;

/**
 * Server-side pepper for cursor integrity. Not a user secret: it only stops
 * a client inventing an `after` value that was never issued.
 */
const MCP_AFTER_CURSOR_PEPPER = "westara-mcp-after-cursor-v1";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const ID_MAX = 128;

function signPayload(payloadB64: string): string {
  return createHmac("sha256", MCP_AFTER_CURSOR_PEPPER)
    .update(payloadB64)
    .digest("base64url");
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a, "utf8");
  const right = Buffer.from(b, "utf8");
  if (left.length !== right.length) return false;
  return timingSafeEqual(left, right);
}

function isCursorId(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length > 0 &&
    value.length <= ID_MAX &&
    !value.includes("\n") &&
    !value.includes("\r")
  );
}

/** Seal a rules page cursor from the last shown rule id. */
export function encodeMcpRulesAfterCursor(id: string): string {
  if (!isCursorId(id)) {
    throw new Error("mcp after cursor requires a non-empty id");
  }
  const payload: McpRulesAfterCursor = { tool: "list_budget_rules", id };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${payloadB64}.${signPayload(payloadB64)}`;
}

/** Seal a transactions page cursor from the last shown booking sort key. */
export function encodeMcpTransactionsAfterCursor(input: {
  id: string;
  date: string;
  createdAt: string;
}): string {
  if (!isCursorId(input.id) || !DATE_RE.test(input.date) || !input.createdAt) {
    throw new Error("mcp after cursor requires id, date, createdAt");
  }
  const payload: McpTransactionsAfterCursor = {
    tool: "list_transactions",
    id: input.id,
    date: input.date,
    createdAt: input.createdAt,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url",
  );
  return `${payloadB64}.${signPayload(payloadB64)}`;
}

/**
 * Decode and verify an opaque `after` cursor for the expected tool.
 * Returns null when the string is missing, malformed, or tampered.
 */
export function decodeMcpAfterCursor(
  raw: string | null | undefined,
  expectedTool: McpAfterCursorTool,
): McpAfterCursor | null {
  if (raw == null) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const dot = trimmed.indexOf(".");
  if (dot <= 0 || dot === trimmed.length - 1) return null;
  if (trimmed.indexOf(".", dot + 1) !== -1) return null;

  const payloadB64 = trimmed.slice(0, dot);
  const sig = trimmed.slice(dot + 1);
  if (!safeEqual(sig, signPayload(payloadB64))) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(Buffer.from(payloadB64, "base64url").toString("utf8"));
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== "object") return null;
  const body = parsed as Record<string, unknown>;
  if (body.tool !== expectedTool) return null;
  if (!isCursorId(body.id)) return null;

  if (expectedTool === "list_budget_rules") {
    return { tool: "list_budget_rules", id: body.id };
  }

  if (typeof body.date !== "string" || !DATE_RE.test(body.date)) return null;
  if (typeof body.createdAt !== "string" || !body.createdAt) return null;
  return {
    tool: "list_transactions",
    id: body.id,
    date: body.date,
    createdAt: body.createdAt,
  };
}

/**
 * True when `after` was sent but failed decode. Distinguishes "omit after"
 * (legacy page) from "tampered / wrong tool / garbage".
 */
export function mcpAfterCursorInvalid(
  raw: string | null | undefined,
  expectedTool: McpAfterCursorTool,
): boolean {
  if (raw == null) return false;
  if (typeof raw !== "string") return true;
  if (raw.trim() === "") return false;
  return decodeMcpAfterCursor(raw, expectedTool) == null;
}

/**
 * Pure id-ordered page over already-sorted rows (rules). Used by unit tests
 * and as the pagination contract: first / next / last / empty, no duplicates.
 */
export function mcpIdOrderedPage<T extends { id: string }>(input: {
  rows: readonly T[];
  afterId?: string | null;
  limit: number;
  /** When set, `total` counts every row after the cursor, not only the page. */
  countAll?: boolean;
}): {
  rows: T[];
  truncated: boolean;
  total: number;
  nextAfterId: string | null;
} {
  const limit = Math.max(0, input.limit);
  const start = input.afterId
    ? input.rows.findIndex((row) => row.id === input.afterId) + 1
    : 0;
  const from = input.afterId
    ? start > 0
      ? start
      : // Unknown after id: empty page (no silent rewind).
        input.rows.length
    : 0;
  const slice = input.rows.slice(from);
  const page = slice.slice(0, limit);
  const truncated = slice.length > limit;
  const total = input.countAll ? slice.length : page.length;
  const nextAfterId =
    truncated && page.length > 0 ? (page[page.length - 1]?.id ?? null) : null;
  return { rows: page, truncated, total, nextAfterId };
}
