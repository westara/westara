"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";

import { CaptainNoticeLine } from "@/components/captain/captain-notice-line";
import {
  bindForgotPasswordBannerUserIdSilent,
  readForgotPasswordBannerVisible,
  readForgotPasswordBannerVisibleServer,
  subscribeForgotPasswordBanner,
  writeForgotPasswordBanner,
} from "@/lib/auth/forgot-password-banner-shared";
import {
  FORGOT_PASSWORD_QUERY,
  profilePasswordSettingsHref,
} from "@/lib/auth/forgot-password-shared";

/**
 * Shown only after a sign-in link that was requested from “Forgot your
 * password?”. The flag is stored for this captain in this tab. A later link
 * sets it again. The query stays until the user id is bound, so the flag is
 * never written to a shared browser key.
 */
export function ForgotPasswordBanner({ userId }: { userId?: string | null }) {
  if (typeof window !== "undefined") {
    bindForgotPasswordBannerUserIdSilent(userId ?? null);
  }
  const t = useTranslations("auth.login");
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const visible = useSyncExternalStore(
    subscribeForgotPasswordBanner,
    readForgotPasswordBannerVisible,
    readForgotPasswordBannerVisibleServer,
  );

  useEffect(() => {
    if (searchParams.get(FORGOT_PASSWORD_QUERY) !== "1") return;
    if (!userId?.trim()) return;
    writeForgotPasswordBanner("show");
    const params = new URLSearchParams(searchParams.toString());
    params.delete(FORGOT_PASSWORD_QUERY);
    const next = params.toString();
    router.replace(next ? `${pathname}?${next}` : pathname, { scroll: false });
  }, [pathname, router, searchParams, userId]);

  if (!visible) return null;

  return (
    <CaptainNoticeLine
      text={t("setPasswordBanner")}
      action={t("setPasswordAction")}
      href={profilePasswordSettingsHref()}
      closeLabel={t("dismissSetPassword")}
      onClose={() => writeForgotPasswordBanner("dismiss")}
    />
  );
}
