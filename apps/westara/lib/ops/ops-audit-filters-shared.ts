/** Client-safe audit inbox filters — URL-synced on `/ops/audit`. */

/** Matches `opsAuditActionCategorySchema` (no "all" — that is empty category). */
export const OPS_AUDIT_URL_CATEGORIES = [
  "staff",
  "mfa",
  "tenant",
  "billing",
  "platform",
  "data",
  "cron",
] as const;

export type OpsAuditUrlCategory = (typeof OPS_AUDIT_URL_CATEGORIES)[number];

export type OpsAuditFilters = {
  action: string;
  actionCategory: string;
  actorEmail: string;
  entityId: string;
  from: string;
  to: string;
};

export const OPS_AUDIT_DEFAULT_FILTERS: OpsAuditFilters = {
  action: "",
  actionCategory: "",
  actorEmail: "",
  entityId: "",
  from: "",
  to: "",
};

const OPS_ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
/** API requires UUID for entityId — strip partial/invalid values. */
/** Align with Zod `z.string().uuid()` shape (8-4-4-4-12 hex). */
const OPS_UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isOpsIsoDate(value: string): boolean {
  return OPS_ISO_DATE_RE.test(value);
}

function isOpsUuid(value: string): boolean {
  return OPS_UUID_RE.test(value);
}

function isOpsAuditUrlCategory(value: string): value is OpsAuditUrlCategory {
  return (OPS_AUDIT_URL_CATEGORIES as readonly string[]).includes(value);
}

/** Drop params that would make `opsAuditSearchSchema` fail (sticky 400). */
export function sanitizeOpsAuditFilters(
  filters: OpsAuditFilters,
): OpsAuditFilters {
  const action = filters.action.trim().slice(0, 64);
  const actionCategory = isOpsAuditUrlCategory(filters.actionCategory)
    ? filters.actionCategory
    : "";
  const actorEmail = filters.actorEmail.trim().slice(0, 200);
  const entityIdRaw = filters.entityId.trim();
  const entityId = isOpsUuid(entityIdRaw) ? entityIdRaw : "";
  const from = isOpsIsoDate(filters.from.trim()) ? filters.from.trim() : "";
  const to = isOpsIsoDate(filters.to.trim()) ? filters.to.trim() : "";
  return {
    action,
    actionCategory,
    actorEmail,
    entityId,
    from,
    to,
  };
}

export function parseOpsAuditFiltersFromSearchParams(
  params: URLSearchParams | { get(name: string): string | null },
): OpsAuditFilters {
  return sanitizeOpsAuditFilters({
    action: params.get("action")?.trim() ?? "",
    actionCategory: params.get("actionCategory")?.trim() ?? "",
    actorEmail: params.get("actorEmail")?.trim() ?? "",
    entityId: params.get("entityId")?.trim() ?? "",
    from: params.get("from")?.trim() ?? "",
    to: params.get("to")?.trim() ?? "",
  });
}

export function parseOpsAuditDetailId(
  params: URLSearchParams | { get(name: string): string | null },
): number | null {
  const raw = params.get("id");
  if (!raw) return null;
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Serialize filters for the browser URL (omit empty defaults).
 * Pass `id` for open detail sheet deep-link.
 */
export function serializeOpsAuditFiltersToSearchParams(
  filters: OpsAuditFilters,
  options?: { id?: number | null },
): URLSearchParams {
  const safe = sanitizeOpsAuditFilters(filters);
  const params = new URLSearchParams();
  if (safe.action) params.set("action", safe.action);
  if (safe.actionCategory) {
    params.set("actionCategory", safe.actionCategory);
  }
  if (safe.actorEmail) {
    params.set("actorEmail", safe.actorEmail);
  }
  if (safe.entityId) {
    params.set("entityId", safe.entityId);
  }
  if (safe.from) params.set("from", safe.from);
  if (safe.to) params.set("to", safe.to);
  if (options?.id != null && options.id > 0) {
    params.set("id", String(options.id));
  }
  return params;
}

export function buildOpsAuditListPath(
  filters: OpsAuditFilters,
  options?: { id?: number | null },
): string {
  const params = serializeOpsAuditFiltersToSearchParams(filters, options);
  const qs = params.toString();
  return qs ? `/ops/audit?${qs}` : "/ops/audit";
}

/** API / export query string (includes limit). */
export function buildOpsAuditApiQuery(
  filters: OpsAuditFilters,
  limit = "100",
): string {
  const params = serializeOpsAuditFiltersToSearchParams(filters);
  params.set("limit", limit);
  return `?${params.toString()}`;
}
