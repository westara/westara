"use client";

import { useTranslations } from "next-intl";

import { NoticeView } from "@/components/captain/notices/notice-views";

/** Same action notice as sync, payment, and import review. */
export function ImportLaneOffer({
  title,
  sentence,
  actionLabel,
  onAccept,
  onLater,
}: {
  title: string;
  sentence: string;
  actionLabel: string;
  onAccept: () => void;
  onLater: () => void;
}) {
  const t = useTranslations("notices");
  const heading = title.replace(/\.$/u, "");
  return (
    <NoticeView
      id="import-lane"
      kind="action"
      placement="inline"
      icon="file"
      eyebrow={t("eyebrowAction")}
      title={heading}
      sentence={sentence}
      alert
      regionLabel={`${t("regionAction")}. ${heading}`}
      actionLabel={actionLabel}
      laterLabel={t("later")}
      laterAria={`${t("later")} — ${heading}`}
      onAction={onAccept}
      onLater={onLater}
    />
  );
}
