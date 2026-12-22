import "server-only";

import { notFound, redirect } from "next/navigation";

import { jsonApiError } from "@/lib/api/map-api-error";
import {
  createRequestId,
  REQUEST_ID_HEADER,
} from "@/lib/api/request-id-shared";
import { unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId, getSession } from "@/lib/auth/session";
import { isSaaS } from "@/lib/deployment/mode";
import { resolveOpsHomePath } from "@/lib/ops/ops-home-redirect-shared";
import {
  buildOpsStaffLoginRedirectPath,
  buildStaffMfaGateRedirectPath,
} from "@/lib/ops/staff-mfa-session-shared";
import {
  hasOpsPermission,
  type OpsPermission,
  permissionsForRoles,
} from "@/lib/ops/staff-permissions-shared";
import { getStaffRolesForUser } from "@/lib/ops/staff-roles";
import {
  hasSuperAdminRole,
  type StaffRole,
} from "@/lib/ops/staff-roles-shared";

export type OpsAccessContext = {
  userId: string;
  roles: StaffRole[];
  permissions: OpsPermission[];
};

export type RequireOpsApiAccessOptions = {
  mfaExempt?: boolean;
  /** Correlation id for error envelopes (pass resolveRequestId(request)). */
  requestId?: string;
};

function opsForbiddenJson(requestId?: string, message = "Forbidden") {
  const id = requestId ?? createRequestId();
  return jsonApiError(
    { error: message, code: "FORBIDDEN", requestId: id },
    403,
  );
}

function opsNotFoundJson(requestId?: string) {
  const id = requestId ?? createRequestId();
  return jsonApiError(
    { error: "Not found", code: "NOT_FOUND", requestId: id },
    404,
  );
}

export function assertSaaSOpsSurface(): void {
  if (!isSaaS()) {
    notFound();
  }
}

export type RequireOpsPageAccessOptions = {
  /** Post-MFA destination when the JWT lacks staffMfaVerified. */
  callbackPath?: string;
  /**
   * Where to send signed-in staff who lack this permission.
   * Section pages use ops-home (default); Cockpit/staff use bridge.
   */
  onForbidden?: "ops-home" | "bridge";
};

function toAccessContext(userId: string, roles: StaffRole[]): OpsAccessContext {
  return {
    userId,
    roles,
    permissions: [...permissionsForRoles(roles)],
  };
}

async function redirectToStaffMfaIfNeeded(
  userId: string,
  callbackPath: string,
): Promise<void> {
  const session = await getSession();
  const { resolveStaffMfaGate } = await import("@/lib/ops/staff-mfa-gate");
  const gate = await resolveStaffMfaGate(
    userId,
    session?.staffMfaVerified === true,
  );
  if (gate !== "ok") {
    redirect(buildStaffMfaGateRedirectPath(callbackPath));
  }
}

export async function requireOpsPageAccess(
  permission: OpsPermission = "ops:access",
  options?: RequireOpsPageAccessOptions,
): Promise<OpsAccessContext> {
  assertSaaSOpsSurface();

  const callbackPath = options?.callbackPath ?? "/ops";
  const onForbidden = options?.onForbidden ?? "ops-home";
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) {
    redirect(buildOpsStaffLoginRedirectPath(callbackPath));
  }

  const roles = await getStaffRolesForUser(userId);
  if (!hasOpsPermission(roles, permission)) {
    redirect(onForbidden === "bridge" ? "/bridge" : resolveOpsHomePath(roles));
  }

  await redirectToStaffMfaIfNeeded(userId, callbackPath);

  return toAccessContext(userId, roles);
}

async function assertStaffMfaVerified(
  userId: string,
  mfaExempt: boolean,
  requestId?: string,
): Promise<Response | null> {
  if (mfaExempt) return null;

  const session = await getSession();
  const { resolveStaffMfaGate } = await import("@/lib/ops/staff-mfa-gate");
  const { staffMfaGateErrorMessage } = await import(
    "@/lib/ops/staff-mfa-gate-shared"
  );
  const gate = await resolveStaffMfaGate(
    userId,
    session?.staffMfaVerified === true,
  );
  if (gate === "ok") return null;

  const id = requestId ?? createRequestId();
  const headers = new Headers();
  headers.set(REQUEST_ID_HEADER, id);
  return Response.json(
    {
      error: staffMfaGateErrorMessage(gate),
      code: "STAFF_MFA_REQUIRED",
      requestId: id,
    },
    { status: 403, headers },
  );
}

export async function requireOpsApiContext(
  permission: OpsPermission = "ops:access",
  options?: RequireOpsApiAccessOptions,
): Promise<OpsAccessContext | Response> {
  const requestId = options?.requestId;

  if (!isSaaS()) {
    return opsNotFoundJson(requestId);
  }

  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  const roles = await getStaffRolesForUser(userId);
  if (!hasOpsPermission(roles, permission)) {
    return opsForbiddenJson(requestId);
  }

  const mfaBlock = await assertStaffMfaVerified(
    userId,
    options?.mfaExempt ?? false,
    requestId,
  );
  if (mfaBlock) return mfaBlock;

  return toAccessContext(userId, roles);
}

export async function requireOpsApiAccess(
  permission: OpsPermission = "ops:access",
  options?: RequireOpsApiAccessOptions,
): Promise<string | Response> {
  const access = await requireOpsApiContext(permission, options);
  if (access instanceof Response) return access;
  return access.userId;
}

export async function requireSuperAdminPageAccess(): Promise<OpsAccessContext> {
  const access = await requireOpsPageAccess("staff:manage", {
    callbackPath: "/ops/staff",
    onForbidden: "bridge",
  });
  if (!hasSuperAdminRole(access.roles)) {
    redirect("/bridge");
  }
  return access;
}

/** Super_admin only — used for compliance CSV export. */
export async function requireSuperAdminApiAccess(
  options?: RequireOpsApiAccessOptions,
): Promise<string | Response> {
  const access = await requireOpsApiContext("staff:manage", options);
  if (access instanceof Response) return access;

  if (!hasSuperAdminRole(access.roles)) {
    return opsForbiddenJson(options?.requestId);
  }

  return access.userId;
}
