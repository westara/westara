import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ContractRequestFlow } from "@/components/legal/contract-request-flow";
import { isSovereign } from "@/lib/deployment/mode";

/**
 * Public § 356a BGB withdrawal function. No login, no session
 * redirect: signed-in users see the same form (the law requires one path).
 */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("contractRequests.meta");
  return {
    title: t("withdrawTitle"),
    description: t("withdrawDescription"),
    robots: { index: true, follow: true },
  };
}

export default function WiderrufenPage() {
  // Westara GbR's customers only; a self-hosted install has no such contracts.
  if (isSovereign()) notFound();
  return <ContractRequestFlow type="withdraw" />;
}
