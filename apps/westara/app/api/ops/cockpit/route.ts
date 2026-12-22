import { buildOpsCockpitReport } from "@/lib/ops/ops-cockpit";
import { requireOpsApiContext } from "@/lib/ops/saas-ops-guard";

/** Ops Cockpit monitoring snapshot — role-shaped, metadata only. */
export async function GET() {
  const access = await requireOpsApiContext("ops:access");
  if (access instanceof Response) return access;

  try {
    const report = await buildOpsCockpitReport(access.permissions);
    return Response.json({ report });
  } catch (err) {
    console.error("[api/ops/cockpit]", err);
    return Response.json(
      { error: "Could not load ops cockpit" },
      { status: 500 },
    );
  }
}
