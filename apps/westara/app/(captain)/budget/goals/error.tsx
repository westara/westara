"use client";

import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { useSplashAbort } from "@/components/captain/splash-b";
import { Button } from "@/components/ui/button";
import { reportException } from "@/lib/observability/report-exception";

/** Local load boundary only: leave session, empty, and global 404 chrome alone. */
export default function SavingsGoalsError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("error.recoverable");
  useSplashAbort();

  useEffect(() => {
    const requestId = (error as Error & { requestId?: unknown }).requestId;
    reportException(error, {
      route: "savings-goals-error",
      requestId: typeof requestId === "string" ? requestId.trim() : undefined,
      tags: error.digest ? { digest: error.digest } : undefined,
      extras: error.digest ? { digest: error.digest } : undefined,
    });
  }, [error]);

  return (
    <section
      role="alert"
      aria-labelledby="savings-goals-load-error"
      className="captain-page-constrained space-y-4 py-8"
    >
      <h1 id="savings-goals-load-error" className="text-lg font-semibold">
        {t("title")}
      </h1>
      <p className="max-w-md captain-type-meta text-muted-foreground">
        {t("body")}
      </p>
      <Button
        type="button"
        variant="gold"
        className="h-11 captain-touch"
        onClick={reset}
      >
        {t("cta")}
      </Button>
    </section>
  );
}
