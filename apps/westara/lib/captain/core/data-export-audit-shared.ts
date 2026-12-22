/**
 * GDPR export view of `audit_log`.
 * Drops rate-limit bookkeeping and cron runs. Operator (`ops.*`) rows keep
 * the actor's own action and replace every other tenant id, slug, email,
 * and IP with a stable alias or nothing.
 */

const UUID_RE =
  /[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/gi;

const EMAIL_RE = /[^\s@]+@[^\s@]+\.[^\s@]+/g;

const IPV4_RE =
  /\b(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)\b/g;

/** At least two colons, hex only. Avoids clock strings such as 12:30:00. */
const IPV6_RE = /^(?:[0-9a-f]{1,4}:){2,7}[0-9a-f]{0,4}$/i;

const IP_KEY_RE = /(^ip$|ipaddress|clientip|remoteip|forwarded|x-real-ip)/i;

const SLUG_KEY_RE = /slug/i;

const EMAIL_KEY_RE = /email/i;

export type ExportedAuditRow = {
  id: number;
  userId: string | null;
  action: string;
  entityType: string | null;
  entityId: string | null;
  metadata: unknown;
  createdAt: Date;
};

export function isAuditRowExcludedFromExport(row: {
  action: string;
  entityType: string | null;
}): boolean {
  if (row.entityType === "rate_limit") return true;
  if (row.action.startsWith("cron.")) return true;
  return false;
}

function isOperatorAuditAction(action: string): boolean {
  return action.startsWith("ops.");
}

function isIpv4(value: string): boolean {
  return /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)$/.test(
    value,
  );
}

function isIpv6(value: string): boolean {
  if (!value.includes(":")) return false;
  if ((value.match(/:/g) ?? []).length < 2) return false;
  if (!/^[0-9a-f:]+$/i.test(value)) return false;
  return value.includes("::") || IPV6_RE.test(value);
}

type AliasFn = (id: string) => string;

function scrubText(value: string, actorUserId: string, alias: AliasFn): string {
  const withoutIps = value.replace(IPV4_RE, "");
  const withoutEmail = withoutIps.replace(EMAIL_RE, "[redacted]");
  return withoutEmail.replace(UUID_RE, (id) => {
    if (id.toLowerCase() === actorUserId.toLowerCase()) return id;
    return alias(id);
  });
}

function scrubMetadata(
  value: unknown,
  actorUserId: string,
  alias: AliasFn,
): unknown {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (isIpv4(trimmed) || isIpv6(trimmed)) return null;
    return scrubText(value, actorUserId, alias);
  }
  if (Array.isArray(value)) {
    return value.map((entry) => scrubMetadata(entry, actorUserId, alias));
  }
  if (!value || typeof value !== "object" || value instanceof Date) {
    return value;
  }
  const out: Record<string, unknown> = {};
  for (const [key, child] of Object.entries(value)) {
    if (
      IP_KEY_RE.test(key) ||
      SLUG_KEY_RE.test(key) ||
      EMAIL_KEY_RE.test(key)
    ) {
      continue;
    }
    const next = scrubMetadata(child, actorUserId, alias);
    if (next === null && typeof child === "string") continue;
    out[key] = next;
  }
  return out;
}

/**
 * Rate-limit and cron rows are removed. `ops.*` targets are pseudonymised.
 * Other rows (the captain's own book actions) keep their ids.
 */
export function toExportedAuditRows(
  rows: readonly ExportedAuditRow[],
  actorUserId: string,
): ExportedAuditRow[] {
  const aliases = new Map<string, string>();
  let next = 0;
  const alias: AliasFn = (id) => {
    const key = id.toLowerCase();
    if (key === actorUserId.toLowerCase()) return actorUserId;
    const existing = aliases.get(key);
    if (existing) return existing;
    next += 1;
    const label = `other-${next}`;
    aliases.set(key, label);
    return label;
  };

  const out: ExportedAuditRow[] = [];
  for (const row of rows) {
    if (isAuditRowExcludedFromExport(row)) continue;
    if (!isOperatorAuditAction(row.action)) {
      out.push(row);
      continue;
    }
    out.push({
      ...row,
      entityId: row.entityId ? alias(row.entityId) : null,
      metadata: scrubMetadata(row.metadata, actorUserId, alias),
    });
  }
  return out;
}
