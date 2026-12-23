import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { inspectCancellationConfirmToken } from "@/lib/billing/contract-cancellation-confirm";
import { isSovereign } from "@/lib/deployment/mode";

type PageProps = {
  searchParams: Promise<{
    token?: string | string[];
    result?: string | string[];
  }>;
};

function firstParam(value: string | string[] | undefined): string {
  if (typeof value === "string") return value;
  if (Array.isArray(value) && typeof value[0] === "string") return value[0];
  return "";
}

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("kuendigen");
  return {
    title: t("confirmTitle"),
    robots: { index: false, follow: false },
    referrer: "no-referrer",
  };
}

/** Confirm page. GET does not call Stripe. The button POSTs once. */
export default async function CancellationConfirmPage({
  searchParams,
}: PageProps) {
  // Westara GbR's customers only; a self-hosted install has no such contracts.
  if (isSovereign()) notFound();
  const params = await searchParams;
  const result = firstParam(params.result).trim();
  const token = firstParam(params.token).trim();
  const t = await getTranslations("kuendigen");
  const peek =
    result === "confirmed" || result === "already" || result === "invalid"
      ? result
      : token
        ? await inspectCancellationConfirmToken(token)
        : "invalid";
  const status =
    peek === "confirmed"
      ? t("confirmDone")
      : peek === "already"
        ? t("confirmUsed")
        : peek === "invalid"
          ? t("confirmInvalid")
          : null;

  return (
    <main className="mx-auto w-full max-w-md px-4 py-10 pb-[max(2.5rem,env(safe-area-inset-bottom))]">
      <h1 className="text-base font-semibold text-foreground">
        {t("confirmTitle")}
      </h1>
      {peek === "pending" ? (
        <>
          <p className="mt-4 text-base text-pretty text-foreground">
            {t("confirmBody")}
          </p>
          <form
            method="post"
            action="/api/billing/cancellations/confirm"
            className="mt-6"
          >
            <input type="hidden" name="token" value={token} />
            <button
              type="submit"
              className="captain-button captain-button-gold captain-touch h-11 w-full"
            >
              {t("confirmCta")}
            </button>
          </form>
        </>
      ) : (
        <p className="mt-4 text-base text-pretty text-foreground" role="status">
          {status}
        </p>
      )}
    </main>
  );
}
