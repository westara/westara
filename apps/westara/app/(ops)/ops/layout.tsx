import type { Metadata } from "next";
import { getLocale } from "next-intl/server";

import { StandaloneLegalLinks } from "@/components/captain/standalone-legal-links";
import { OpsShell } from "@/components/ops/ops-shell";
import { isSovereign } from "@/lib/deployment/mode";
import { loadOpsLayoutData } from "@/lib/ops/ops-layout-data";
import { PRODUCT_OPS_ROBOTS } from "@/lib/seo/product-robots-shared";

export const metadata: Metadata = {
  title: "Captain Ops",
  robots: PRODUCT_OPS_ROBOTS,
};

export default async function OpsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const { userEmail, permissions } = await loadOpsLayoutData();

  const locale = await getLocale();

  return (
    <OpsShell userEmail={userEmail} permissions={permissions}>
      {children}
      {isSovereign() ? null : (
        <StandaloneLegalLinks
          locale={locale}
          className="standalone-legal-links--consent-clear mt-8"
        />
      )}
    </OpsShell>
  );
}
