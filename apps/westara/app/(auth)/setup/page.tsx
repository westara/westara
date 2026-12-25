import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { isSovereign } from "@/lib/deployment/mode";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.setup");
  return { title: t("title"), description: t("description") };
}

/**
 * No web first-boot. Self-hosted (sovereign): 404; the first account comes
 * from scripts/create-sovereign-admin.mjs (StartOS: Create Admin Account).
 * SaaS: back to /login as before.
 */
export default async function SovereignSetupPage() {
  if (isSovereign()) {
    notFound();
  }
  redirect("/login");
}
