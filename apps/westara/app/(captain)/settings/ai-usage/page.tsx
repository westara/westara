import { redirect } from "next/navigation";

import { isSaaS } from "@/lib/deployment/mode";

/** Operator AI usage moved to Captain Ops (SaaS only). */
export default function LegacyAiUsageAdminPage() {
  if (isSaaS()) {
    redirect("/ops/ai?tab=spend");
  }
  redirect("/settings/profile");
}
