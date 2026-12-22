"use client";

import { MessageCircle } from "lucide-react";
import { useTranslations } from "next-intl";

import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { earlyAccessFeedbackHref } from "@/lib/captain/core/early-access-shared";
import { cn } from "@/lib/utils";

type EarlyAccessFeedbackLineProps = {
  className?: string;
  /** Single line — no secondary lead sentence. */
  compact?: boolean;
};

const feedbackCtaClassName =
  "font-medium text-[var(--captain-gold-dim)] underline-offset-2 transition-colors hover:text-[var(--captain-gold)] hover:underline captain-focus-ring rounded-sm";

/**
 * Early-access feedback — opens in-app sheet when signed in, mailto fallback otherwise.
 * Copy via next-intl (`earlyAccess` namespace).
 */
export function EarlyAccessFeedbackLine({
  className,
  compact = false,
}: EarlyAccessFeedbackLineProps) {
  const t = useTranslations("earlyAccess");
  const feedback = useOptionalFeedbackSheet();

  const cta =
    feedback !== null ? (
      <button
        type="button"
        className={feedbackCtaClassName}
        onClick={() => feedback.openFeedback()}
      >
        {t("feedbackCta")}
      </button>
    ) : (
      <a href={earlyAccessFeedbackHref()} className={feedbackCtaClassName}>
        {t("feedbackCta")}
      </a>
    );

  return (
    <p
      className={cn("captain-type-meta text-muted-foreground", className)}
      data-early-access-feedback
    >
      <MessageCircle
        className="mr-1.5 inline size-3.5 align-text-bottom text-muted-foreground/80"
        aria-hidden
      />
      <span>{t("feedbackPrompt")}</span> {cta}
      {!compact ? (
        <span className="mt-1 block captain-type-meta text-muted-foreground/90">
          {t("feedbackLead")}
        </span>
      ) : null}
    </p>
  );
}
