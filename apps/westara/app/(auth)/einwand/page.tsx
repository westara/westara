import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { ContractObjectionFlow } from "@/components/legal/contract-objection-flow";
import { isSovereign } from "@/lib/deployment/mode";

/** "Das war ich nicht" — signed link from the § 312k / § 356a receipt. No login. */
export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("contractRequests.objection");
  return {
    title: t("metaTitle"),
    robots: { index: false, follow: false },
  };
}

export default async function EinwandPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string | string[] }>;
}) {
  // Westara GbR's customers only; a self-hosted install has no such contracts.
  if (isSovereign()) notFound();
  const { token } = await searchParams;
  return (
    <ContractObjectionFlow
      token={typeof token === "string" && token ? token : null}
    />
  );
}
