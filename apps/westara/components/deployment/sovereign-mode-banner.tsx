"use client";

import { Shield, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import { useDeployment } from "@/hooks/use-deployment";
import { SOVEREIGN_BANNER_DISMISSED_KEY } from "@/lib/onboarding/setup-shared";

const SOVEREIGN_BANNER_CHANGE = "captain-sovereign-banner-change";

function subscribeSovereignBanner(onStoreChange: () => void) {
  window.addEventListener("storage", onStoreChange);
  window.addEventListener(SOVEREIGN_BANNER_CHANGE, onStoreChange);
  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener(SOVEREIGN_BANNER_CHANGE, onStoreChange);
  };
}

function readSovereignBannerDismissed(): boolean {
  return window.localStorage.getItem(SOVEREIGN_BANNER_DISMISSED_KEY) === "1";
}

/** SSR: hide banner (treat as dismissed) so first paint matches. */
function getServerDismissed(): boolean {
  return true;
}

export function SovereignModeBanner() {
  const runtime = useDeployment();
  const t = useTranslations("nav.userMenu.sovereignBanner");
  const dismissed = useSyncExternalStore(
    subscribeSovereignBanner,
    readSovereignBannerDismissed,
    getServerDismissed,
  );

  if (!runtime.showSovereignBanner || dismissed) return null;

  return (
    <div
      className="flex items-center gap-2 border-b border-border/60 px-4 py-1 text-sm text-muted-foreground"
      role="status"
      data-captain-toast-banner=""
    >
      <Shield className="size-4 shrink-0" aria-hidden />
      <p className="min-w-0 flex-1">
        <span className="font-medium text-foreground">{t("title")}</span>
        {" · "}
        {t("body")}
        {runtime.donationsEnabled ? (
          <>
            {" "}
            <Link
              href="/settings/support"
              className="text-foreground underline underline-offset-2"
            >
              {t("supportLink")}
            </Link>
          </>
        ) : null}
      </p>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="captain-touch shrink-0"
        aria-label={t("dismissAria")}
        onClick={() => {
          window.localStorage.setItem(SOVEREIGN_BANNER_DISMISSED_KEY, "1");
          window.dispatchEvent(new Event(SOVEREIGN_BANNER_CHANGE));
        }}
      >
        <X className="size-4" aria-hidden />
      </Button>
    </div>
  );
}
