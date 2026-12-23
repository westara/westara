"use client";

import { Shield, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useSyncExternalStore } from "react";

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
      className="border-b border-amber-600/25 bg-amber-500/8 px-4 py-2 text-sm text-amber-950 dark:border-amber-500/20 dark:bg-amber-500/8 dark:text-amber-100/90"
      role="status"
    >
      <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-3 gap-y-1">
        <Shield
          className="size-4 shrink-0 text-amber-700 dark:text-amber-400"
          aria-hidden
        />
        <span className="flex-1">
          <strong className="font-medium text-amber-950 dark:text-amber-50">
            {t("title")}
          </strong>
          {" — "}
          {t("body")}
        </span>
        {runtime.donationsEnabled ? (
          <Link
            href="/settings/support"
            className="text-amber-900 underline-offset-2 hover:text-amber-950 hover:underline dark:text-amber-300 dark:hover:text-amber-200"
          >
            {t("supportLink")}
          </Link>
        ) : null}
        <button
          type="button"
          className="captain-touch rounded-md p-1 text-amber-800/80 hover:text-amber-950 dark:text-amber-300/80 dark:hover:text-amber-100"
          aria-label={t("dismissAria")}
          onClick={() => {
            window.localStorage.setItem(SOVEREIGN_BANNER_DISMISSED_KEY, "1");
            window.dispatchEvent(new Event(SOVEREIGN_BANNER_CHANGE));
          }}
        >
          <X className="size-4" />
        </button>
      </div>
    </div>
  );
}
