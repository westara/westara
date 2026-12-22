"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { FireInputIssue } from "@/lib/captain/calculators/fire-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Copy for the FIRE calculator (`calculators.fire`). */
export function useFireReportCopy() {
  const t = useTranslations("calculators.fire");
  const tShared = useTranslations("calculators.shared");
  const tNav = useTranslations("nav.items");

  return useMemo(
    () => ({
      intro: t("intro"),
      inputsTitle: t("inputsTitle"),
      resultsTitle: t("resultsTitle"),
      basis: {
        aria: t("basis.aria"),
        liquid: t("basis.liquid"),
        withSachwerte: t("basis.withSachwerte"),
        hint: (amount: string) =>
          formatMessage(t.raw("basis.hint"), { amount }),
      },
      incomplete: t("incomplete"),
      inputs: {
        annualSpend: t("inputs.annualSpend"),
        annualSpendFill: t("inputs.annualSpendFill"),
        annualSpendFillAria: t("inputs.annualSpendFillAria"),
        annualSpendHint: (months: number, amount: string) =>
          formatMessage(t.raw("inputs.annualSpendHint"), {
            months: String(months),
            amount,
          }),
        annualSpendNoData: t("inputs.annualSpendNoData"),
        monthlySaving: t("inputs.monthlySaving"),
        monthlySavingFill: t("inputs.monthlySavingFill"),
        monthlySavingFillAria: t("inputs.monthlySavingFillAria"),
        monthlySavingHint: (amount: string) =>
          formatMessage(t.raw("inputs.monthlySavingHint"), { amount }),
        withdrawalRate: t("inputs.withdrawalRate"),
        withdrawalRateHint: t("inputs.withdrawalRateHint"),
        realReturn: t("inputs.realReturn"),
        realReturnHint: t("inputs.realReturnHint"),
        targetYears: t("inputs.targetYears"),
        targetYearsHint: t("inputs.targetYearsHint"),
      },
      issue: (issue: FireInputIssue) => t(`issues.${issue}`),
      results: {
        target: t("results.target"),
        targetHint: t("results.targetHint"),
        gap: t("results.gap"),
        gapHint: t("results.gapHint"),
        years: t("results.years"),
        yearsHint: t("results.yearsHint"),
        yearsValue: (years: string) =>
          formatMessage(t.raw("results.yearsValue"), { years }),
        reached: t("results.reached"),
        never: t("results.never"),
        beyond: (max: number) =>
          formatMessage(t.raw("results.beyond"), { max: String(max) }),
        monthlyNeeded: (years: string) =>
          formatMessage(t.raw("results.monthlyNeeded"), { years }),
        monthlyNeededHint: t("results.monthlyNeededHint"),
      },
      cards: {
        reserve: t("cards.reserve"),
        reserveValue: (months: string) =>
          formatMessage(t.raw("cards.reserveValue"), { months }),
        reserveHint: t("cards.reserveHint"),
        reserveNoData: t("cards.reserveNoData"),
        title: t("cards.title"),
        details: t("cards.details"),
        reserveCash: t("cards.reserveCash"),
        reserveSpending: t("cards.reserveSpending"),
        feesOnTrades: t("cards.feesOnTrades"),
        feesBookings: t("cards.feesBookings"),
        byAccount: t("cards.byAccount"),
        otherAccounts: (count: string) =>
          formatMessage(t.raw("cards.otherAccounts"), { count }),
        feesLogNote: (years: string) =>
          formatMessage(t.raw("cards.feesLogNote"), {
            page: tNav("logbook"),
            years,
          }),
        fees: t("cards.fees"),
        feesHint: (pct: string, date: string) =>
          formatMessage(t.raw("cards.feesHint"), { pct, date }),
        feesHintNoInvested: (date: string) =>
          formatMessage(t.raw("cards.feesHintNoInvested"), { date }),
      },
      formulasTitle: tShared("formulasTitle"),
      formulasLegend: t("formulasLegend"),
      disclaimer: t("disclaimer"),
    }),
    [t, tShared, tNav],
  );
}

export type FireReportCopy = ReturnType<typeof useFireReportCopy>;
