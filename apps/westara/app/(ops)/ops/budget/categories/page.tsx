import type { Metadata } from "next";
import { Suspense } from "react";

import { OpsBudgetTaxonomyPanel } from "@/components/ops/budget-taxonomy-panel";
import { OpsPageSkeleton } from "@/components/ops/ops-page-skeleton";
import {
  getBudgetPlatformOverrides,
  getBudgetSubcategoryRollout,
} from "@/lib/captain/budget/budget-platform-overrides";
import { logOpsPageView } from "@/lib/ops/ops-page-audit";
import { requireOpsPageAccess } from "@/lib/ops/saas-ops-guard";

export const metadata: Metadata = {
  title: "Taxonomy · Captain Ops",
};

export default async function OpsBudgetCategoriesPage() {
  const access = await requireOpsPageAccess("platform:health", {
    callbackPath: "/ops/budget/categories",
  });

  await logOpsPageView(access.userId, "ops.budget_taxonomy_view");

  const [initialOverrides, initialRollout] = await Promise.all([
    getBudgetPlatformOverrides(),
    getBudgetSubcategoryRollout(),
  ]);

  return (
    <Suspense fallback={<OpsPageSkeleton />}>
      <OpsBudgetTaxonomyPanel
        initialOverrides={initialOverrides}
        initialRollout={initialRollout}
      />
    </Suspense>
  );
}
