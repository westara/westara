import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";

import { OpsAuthFallback } from "@/components/ops/ops-auth-fallback";
import { OpsStaffLoginScreen } from "@/components/ops/ops-staff-login-screen";
import { getSession } from "@/lib/auth/session";
import { isSaaS } from "@/lib/deployment/mode";
import { resolveStaffMfaGate } from "@/lib/ops/staff-mfa-gate";
import {
  buildStaffMfaGateRedirectPath,
  safeOpsCallbackPath,
} from "@/lib/ops/staff-mfa-session-shared";
import { isStaffUser } from "@/lib/ops/staff-roles";
import { PRODUCT_OPS_ROBOTS } from "@/lib/seo/product-robots-shared";

export const metadata: Metadata = {
  title: "Staff sign-in · Captain Ops",
  robots: PRODUCT_OPS_ROBOTS,
};

type OpsStaffLoginPageProps = {
  searchParams: Promise<{ callbackUrl?: string }>;
};

export default async function OpsStaffLoginPage({
  searchParams,
}: OpsStaffLoginPageProps) {
  if (!isSaaS()) {
    notFound();
  }

  const params = await searchParams;
  const callbackUrl = safeOpsCallbackPath(params.callbackUrl ?? "/ops");

  const session = await getSession();
  if (session?.user?.id && (await isStaffUser(session.user.id))) {
    const gate = await resolveStaffMfaGate(
      session.user.id,
      session.staffMfaVerified === true,
    );
    if (gate !== "ok") {
      redirect(buildStaffMfaGateRedirectPath(callbackUrl));
    }
    redirect(callbackUrl);
  }

  return (
    <Suspense fallback={<OpsAuthFallback />}>
      <OpsStaffLoginScreen />
    </Suspense>
  );
}
