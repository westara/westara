import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HelpContactForm } from "@/components/captain/support/help-contact-form";
import { getSession } from "@/lib/auth/session";
import { isSovereign } from "@/lib/deployment/mode";
import { getHelpContactPrefill } from "@/lib/support/help-contact";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("helpContact");
  return { title: t("title"), description: t("lead") };
}

/** Slim "Hilfe & Kontakt" (SaaS only). Signed-in; form knows user + tarif. */
export default async function HelpContactPage() {
  if (isSovereign()) redirect("/settings/support");

  const session = await getSession();
  const userId = session?.user?.id;
  if (!userId) redirect("/login");

  const [prefill, t] = await Promise.all([
    getHelpContactPrefill(userId),
    getTranslations("helpContact"),
  ]);
  if (!prefill) redirect("/login");

  const planLabel = prefill.planId
    ? t.has(`plans.${prefill.planId}`)
      ? t(`plans.${prefill.planId}`)
      : prefill.planId
    : null;

  return (
    <CaptainPageShell
      eyebrow={t("eyebrow")}
      title={t("title")}
      description={t("lead")}
      compact
      showDescription
      className="profile-page-shell"
    >
      <HelpContactForm
        name={prefill.name}
        email={prefill.email}
        planLabel={planLabel}
      />
    </CaptainPageShell>
  );
}
