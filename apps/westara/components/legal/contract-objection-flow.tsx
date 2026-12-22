"use client";

import { useTranslations } from "next-intl";
import { useState } from "react";

import { AuthConversionFormHeader } from "@/components/auth/auth-conversion-form-header";
import { AuthMarketingPageShell } from "@/components/auth/auth-site-chrome";
import { Button } from "@/components/ui/button";
import { MARKETING_PRIMARY_CTA_CLASS } from "@/lib/captain/auth/marketing-layout-shared";
import { cn } from "@/lib/utils";

type Result =
  | "reverted"
  | "blocked"
  | "needsOps"
  | "ended"
  | "recorded"
  | "invalid"
  | "expired"
  | "error";

const OUTCOME_TO_RESULT: Record<string, Result> = {
  reverted: "reverted",
  blocked: "blocked",
  needs_ops: "needsOps",
  ended: "ended",
  // Replayed link: neutral, reveals nothing about the current state.
  recorded: "recorded",
};

/**
 * "Das war ich nicht" (Legal NOTES §9). The link from the receipt e-mail
 * opens this page; the objection is only recorded on an explicit click (a
 * GET would be triggered by mail scanners). No login.
 */
export function ContractObjectionFlow({ token }: { token: string | null }) {
  const t = useTranslations("contractRequests.objection");
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<Result | null>(token ? null : "invalid");

  async function onConfirm() {
    setSubmitting(true);
    try {
      const res = await fetch("/api/legal/contract-objection", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      });
      const data = (await res.json().catch(() => null)) as {
        outcome?: string;
        code?: string;
      } | null;
      if (res.ok && data?.outcome) {
        setResult(OUTCOME_TO_RESULT[data.outcome] ?? "error");
      } else if (data?.code === "EXPIRED") {
        setResult("expired");
      } else if (data?.code === "INVALID") {
        setResult("invalid");
      } else {
        setResult("error");
      }
    } catch {
      setResult("error");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AuthMarketingPageShell
      activePage="contract"
      showSignUp={false}
      mutedBackground
    >
      <div className="auth-conversion auth-conversion--document marketing-hero-enter">
        <section className="auth-conversion-form">
          <div className="auth-conversion-form-inner">
            <AuthConversionFormHeader title={t("title")} subtitle={t("lead")} />
            {result ? (
              <p className="mt-6 text-sm" role="status">
                {t(result)}
              </p>
            ) : (
              <Button
                type="button"
                className={cn(MARKETING_PRIMARY_CTA_CLASS, "mt-6 w-full")}
                disabled={submitting}
                onClick={() => void onConfirm()}
              >
                {submitting ? t("submitting") : t("cta")}
              </Button>
            )}
          </div>
        </section>
      </div>
    </AuthMarketingPageShell>
  );
}
