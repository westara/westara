"use client";

import { useTranslations } from "next-intl";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";

type CaptainPageInfoTipProps = {
  text: string;
};

export function CaptainPageInfoTip({ text }: CaptainPageInfoTipProps) {
  const t = useTranslations("common.shell");

  return (
    <CaptainInfoTip
      text={text}
      ariaLabel={t("pageInfoAria")}
      className="captain-touch size-11 text-muted-foreground sm:size-6"
    />
  );
}
