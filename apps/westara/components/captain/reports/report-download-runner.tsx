"use client";

import { useTranslations } from "next-intl";
import { useEffect, useRef } from "react";

import { downloadReport } from "@/components/captain/reports/report-download-client";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFamilyWealthCopy } from "@/hooks/use-family-wealth-copy";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import type { ReportDownloadPayload } from "@/lib/captain/reports/report-download-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

/**
 * Turns the loaded report into the PDF, once per click. Mounted only while a
 * download runs, so the Berichte page itself does not carry every copy bag.
 */
export function ReportDownloadRunner({
  payload,
  onDone,
}: {
  payload: ReportDownloadPayload;
  onDone: () => void;
}) {
  const t = useTranslations("reports.hub");
  const { locale } = useCaptainLocale();
  const accounts = useAccountsCopy();
  const budget = useBudgetCopy();
  const familyWealth = useFamilyWealthCopy();
  const fleet = useFleetCopy();
  const reports = useReportsCopy();
  const started = useRef<string | null>(null);

  useEffect(() => {
    if (started.current === payload.run) return;
    started.current = payload.run;
    void downloadReport({
      payload,
      locale,
      copy: { accounts, budget, familyWealth, fleet, reports },
    }).then((outcome) => {
      if (outcome === "done") toast.success(t("done"));
      else if (outcome === "empty") toast.message(t("empty"));
      else toast.error(t("failed"));
      onDone();
    });
  }, [
    accounts,
    budget,
    familyWealth,
    fleet,
    locale,
    onDone,
    payload,
    reports,
    t,
  ]);

  return null;
}
