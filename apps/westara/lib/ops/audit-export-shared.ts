/** Client-safe audit CSV export helpers. */

export const AUDIT_EXPORT_HEADERS = [
  "id",
  "created_at",
  "action",
  "actor_user_id",
  "actor_email",
  "entity_type",
  "entity_id",
  "metadata_json",
] as const;

export type AuditExportRow = {
  id: number;
  createdAt: string;
  action: string;
  actorUserId: string | null;
  actorEmail: string | null;
  entityType: string | null;
  entityId: string | null;
  metadata: Record<string, unknown>;
};

const CSV_FORMULA_LEAD = /^[=+\-@\t\r]/;
const CSV_PLAIN_SIGNED_NUMBER = /^[-+][\d.,\s]*$/;

export function escapeCsvCell(value: string): string {
  const safe =
    CSV_FORMULA_LEAD.test(value) && !CSV_PLAIN_SIGNED_NUMBER.test(value)
      ? `'${value}`
      : value;
  if (/[",\n\r]/.test(safe)) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

export function buildAuditExportCsv(rows: AuditExportRow[]): string {
  const lines = [AUDIT_EXPORT_HEADERS.join(",")];
  for (const row of rows) {
    const cells = [
      String(row.id),
      row.createdAt,
      row.action,
      row.actorUserId ?? "",
      row.actorEmail ?? "",
      row.entityType ?? "",
      row.entityId ?? "",
      JSON.stringify(row.metadata),
    ].map((cell) => escapeCsvCell(cell));
    lines.push(cells.join(","));
  }
  return `${lines.join("\n")}\n`;
}

export function auditExportFilename(generatedAt = new Date()): string {
  const stamp = generatedAt.toISOString().slice(0, 19).replace(/[:T]/g, "-");
  return `captain-ops-audit-${stamp}.csv`;
}
