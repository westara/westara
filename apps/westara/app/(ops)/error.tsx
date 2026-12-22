"use client";

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { Button } from "@/components/ui/button";
import { reportException } from "@/lib/observability/report-exception";

export default function OpsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const t = useTranslations("common.error");

  useEffect(() => {
    reportException(error, {
      route: "ops-error",
      tags: error.digest ? { digest: error.digest } : undefined,
    });
  }, [error]);

  return (
    <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 px-6 pb-[env(safe-area-inset-bottom)] text-center">
      <AlertTriangle className="size-10 text-[var(--captain-crimson)]" />
      <div>
        <h1 className="font-[family-name:var(--font-captain-display)] text-lg font-semibold">
          {t("title")}
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          {error.message || t("segmentFallback")}
        </p>
        {error.digest ? (
          <p className="mt-2 font-mono text-[10px] text-muted-foreground/70">
            {t("requestRef", { requestId: error.digest })}
          </p>
        ) : null}
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
        <Button
          className="captain-touch w-full sm:w-auto"
          onClick={() => retry()}
        >
          {t("tryAgain")}
        </Button>
        <Button
          variant="outline"
          className="captain-touch w-full sm:w-auto"
          render={<a href="/ops" />}
        >
          {t("backToOps")}
        </Button>
      </div>
    </div>
  );
}
