"use client";

import {
  type MarketingLocale,
  marketingCookieConsentCopy,
} from "@captain/marketing-shared";
import { useLocale } from "next-intl";
import { type MouseEvent, useEffect, useSyncExternalStore } from "react";
import { useMarketingLegalHrefs } from "@/hooks/use-marketing-legal-hrefs";
import {
  PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
  readProductCookieConsent,
  resetProductCookieConsent,
  writeProductCookieConsent,
} from "@/lib/captain/cookie-consent";
import {
  CAPTAIN_CONSENT_READY_ATTR,
  wasConsentClickHandledByBootstrap,
} from "@/lib/captain/cookie-consent-bootstrap-script";
import { cn } from "@/lib/utils";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

type BannerState = "show" | "hidden";

function chooseConsent(
  event: MouseEvent<HTMLButtonElement>,
  value: "essential" | "all",
) {
  // The inline click handler already wrote + dispatched this click.
  if (wasConsentClickHandledByBootstrap(event.nativeEvent)) return;
  writeProductCookieConsent(value);
}

function toMarketingLocale(locale: string): MarketingLocale {
  return locale === "de" ? "de" : "en";
}

function subscribeProductConsent(onStoreChange: () => void) {
  window.addEventListener(PRODUCT_COOKIE_CONSENT_CHANGE_EVENT, onStoreChange);
  return () =>
    window.removeEventListener(
      PRODUCT_COOKIE_CONSENT_CHANGE_EVENT,
      onStoreChange,
    );
}

function getProductConsentSnapshot(): BannerState {
  return readProductCookieConsent() ? "hidden" : "show";
}

/**
 * Server HTML and the hydration pass render the banner (it is the mobile LCP
 * on /login). Returning visitors: the head bootstrap sets
 * `html[data-captain-consent="stored"]` and CSS hides it until the client
 * snapshot renders null.
 */
function getProductConsentServerSnapshot(): BannerState {
  return "show";
}

export function CookieConsentBar() {
  const deployment = useOptionalDeploymentRuntime();
  const isSovereign = deployment?.mode === "sovereign";
  const locale = toMarketingLocale(useLocale());
  const copy = marketingCookieConsentCopy(locale);
  const privacyHref = useMarketingLegalHrefs().privacyHref;
  const state = useSyncExternalStore(
    subscribeProductConsent,
    getProductConsentSnapshot,
    getProductConsentServerSnapshot,
  );

  useEffect(() => {
    if (isSovereign) return;
    // Hydrated: React onClick owns banner clicks from here on.
    document.documentElement.setAttribute(CAPTAIN_CONSENT_READY_ATTR, "");
  }, [isSovereign]);

  if (isSovereign || state !== "show") return null;

  return (
    <div
      className={cn(
        // Below sheets/dialogs (z-50), above Import FAB (z-40) so Ask/Explain
        // footers stay clickable on first visit.
        "captain-cookie-consent fixed inset-x-0 bottom-0 z-[45] border-t border-border/60",
        "bg-background/95 px-4 py-3 shadow-[0_-8px_32px_hsl(0_0%_0%_/_0.08)] backdrop-blur-md",
        "pb-[max(0.75rem,env(safe-area-inset-bottom))]",
      )}
      data-testid="product-cookie-consent"
      role="dialog"
      aria-label={copy.ariaLabel}
      aria-live="polite"
    >
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold tracking-tight text-foreground">
            {copy.title}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            {copy.body}{" "}
            <a
              href={privacyHref}
              className="underline-offset-2 hover:text-foreground hover:underline"
              target="_blank"
              rel="noopener noreferrer"
            >
              {copy.privacyLink}
              <span className="sr-only">
                {" "}
                (
                {locale === "de" ? "Öffnet in neuem Tab" : "Opens in a new tab"}
                )
              </span>
            </a>
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
          <button
            type="button"
            className="captain-touch h-10 rounded-md border border-border bg-background px-3 text-sm font-medium text-foreground hover:bg-muted/50"
            data-captain-consent-choice="essential"
            onClick={(event) => chooseConsent(event, "essential")}
          >
            {copy.essentialOnly}
          </button>
          <button
            type="button"
            className="captain-touch h-10 rounded-md captain-bg-gold captain-bg-gold-hover captain-text-on-gold px-3 text-sm font-semibold"
            data-captain-consent-choice="all"
            onClick={(event) => chooseConsent(event, "all")}
          >
            {copy.acceptAll}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Re-open banner from settings / help if needed. */
export function ProductCookieSettingsButton({
  className,
  label,
}: {
  className?: string;
  label: string;
}) {
  return (
    <button
      type="button"
      className={className}
      onClick={() => resetProductCookieConsent()}
    >
      {label}
    </button>
  );
}
