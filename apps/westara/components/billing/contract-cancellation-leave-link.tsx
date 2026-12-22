"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import {
  cancellationLeaveHref,
  shouldPopCancellationHistory,
} from "@/lib/billing/contract-cancellation-leave";
import { AUTH_TEXT_LINK_MUTED_CLASS } from "@/lib/captain/auth/auth-conversion-ui-shared";
import { canPopCaptainMobileHistory } from "@/lib/captain/nav/captain-mobile-back-shared";
import { cn } from "@/lib/utils";

/**
 * Leaves /kuendigen without submitting. The statutory “Jetzt kündigen”
 * button stays on the page; this link does not gate it.
 */
export function CancellationLeaveLink({
  signedIn,
  label = "leave",
}: {
  signedIn: boolean;
  /** `back` sits above the title. `leave` sits under the submit button. */
  label?: "back" | "leave";
}) {
  const t = useTranslations("kuendigen");
  const router = useRouter();
  const href = cancellationLeaveHref(signedIn);

  return (
    <Link
      href={href}
      data-testid={label === "back" ? "kuendigen-back" : "kuendigen-leave"}
      className={cn(
        AUTH_TEXT_LINK_MUTED_CLASS,
        "captain-focus-ring inline-flex min-h-11 items-center",
      )}
      onClick={(event) => {
        if (
          event.button !== 0 ||
          event.metaKey ||
          event.ctrlKey ||
          event.shiftKey ||
          event.altKey
        ) {
          return;
        }
        const pop = shouldPopCancellationHistory({
          historyLength: window.history.length,
          referrer: document.referrer,
          origin: window.location.origin,
          captainStackCanPop: canPopCaptainMobileHistory(),
        });
        if (!pop) return;
        event.preventDefault();
        router.back();
      }}
    >
      {t(label)}
    </Link>
  );
}
