import type { Metadata } from "next";

import { OpsBtcWatchPlatformPanel } from "@/components/ops/btc-watch-platform-panel";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "BTC Indexer · Captain Ops",
};

export default async function OpsBtcPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/btc",
  });

  await logOpsPageView(access.userId, "ops.btc_watch_view");

  return <OpsBtcWatchPlatformPanel />;
}
