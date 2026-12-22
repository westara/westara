import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";

import { OpsAuthFallback } from "@/components/ops/ops-auth-fallback";
import { StaffMfaPanel } from "@/components/ops/staff-mfa-panel";
import { isSaaS } from "@/lib/deployment/mode";
import { PRODUCT_OPS_ROBOTS } from "@/lib/seo/product-robots-shared";

export const metadata: Metadata = {
  title: "Staff MFA · Captain Ops",
  robots: PRODUCT_OPS_ROBOTS,
};

export default function OpsStaffMfaPage() {
  if (!isSaaS()) {
    notFound();
  }

  return (
    <Suspense fallback={<OpsAuthFallback />}>
      <StaffMfaPanel />
    </Suspense>
  );
}
