"use client";

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { NoticeView } from "@/components/captain/notices/notice-views";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatDateMedium } from "@/lib/captain/core/formatters";

/** Closed in this visit: a cached page must not bring the note back. */
const closedEndDates = new Set<string>();

/**
 * The last days of the Solo signup trial, as one quiet line: when it ends and
 * that the household goes on with Kostenlos. The server decides when it shows.
 */
export function BridgeTrialReminder({ endsOn }: { endsOn: string }) {
  const t = useTranslations("notices");
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const [closed, setClosed] = useState(() => closedEndDates.has(endsOn));
  if (closed) return null;

  const title = t("trialEnding.title", {
    date: formatDateMedium(endsOn, formatLocale),
  });
  return (
    <NoticeView
      id="hint.trial-ending"
      kind="hint"
      placement="inline"
      icon="info"
      eyebrow={t("eyebrowHint")}
      regionLabel={`${t("regionHint")}. ${title}`}
      title={title}
      sentence={t("trialEnding.sentence")}
      alert={false}
      linkLabel={t("trialEnding.link")}
      onLink={() => router.push("/settings/billing")}
      dismissAria={`${t("dismiss")} – ${title}`}
      onDismiss={() => {
        closedEndDates.add(endsOn);
        setClosed(true);
        // A failed write only means the note returns on the next visit.
        void fetch("/api/billing/signup-trial/reminder-dismiss", {
          method: "POST",
          credentials: "same-origin",
          keepalive: true,
        }).catch(() => undefined);
      }}
    />
  );
}
