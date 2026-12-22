"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { LoanInputIssue } from "@/lib/captain/calculators/loan-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Copy for the loan calculator (`calculators.loan`). */
export function useLoanCalculatorCopy() {
  const t = useTranslations("calculators.loan");
  const tShared = useTranslations("calculators.shared");

  return useMemo(
    () => ({
      intro: t("intro"),
      inputsTitle: t("inputsTitle"),
      resultsTitle: t("resultsTitle"),
      mode: {
        aria: t("mode.aria"),
        term: t("mode.term"),
        payment: t("mode.payment"),
      },
      inputs: {
        principal: t("inputs.principal"),
        rate: t("inputs.rate"),
        rateHint: t("inputs.rateHint"),
        termYears: t("inputs.termYears"),
        termYearsHint: t("inputs.termYearsHint"),
        monthlyPayment: t("inputs.monthlyPayment"),
        monthlyPaymentHint: t("inputs.monthlyPaymentHint"),
        fixedYears: t("inputs.fixedYears"),
        fixedYearsHint: t("inputs.fixedYearsHint"),
      },
      issue: (issue: LoanInputIssue) => t(`issues.${issue}`),
      results: {
        payment: t("results.payment"),
        paymentHint: t("results.paymentHint"),
        duration: t("results.duration"),
        durationValue: (years: string) =>
          formatMessage(t.raw("results.durationValue"), { years }),
        durationHint: (months: string) =>
          formatMessage(t.raw("results.durationHint"), { months }),
        totalInterest: t("results.totalInterest"),
        totalInterestHint: t("results.totalInterestHint"),
        totalPaid: t("results.totalPaid"),
        totalPaidHint: t("results.totalPaidHint"),
        balanceAfterFixed: (years: string) =>
          formatMessage(t.raw("results.balanceAfterFixed"), { years }),
        balanceAfterFixedHint: (interest: string) =>
          formatMessage(t.raw("results.balanceAfterFixedHint"), { interest }),
      },
      chart: {
        title: t("chart.title"),
        interest: t("chart.interest"),
        repayment: t("chart.repayment"),
        aria: (years: string, interest: string) =>
          formatMessage(t.raw("chart.aria"), { years, interest }),
      },
      help: (() => {
        const about = (key: string, label: string) => ({
          text: t(`help.${key}`),
          ariaLabel: formatMessage(tShared.raw("about"), { label }),
        });
        return {
          rate: about("rate", t("inputs.rate")),
          payment: about("payment", t("results.payment")),
          balanceAfterFixed: about("balanceAfterFixed", t("table.balance")),
          chart: about("chart", t("chart.title")),
        };
      })(),
      fold: {
        showAll: (count: string) =>
          formatMessage(tShared.raw("showAllYears"), { count }),
        showLess: tShared("showFewerYears"),
      },
      table: {
        title: t("table.title"),
        year: t("table.year"),
        payment: t("table.payment"),
        interest: t("table.interest"),
        repayment: t("table.repayment"),
        balance: t("table.balance"),
      },
      formulasTitle: tShared("formulasTitle"),
      formulasLegend: t("formulasLegend"),
      disclaimer: t("disclaimer"),
    }),
    [t, tShared],
  );
}

export type LoanCalculatorCopy = ReturnType<typeof useLoanCalculatorCopy>;
