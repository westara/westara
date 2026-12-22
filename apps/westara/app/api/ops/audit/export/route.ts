import { fetchAuditExportRows } from "@/lib/ops/audit-export";
import {
  auditExportFilename,
  buildAuditExportCsv,
} from "@/lib/ops/audit-export-shared";
import { recordOperatorAudit } from "@/lib/ops/operator-audit";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";
import { opsAuditExportSchema } from "@/lib/validations/ops";

/** Super_admin CSV export of ops.* and cron.* audit rows. */
export async function GET(req: Request) {
  const userId = await requireSuperAdminApiAccess();
  if (userId instanceof Response) return userId;

  const { searchParams } = new URL(req.url);
  const parsed = opsAuditExportSchema.safeParse({
    actionPrefix: searchParams.get("actionPrefix") ?? undefined,
    action: searchParams.get("action") ?? undefined,
    actorEmail: searchParams.get("actorEmail") ?? undefined,
    actorUserId: searchParams.get("actorUserId") ?? undefined,
    entityId: searchParams.get("entityId") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    limit: searchParams.get("limit") ?? undefined,
  });

  if (!parsed.success) {
    return Response.json({ error: "Invalid query" }, { status: 400 });
  }

  const from = parsed.data.from
    ? new Date(`${parsed.data.from}T00:00:00.000Z`)
    : undefined;
  const to = parsed.data.to
    ? new Date(`${parsed.data.to}T23:59:59.999Z`)
    : undefined;

  try {
    const rows = await fetchAuditExportRows({
      actionPrefix: parsed.data.actionPrefix,
      action: parsed.data.action,
      actorEmail: parsed.data.actorEmail,
      actorUserId: parsed.data.actorUserId,
      entityId: parsed.data.entityId,
      from,
      to,
      limit: parsed.data.limit,
    });

    await recordOperatorAudit({
      actorUserId: userId,
      action: "ops.audit_export",
      metadata: {
        rowCount: rows.length,
        actionPrefix: parsed.data.actionPrefix ?? "all",
        from: parsed.data.from ?? null,
        to: parsed.data.to ?? null,
      },
    });

    const csv = buildAuditExportCsv(rows);
    const filename = auditExportFilename();

    return new Response(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="${filename}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    console.error("[api/ops/audit/export]", err);
    return Response.json(
      { error: "Could not export audit log" },
      { status: 500 },
    );
  }
}
