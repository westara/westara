import type { Metadata } from "next";

import { OpsSentryPanel } from "@/components/ops/sentry-ops-panel";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Sentry · Captain Ops",
};

export default async function OpsSentryPage() {
  await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/sentry",
  });

  // Audit is recorded once by GET /api/ops/sentry-posture.

  return <OpsSentryPanel />;
}
