import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { EntitlementsDebugPanel } from "@/components/deployment/entitlements-debug-panel";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { getSession } from "@/lib/auth/session";
import { isSaaS } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { isOpsEnabled } from "@/lib/ops/ops-exposure-shared";
import { isStaffUser } from "@/lib/ops/staff-roles";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsEntitlements");
  return { title: t("title"), description: t("description") };
}

export default async function EntitlementsSettingsPage() {
  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  const [household, t, showOpsLink] = await Promise.all([
    getPrimaryHouseholdForUser(userId),
    getTranslations("pages.settingsEntitlements"),
    isSaaS() && isOpsEnabled(process.env)
      ? isStaffUser(userId)
      : Promise.resolve(false),
  ]);
  if (household?.role !== "owner") {
    redirect("/settings/profile");
  }

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      compact
      showDescription
    >
      <div className="space-y-6">
        {showOpsLink ? (
          <Card>
            <CardHeader>
              <CardTitle>Captain Ops</CardTitle>
              <CardDescription>
                Platform operator tools (tenant search, billing grants, AI
                usage) live in the dedicated ops console — not here.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button size="sm" variant="outline" render={<Link href="/ops" />}>
                Open Captain Ops
              </Button>
            </CardContent>
          </Card>
        ) : null}
        <EntitlementsDebugPanel />
      </div>
    </CaptainPageShell>
  );
}
