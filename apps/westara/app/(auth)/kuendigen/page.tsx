import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ContractCancellationForm } from "@/components/billing/contract-cancellation-form";
import { CancellationLeaveLink } from "@/components/billing/contract-cancellation-leave-link";
import { getSession } from "@/lib/auth/session";
import { loadCancellationPrefill } from "@/lib/billing/contract-cancellation";
import { isSovereign } from "@/lib/deployment/mode";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("kuendigen");
  return { title: t("title"), robots: { index: false, follow: false } };
}

/** Public §312k page. Works without a session. No retention wall. */
export default async function KuendigenPage() {
  // Westara GbR's customers only; a self-hosted install has no such contracts.
  if (isSovereign()) notFound();
  const t = await getTranslations("kuendigen");
  const session = await getSession();
  const userId = session?.user?.id;
  let prefill = null;
  if (userId) {
    try {
      prefill = await loadCancellationPrefill(userId);
    } catch {
      // The public page still has to render. Prefill is optional.
      prefill = null;
    }
  }

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <CancellationLeaveLink signedIn={Boolean(userId)} label="back" />
      <h1 className="mt-4 text-base font-semibold text-foreground">
        {t("title")}
      </h1>
      <ContractCancellationForm prefill={prefill} signedIn={Boolean(userId)} />
    </main>
  );
}
