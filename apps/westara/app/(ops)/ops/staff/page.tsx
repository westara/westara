import type { Metadata } from "next";

import { StaffManagementPanel } from "@/components/ops/staff-management-panel";
import { requireSuperAdminPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Staff · Captain Ops",
};

export default async function OpsStaffPage() {
  await requireSuperAdminPageAccess();

  return <StaffManagementPanel />;
}
