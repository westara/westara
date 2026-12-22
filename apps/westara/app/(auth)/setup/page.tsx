import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { SovereignSetupScreen } from "@/components/onboarding/sovereign-setup-screen";
import { isSovereign } from "@/lib/deployment/mode";
import { sovereignSetupNeeded } from "@/lib/onboarding/setup-service";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.setup");
  return { title: t("title"), description: t("description") };
}

export default async function SovereignSetupPage() {
  if (!isSovereign()) {
    redirect("/login");
  }

  if (!(await sovereignSetupNeeded())) {
    redirect("/login");
  }

  // Sovereign setup may predate SaaS Ops DB; fail-open via settings service defaults.
  return <SovereignSetupScreen />;
}
