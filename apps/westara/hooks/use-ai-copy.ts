"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

export function useAiCopy() {
  const t = useTranslations("aiCopy");

  return useMemo(
    () => ({
      defaultSuccess: t("defaultSuccess"),
      copyFailedTitle: t("copyFailedTitle"),
      copyFailedDescription: t("copyFailedDescription"),
    }),
    [t],
  );
}

export type AiCopy = ReturnType<typeof useAiCopy>;
