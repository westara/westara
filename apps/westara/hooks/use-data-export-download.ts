"use client";

import { useTranslations } from "next-intl";
import { useCallback, useRef } from "react";

import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { downloadCaptainDataExport } from "@/lib/captain/profile/data-export-client";

/** "Download my data" from a menu row. A second click waits for the first. */
export function useDataExportDownload(): () => void {
  const t = useTranslations("household.export");
  const { localizeError } = useCaptainErrorToast();
  const running = useRef(false);

  return useCallback(() => {
    if (running.current) return;
    running.current = true;
    void downloadCaptainDataExport(
      { success: t("success"), failed: t("failed") },
      localizeError,
    ).finally(() => {
      running.current = false;
    });
  }, [localizeError, t]);
}
