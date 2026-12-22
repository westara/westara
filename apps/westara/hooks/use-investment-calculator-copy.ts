"use client";

import { useTranslations } from "next-intl";
import { useMemo } from "react";

import type { InvestmentInputIssue } from "@/lib/captain/calculators/investment-shared";
import { formatMessage } from "@/lib/i18n/message-format";

/** Copy for the investment calculator (`calculators.investment`). */
export function useInvestmentCalculatorCopy() {
  const t = useTranslations("calculators.investment");
  const tShared = useTranslations("calculators.shared");

  return useMemo(
    () => ({
      intro: t("intro"),
      inputsTitle: t("inputsTitle"),
      resultsTitle: t("resultsTitle"),
      sections: {
        financing: t("sections.financing"),
        inflows: t("sections.inflows"),
        valuation: t("sections.valuation"),
        sensitivity: t("sections.sensitivity"),
      },
      inflowMode: {
        aria: t("inflowMode.aria"),
        steady: t("inflowMode.steady"),
        perYear: t("inflowMode.perYear"),
      },
      discountBasis: {
        aria: t("discountBasis.aria"),
        equity: t("discountBasis.equity"),
        wacc: t("discountBasis.wacc"),
        equityHint: t("discountBasis.equityHint"),
        waccHint: t("discountBasis.waccHint"),
      },
      inputs: {
        investment: t("inputs.investment"),
        investmentHint: t("inputs.investmentHint"),
        loanShare: t("inputs.loanShare"),
        loanShareHint: t("inputs.loanShareHint"),
        loanRate: t("inputs.loanRate"),
        loanRateHint: t("inputs.loanRateHint"),
        loanTerm: t("inputs.loanTerm"),
        loanTermHint: t("inputs.loanTermHint"),
        bankFee: t("inputs.bankFee"),
        bankFeeHint: t("inputs.bankFeeHint"),
        annualInflow: t("inputs.annualInflow"),
        annualInflowHint: t("inputs.annualInflowHint"),
        years: t("inputs.years"),
        yearsHint: t("inputs.yearsHint"),
        growth: t("inputs.growth"),
        growthHint: t("inputs.growthHint"),
        residual: t("inputs.residual"),
        residualHint: t("inputs.residualHint"),
        perYearHint: t("inputs.perYearHint"),
        perYearNeedsYears: t("inputs.perYearNeedsYears"),
        perYearLabel: (year: string) =>
          formatMessage(t.raw("inputs.perYearLabel"), { year }),
        costOfEquity: t("inputs.costOfEquity"),
        costOfEquityHint: t("inputs.costOfEquityHint"),
        taxRate: t("inputs.taxRate"),
        taxRateHint: t("inputs.taxRateHint"),
        sensitivityHint: t("inputs.sensitivityHint"),
        sensitivityFrom: t("inputs.sensitivityFrom"),
        sensitivityTo: t("inputs.sensitivityTo"),
        sensitivitySteps: t("inputs.sensitivitySteps"),
      },
      issue: (issue: InvestmentInputIssue) => t(`issues.${issue}`),
      results: {
        equity: t("results.equity"),
        equityHint: (loan: string, fee: string) =>
          formatMessage(t.raw("results.equityHint"), { loan, fee }),
        equityHintNoFee: (loan: string) =>
          formatMessage(t.raw("results.equityHintNoFee"), { loan }),
        equityHintNoLoan: t("results.equityHintNoLoan"),
        payment: t("results.payment"),
        paymentHint: (interest: string) =>
          formatMessage(t.raw("results.paymentHint"), { interest }),
        npv: t("results.npv"),
        npvHint: t("results.npvHint"),
        irr: t("results.irr"),
        irrHint: t("results.irrHint"),
        irrNone: t("results.irrNone"),
        irrNoneHint: t("results.irrNoneHint"),
        wacc: t("results.wacc"),
        waccHint: (rate: string) =>
          formatMessage(t.raw("results.waccHint"), { rate }),
        payback: t("results.payback"),
        paybackValue: (years: string) =>
          formatMessage(t.raw("results.paybackValue"), { years }),
        paybackNever: (years: string) =>
          formatMessage(t.raw("results.paybackNever"), { years }),
        paybackHint: t("results.paybackHint"),
        totalNet: t("results.totalNet"),
        totalNetHint: t("results.totalNetHint"),
      },
      chart: {
        title: t("chart.title"),
        net: t("chart.net"),
        cumulative: t("chart.cumulative"),
        aria: (years: string, total: string) =>
          formatMessage(t.raw("chart.aria"), { years, total }),
      },
      sensitivity: {
        title: t("sensitivity.title"),
        growth: t("sensitivity.growth"),
        npv: t("sensitivity.npv"),
        irr: t("sensitivity.irr"),
        yours: t("sensitivity.yours"),
      },
      help: (() => {
        const about = (key: string, label: string) => ({
          text: t(`help.${key}`),
          ariaLabel: formatMessage(tShared.raw("about"), { label }),
        });
        return {
          investment: about("investment", t("inputs.investment")),
          loanShare: about("loanShare", t("inputs.loanShare")),
          loanRate: about("loanRate", t("inputs.loanRate")),
          bankFee: about("bankFee", t("inputs.bankFee")),
          annualInflow: about("annualInflow", t("inputs.annualInflow")),
          growth: about("growth", t("inputs.growth")),
          costOfEquity: about("costOfEquity", t("inputs.costOfEquity")),
          taxRate: about("taxRate", t("inputs.taxRate")),
          npv: about("npv", t("results.npv")),
          irr: about("irr", t("results.irr")),
          wacc: about("wacc", t("results.wacc")),
          equity: about("equity", t("results.equity")),
          payment: about("payment", t("results.payment")),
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
        start: t("table.start"),
        inflow: t("table.inflow"),
        debtService: t("table.debtService"),
        net: t("table.net"),
        cumulative: t("table.cumulative"),
      },
      formulasTitle: tShared("formulasTitle"),
      formulasLegend: t("formulasLegend"),
      disclaimer: t("disclaimer"),
    }),
    [t, tShared],
  );
}

export type InvestmentCalculatorCopy = ReturnType<
  typeof useInvestmentCalculatorCopy
>;
