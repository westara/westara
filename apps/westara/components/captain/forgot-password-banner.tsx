"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useEffect, useSyncExternalStore } from "react";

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
    <div
      className="border-b border-border/80 bg-background px-4 py-2.5"
      role="status"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-2">
        <p className="min-w-0 flex-1 text-sm leading-snug text-foreground">
          {t("setPasswordBanner")}
        </p>
        <Link
          href={profilePasswordSettingsHref()}
          className="captain-touch inline-flex items-center text-sm font-medium text-foreground underline-offset-2 hover:underline"
        >
          {t("setPasswordAction")}
        </Link>
        <button
          type="button"
          className="captain-touch inline-flex items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
          aria-label={t("dismissSetPassword")}
          onClick={() => writeForgotPasswordBanner("dismiss")}
        >
          <X className="size-4" aria-hidden />
        </button>
      </div>
    </div>
  );
}
