"use client";

import { CONTRACT_ACTION_PATHS } from "@captain/marketing-shared";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { formatContractDate } from "@/lib/billing/contract-request-email-shared";
import type { ContractWindowSnapshot } from "@/lib/billing/contract-window-shared";

const LINK_CLASS =
  "captain-touch inline-flex min-h-11 items-center text-sm font-medium text-[var(--captain-gold)] underline-offset-2 hover:underline";

/**
 * Load the withdrawal-window hint. A 503 (read failure) throws so the card
 * shows retry copy and the miss is not cached as a fresh "no hint".
 */
export async function fetchContractWindow(
  fetchImpl: typeof fetch,
): Promise<ContractWindowSnapshot | null> {
  const res = await fetchImpl("/api/billing/contract-window");
  if (res.status === 503) throw new Error("CONTRACT_WINDOW_UNAVAILABLE");
  if (!res.ok) return null;
  const json = (await res.json()) as { window?: ContractWindowSnapshot };
  return json.window ?? null;
}

/**
 * Billing settings entry to the public § 312k / § 356a pages. Withdrawal-window
 * status is informational only — both links always work, logged in or not.
 */
export function ContractActionsCard() {
  const t = useTranslations("contractRequests.billing");
  const locale = useLocale();
  const { data, isError } = useQuery({
    queryKey: ["billing-contract-window"],
    queryFn: () => fetchContractWindow(fetch),
    staleTime: 5 * 60_000,
    retry: false,
  });

  // A failed hint shows nothing: both links work without it.
  const hint = isError
    ? null
    : data?.hasPaidContract && data.status === "within" && data.endsAt
      ? t("withdrawWindowOpen", {
          date: formatContractDate(data.endsAt, locale),
        })
      : data?.hasPaidContract && data.status === "outside_window"
        ? t("withdrawWindowLate")
        : null;

  return (
    <section
      aria-labelledby="contract-actions-title"
      className="billing-panel p-4 sm:p-5"
    >
      <h2 id="contract-actions-title" className="text-sm font-semibold">
        {t("title")}
      </h2>
      <p className="mt-1 text-sm leading-relaxed text-pretty text-muted-foreground">
        {t("lead")}
      </p>
      {hint ? (
        <p className="mt-3 text-sm leading-relaxed text-pretty">{hint}</p>
      ) : null}
      <p className="mt-2 flex flex-wrap gap-x-5 gap-y-1">
        <Link href={CONTRACT_ACTION_PATHS.cancel} className={LINK_CLASS}>
          {t("cancelLink")}
        </Link>
        <Link href={CONTRACT_ACTION_PATHS.withdraw} className={LINK_CLASS}>
          {t("withdrawLink")}
        </Link>
      </p>
    </section>
  );
}
