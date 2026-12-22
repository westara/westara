"use client";

import { AlertTriangle } from "lucide-react";
import { useTranslations } from "next-intl";
import { useEffect } from "react";

import { useSplashAbort } from "@/components/captain/splash-b";
import { Button } from "@/components/ui/button";
import { reportException } from "@/lib/observability/report-exception";

export default function CaptainError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  const t = useTranslations("common.error");
  useSplashAbort();

  useEffect(() => {
    console.error("[captain]", error);
    const maybeRequestId = (error as unknown as { requestId?: unknown })
      .requestId;
    reportException(error, {
      route: "captain-error",
      requestId:
        typeof maybeRequestId === "string" ? maybeRequestId.trim() : undefined,
      tags: error.digest ? { digest: error.digest } : undefined,
      extras: error.digest ? { digest: error.digest } : undefined,
    });
  }, [error]);

  const maybeRequestId = (error as unknown as { requestId?: unknown })
    .requestId;
  const reference =
    error.digest?.trim() ||
    (typeof maybeRequestId === "string" ? maybeRequestId.trim() : "");

  return (
    <div className="fleet-atmosphere flex min-h-[50vh] flex-col items-center justify-center gap-4 px-6 pb-[env(safe-area-inset-bottom)] text-center">
      <AlertTriangle className="size-10 text-[var(--captain-crimson)]" />
      <div>
        <h1 className="font-[family-name:var(--font-captain-display)] text-lg font-semibold">
          {t("title")}
        </h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          {/* A server error's message is React's English digest text in
              production: the translated line reads better (2026-12-22). */}
          {error.digest || !error.message ? t("fallback") : error.message}
        </p>
        {reference ? (
          <p className="mt-2 font-mono text-[10px] text-muted-foreground/70">
            {t("requestRef", { requestId: reference })}
          </p>
        ) : null}
      </div>
      <div className="flex w-full max-w-xs flex-col gap-2 sm:max-w-none sm:flex-row sm:justify-center">
        <Button
          className="captain-touch w-full sm:w-auto"
          onClick={() => reset()}
        >
          {t("tryAgain")}
        </Button>
        <Button
          variant="outline"
          className="captain-touch w-full sm:w-auto"
          render={<a href="/bridge" />}
        >
          {t("backToBridge")}
        </Button>
      </div>
    </div>
  );
}
