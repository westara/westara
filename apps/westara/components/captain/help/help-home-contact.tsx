"use client";

import { MessageCircle } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";

import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { Button } from "@/components/ui/button";
import { earlyAccessFeedbackHref } from "@/lib/captain/core/early-access-shared";
import type { HelpContentResource } from "@/lib/captain/core/help-faq-loader";

const BILLING_PATH = "/settings/billing";

/**
 * Last row of Help home: how to reach a person, and the plan beside it.
 * The plan link comes from the catalog, so a deployment without billing has none.
 */
export function HelpHomeContact({
  resources,
}: {
  resources: readonly HelpContentResource[];
}) {
  const t = useTranslations("help.ui");
  const feedback = useOptionalFeedbackSheet();
  const plan = resources.find((resource) =>
    resource.href.startsWith(BILLING_PATH),
  );

  return (
    <section
      aria-labelledby="help-contact-heading"
      className="flex flex-wrap items-center justify-between gap-3"
      data-testid="help-home-contact"
    >
      <h2
        id="help-contact-heading"
        className="text-sm font-medium text-foreground"
      >
        {t("contactHeading")}
      </h2>
      <div className="flex flex-wrap items-center gap-2">
        {plan ? (
          <Button
            variant="ghost"
            nativeButton={false}
            render={<Link href={plan.href} />}
          >
            {plan.label}
          </Button>
        ) : null}
        {feedback ? (
          <Button
            type="button"
            variant="outline"
            onClick={() => feedback.openFeedback()}
          >
            <MessageCircle aria-hidden />
            {t("contactCta")}
          </Button>
        ) : (
          <Button
            variant="outline"
            nativeButton={false}
            render={<a href={earlyAccessFeedbackHref()} />}
          >
            <MessageCircle aria-hidden />
            {t("contactCta")}
          </Button>
        )}
      </div>
    </section>
  );
}
