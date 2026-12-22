import {
  buildSettingsBillingBitcoinLoginHref,
  buildSettingsBillingHref,
} from "@captain/billing-shared";
import { ArrowLeft } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { BtcpayCheckoutPanel } from "@/components/captain/settings/btcpay-checkout-panel";
import { getSession } from "@/lib/auth/session";
import { AUTH_TEXT_LINK_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { isSovereign } from "@/lib/deployment/mode";
import { getPrimaryHouseholdForUser } from "@/lib/entitlements/household";
import { cn } from "@/lib/utils";

type BitcoinPayPageProps = {
  searchParams: Promise<{ invoice?: string }>;
};

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages.settingsBillingBitcoin");
  return { title: t("title"), description: t("description") };
}

export default async function BitcoinPayPage({
  searchParams,
}: BitcoinPayPageProps) {
  const [session, params] = await Promise.all([getSession(), searchParams]);
  const userId = session?.user?.id;
  const invoiceId = params.invoice?.trim() ?? "";
  if (!userId) {
    redirect(buildSettingsBillingBitcoinLoginHref(invoiceId));
  }

  if (isSovereign()) {
    redirect("/settings/support");
  }

  const [household, t] = await Promise.all([
    getPrimaryHouseholdForUser(userId),
    getTranslations("pages.settingsBillingBitcoin"),
  ]);
  if (!household) redirect("/bridge");

  return (
    <CaptainPageShell
      title={t("title")}
      titleCompact={t("titleCompact")}
      description={t("shellDescription")}
      infoTip={t("shellInfo")}
      compact
      showDescription
      className="profile-page-shell"
      actions={
        <Link
          href={buildSettingsBillingHref()}
          className={cn(
            AUTH_TEXT_LINK_MUTED_CLASS,
            "inline-flex h-11 items-center gap-1.5 no-underline",
          )}
          data-testid="btcpay-checkout-back"
        >
          <ArrowLeft className="size-4" aria-hidden />
          {t("back")}
        </Link>
      }
    >
      <BtcpayCheckoutPanel invoiceId={invoiceId} />
    </CaptainPageShell>
  );
}
