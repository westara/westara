import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsFeedbackInboxPanel } from "@/components/ops/feedback-inbox-panel";
import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import { feedbackAlertConfirmCallbackPath } from "@/lib/ops/feedback-staff-alerts-shared";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";
import { hasOpsPermission } from "@/lib/ops/staff-permissions-shared";

export const metadata: Metadata = {
  title: "Feedback · Captain Ops",
};

type OpsFeedbackPageProps = {
  searchParams: Promise<{ wa?: string | string[] }>;
};

export default async function OpsFeedbackPage({
  searchParams,
}: OpsFeedbackPageProps) {
  const params = await searchParams;
  const wa = Array.isArray(params.wa) ? params.wa[0] : params.wa;
  const access = await requireOpsPageAccess("feedback:view", {
    callbackPath: feedbackAlertConfirmCallbackPath(wa ?? ""),
  });

  await logOpsPageView(access.userId, "ops.feedback_list");

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsFeedbackInboxPanel
        canManage={hasOpsPermission(access.roles, "feedback:manage")}
      />
    </Suspense>
  );
}
