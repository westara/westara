import { resolveRequestId } from "@/lib/api/request-id-shared";
import {
  applyDemoTenantAction,
  demoActionErrorStatus,
  listDemoTenants,
} from "@/lib/demo/demo-tenant-ops";
import {
  demoTenantPosture,
  parseDemoTenantAction,
} from "@/lib/demo/demo-tenant-ops-shared";
import { logger } from "@/lib/logger";
import { requireSuperAdminApiAccess } from "@/lib/ops/saas-ops-guard";
import { consumeUserRateLimit, RateLimitExceededError } from "@/lib/rate-limit";

/** Super-admin list of catalog demo tenants. Real households are not included. */
export async function GET(req: Request) {
  const requestId = resolveRequestId(req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  try {
    const households = await listDemoTenants();
    return Response.json({
      households,
      posture: demoTenantPosture({
        DATABASE_SERVICE_URL: process.env.DATABASE_SERVICE_URL,
        DATABASE_URL_UNPOOLED: process.env.DATABASE_URL_UNPOOLED,
        DATABASE_URL: process.env.DATABASE_URL,
        DEMO_SEED_PASSWORD: process.env.DEMO_SEED_PASSWORD,
        DEMO_SEED_TOTP_SECRET: process.env.DEMO_SEED_TOTP_SECRET,
      }),
    });
  } catch (err) {
    logger.error("ops.demo_tenants.list_failed", {
      message: err instanceof Error ? err.message : String(err),
    });
    return Response.json(
      { error: "Could not list demo tenants" },
      { status: 500 },
    );
  }
}

/**
 * Create missing demo tenants, or reset one or all of them.
 * The body cannot name a real household. The server checks is_demo again.
 */
export async function POST(req: Request) {
  const requestId = resolveRequestId(req);
  const actorId = await requireSuperAdminApiAccess({ requestId });
  if (actorId instanceof Response) return actorId;

  const body = await req.json().catch(() => null);
  try {
    const action = parseDemoTenantAction(body);
    await consumeUserRateLimit(actorId, "ops_demo_tenants");
    const result = await applyDemoTenantAction({
      actorUserId: actorId,
      action,
    });
    return Response.json({ ok: true, users: result.users });
  } catch (err) {
    if (err instanceof RateLimitExceededError) {
      return Response.json({ error: err.message }, { status: 429 });
    }
    const status = demoActionErrorStatus(err);
    if (status) {
      return Response.json(
        { error: err instanceof Error ? err.message : "Refused" },
        { status },
      );
    }
    logger.error("ops.demo_tenants.apply_failed", {
      message: err instanceof Error ? err.message : String(err),
    });
    return Response.json(
      { error: "Could not update demo tenants" },
      { status: 500 },
    );
  }
}
