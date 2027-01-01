/**
 * Verdict and takeaways for each report. Every line is worked out from figures
 * the report already prints; a line whose figures are missing is left out.
 */

import {
  fillPdfCopy,
  type ReportPdfCopy,
} from "@/lib/captain/reports/pdf/design/pdf-copy";
import {
  reportPdfFormatDay,
  reportPdfFormatEur,
  reportPdfFormatMonth,
  reportPdfFormatPct,
  reportPdfFormatShare,
  reportPdfFormatSignedEur,
  reportPdfLocaleString,
} from "@/lib/captain/reports/pdf/report-pdf-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { numberFormatLocale } from "@/lib/i18n/config";

export type PdfInsights = {
  verdict: string | null;
  takeaways: string[];
};

export type PdfFormat = {
  locale: CaptainLocale;
  /** Amount without a sign; whole units by default. */
  money: (value: number | null | undefined, precise?: boolean) => string;
  signed: (value: number | null | undefined, precise?: boolean) => string;
  /** Share or rate, no plus. */
  share: (value: number | null | undefined, digits?: number) => string;
  /** Change, always with its sign. */
  change: (value: number | null | undefined, digits?: number) => string;
  day: (iso: string | Date) => string;
  month: (month: number, style?: "short" | "long") => string;
  /** Short axis amounts ("120k", "120 mil"). */
  axis: (value: number) => string;
};

export function createPdfFormat(
  locale: CaptainLocale,
  currency = "EUR",
): PdfFormat {
  const axis = new Intl.NumberFormat(
    numberFormatLocale(reportPdfLocaleString(locale)),
    {
      style: "currency",
      currency,
      notation: "compact",
      maximumFractionDigits: 1,
      useGrouping: true,
    },
  );
  return {
    locale,
    money: (value, precise = false) =>
      reportPdfFormatEur(value, locale, precise, currency),
    signed: (value, precise = false) =>
      reportPdfFormatSignedEur(value, locale, precise, currency),
    share: (value, digits = 1) => reportPdfFormatShare(value, locale, digits),
    change: (value, digits = 1) => reportPdfFormatPct(value, locale, digits),
    day: (iso) => reportPdfFormatDay(iso, locale),
    month: (month, style) => reportPdfFormatMonth(month, locale, style),
    axis: (value) => axis.format(value),
  };
}

const known = (value: number | null | undefined): value is number =>
  value != null && Number.isFinite(value);

/** Keep the first three lines that have something to say. */
function takeaways(lines: Array<string | null | false | undefined>): string[] {
  return lines
    .filter((line): line is string => typeof line === "string" && line !== "")
    .slice(0, 3);
}

export function pdfShareOf(part: number, whole: number): number | null {
  return whole > 0 ? (part / whole) * 100 : null;
}

/**
 * Shares rounded to `digits` that still add up to exactly 100 (largest
 * remainder), so the printed column matches its own total.
 */
export function pdfSharesTo100(
  values: readonly number[],
  digits = 1,
): number[] {
  const total = values.reduce((sum, value) => sum + Math.max(0, value), 0);
  if (total <= 0) return values.map(() => 0);
  const unit = 10 ** digits;
  const raw = values.map((v) => (Math.max(0, v) / total) * 100 * unit);
  const floor = raw.map(Math.floor);
  let missing = 100 * unit - floor.reduce((sum, value) => sum + value, 0);
  const byRemainder = raw
    .map((value, index) => ({ index, rest: value - Math.floor(value) }))
    .sort((a, b) => b.rest - a.rest || a.index - b.index);
  for (const { index } of byRemainder) {
    if (missing <= 0) break;
    floor[index] = (floor[index] ?? 0) + 1;
    missing -= 1;
  }
  return floor.map((value) => value / unit);
}

/** Compound growth per year in percent; null when it cannot be worked out. */
export function pdfAnnualGrowthPct(
  first: number,
  last: number,
  years: number,
): number | null {
  if (!(first > 0) || !(last > 0) || years < 1) return null;
  return ((last / first) ** (1 / years) - 1) * 100;
}

/** Part of income that was not spent; null without income. */
export function pdfSavingsRatePct(
  income: number,
  expense: number,
): number | null {
  return income > 0 ? ((income - expense) / income) * 100 : null;
}

/** Sum `amount` into 12 months of `year`; dates are ISO days. */
export function pdfMonthlySums<T>(
  rows: readonly T[],
  year: number,
  date: (row: T) => string,
  amount: (row: T) => number,
): number[] {
  const months = Array.from({ length: 12 }, () => 0);
  for (const row of rows) {
    const [y, m] = date(row).split("-").map(Number);
    if (y !== year || !m || m > 12) continue;
    months[m - 1] = (months[m - 1] ?? 0) + amount(row);
  }
  return months;
}

/** One position above this share is worth a remark. */
export const PDF_CONCENTRATION_PCT = 25;

export function snapshotInsights(
  copy: ReportPdfCopy["snapshot"],
  fmt: PdfFormat,
  input: {
    wealth: number | null;
    trendPct: number | null;
    month: number;
    netActual: number | null;
    incomeActual: number | null;
    expenseActual: number | null;
    expensePlanned: number | null;
    largest: { name: string; pct: number } | null;
    topSpend: { category: string; amount: number } | null;
    cashPct: number | null;
  },
): PdfInsights {
  const parts: string[] = [];
  if (known(input.wealth)) {
    const value = fmt.money(input.wealth);
    const pct = input.trendPct;
    // Below a tenth of a percent the month reads as flat.
    if (known(pct) && Math.abs(pct) >= 0.1) {
      parts.push(
        fillPdfCopy(pct > 0 ? copy.verdictUp : copy.verdictDown, {
          value,
          pct: fmt.share(Math.abs(pct)),
        }),
      );
    } else {
      parts.push(fillPdfCopy(copy.verdictFlat, { value }));
    }
  }
  if (known(input.netActual) && input.netActual !== 0) {
    parts.push(
      fillPdfCopy(input.netActual > 0 ? copy.monthLeft : copy.monthShort, {
        month: fmt.month(input.month, "long"),
        amount: fmt.money(Math.abs(input.netActual)),
      }),
    );
  }
  const planGap =
    known(input.expenseActual) &&
    known(input.expensePlanned) &&
    input.expensePlanned > 0
      ? input.expenseActual - input.expensePlanned
      : null;
  const saved =
    known(input.incomeActual) && known(input.expenseActual)
      ? pdfSavingsRatePct(input.incomeActual, input.expenseActual)
      : null;
  return {
    verdict: parts.length > 0 ? parts.join(" ") : null,
    takeaways: takeaways([
      input.largest &&
        fillPdfCopy(copy.largest, {
          name: input.largest.name,
          pct: fmt.share(input.largest.pct),
        }),
      planGap != null &&
        Math.round(planGap) !== 0 &&
        fillPdfCopy(planGap > 0 ? copy.overPlan : copy.underPlan, {
          amount: fmt.money(Math.abs(planGap)),
        }),
      input.topSpend &&
        fillPdfCopy(copy.topSpend, {
          category: input.topSpend.category,
          amount: fmt.money(input.topSpend.amount),
        }),
      known(saved) &&
        saved > 0 &&
        fillPdfCopy(copy.saved, { pct: fmt.share(saved) }),
      known(input.cashPct) &&
        input.cashPct > 0 &&
        fillPdfCopy(copy.cashShare, { pct: fmt.share(input.cashPct) }),
    ]),
  };
}

export function accountsInsights(
  copy: ReportPdfCopy["accounts"],
  fmt: PdfFormat,
  input: {
    total: number;
    /** Owned accounts, largest first, with the share the table prints. */
    accounts: ReadonlyArray<{ name: string; value: number; pct: number }>;
    cash: { value: number; pct: number } | null;
    bitcoin: { value: number; pct: number } | null;
    unknownCount: number;
  },
): PdfInsights {
  const { accounts, cash, bitcoin } = input;
  const [largest] = accounts;
  const topThree = accounts.slice(0, 3).reduce((sum, a) => sum + a.pct, 0);
  return {
    verdict: largest
      ? fillPdfCopy(accounts.length > 1 ? copy.verdict : copy.verdictOne, {
          value: fmt.money(input.total),
          name: largest.name,
          pct: fmt.share(largest.pct),
        })
      : null,
    takeaways: takeaways([
      input.unknownCount > 0 &&
        fillPdfCopy(copy.unknown, { count: input.unknownCount }),
      cash &&
        fillPdfCopy(copy.cashShare, {
          pct: fmt.share(cash.pct),
          amount: fmt.money(cash.value),
        }),
      bitcoin &&
        fillPdfCopy(copy.bitcoinShare, {
          pct: fmt.share(bitcoin.pct),
          amount: fmt.money(bitcoin.value),
        }),
      accounts.length > 3 &&
        fillPdfCopy(copy.topThree, { pct: fmt.share(topThree) }),
    ]),
  };
}

export function statementInsights(
  copy: ReportPdfCopy["statement"],
  fmt: PdfFormat,
  input: {
    ledger: boolean;
    closing: number;
    net: number;
    rows: ReadonlyArray<{
      date: string;
      signedAmount: number;
      balance: number | null;
    }>;
  },
): PdfInsights {
  const { rows, net } = input;
  let verdict: string | null;
  if (input.ledger) {
    verdict = fillPdfCopy(
      net > 0 ? copy.verdictUp : net < 0 ? copy.verdictDown : copy.verdictFlat,
      {
        amount: fmt.money(Math.abs(net), true),
        closing: fmt.money(input.closing, true),
      },
    );
  } else {
    verdict =
      net === 0
        ? null
        : fillPdfCopy(
            net > 0 ? copy.verdictActivity : copy.verdictActivityOut,
            { amount: fmt.money(Math.abs(net), true) },
          );
  }
  const by = (pick: (row: (typeof rows)[number]) => number) =>
    rows.reduce<(typeof rows)[number] | null>(
      (best, row) => (best == null || pick(row) > pick(best) ? row : best),
      null,
    );
  const largestIn = by((row) => row.signedAmount);
  const largestOut = by((row) => -row.signedAmount);
  const withBalance = rows.filter((row) => known(row.balance));
  const lowest = withBalance.reduce<(typeof rows)[number] | null>(
    (best, row) =>
      best == null || (row.balance ?? 0) < (best.balance ?? 0) ? row : best,
    null,
  );
  // Dates and amounts only: payee names stay in the booking list.
  return {
    verdict,
    takeaways: takeaways([
      largestIn &&
        largestIn.signedAmount > 0 &&
        fillPdfCopy(copy.largestIn, {
          amount: fmt.money(largestIn.signedAmount, true),
          date: fmt.day(largestIn.date),
        }),
      largestOut &&
        largestOut.signedAmount < 0 &&
        fillPdfCopy(copy.largestOut, {
          amount: fmt.money(-largestOut.signedAmount, true),
          date: fmt.day(largestOut.date),
        }),
      input.ledger &&
        lowest &&
        rows.length > 2 &&
        fillPdfCopy(copy.lowest, {
          amount: fmt.money(lowest.balance, true),
          date: fmt.day(lowest.date),
        }),
    ]),
  };
}

export function holdingsInsights(
  copy: ReportPdfCopy["holdings"],
  fmt: PdfFormat,
  input: {
    value: number;
    cost: number;
    pnl: number;
    /** Largest first, with the weight the table prints. */
    rows: ReadonlyArray<{ symbol: string; pct: number; pnl: number | null }>;
  },
): PdfInsights & { concentration: string | null } {
  const { value, cost, pnl, rows } = input;
  const verdict =
    value <= 0
      ? null
      : cost > 0 && pnl !== 0
        ? fillPdfCopy(pnl > 0 ? copy.verdictGain : copy.verdictLoss, {
            value: fmt.money(value),
            amount: fmt.money(Math.abs(pnl)),
            pct: fmt.share(Math.abs(pnl / cost) * 100),
          })
        : fillPdfCopy(copy.verdictFlat, { value: fmt.money(value) });
  const ranked = rows
    .filter((row): row is { symbol: string; pct: number; pnl: number } =>
      known(row.pnl),
    )
    .sort((a, b) => b.pnl - a.pnl);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const topThree = rows.slice(0, 3).reduce((sum, row) => sum + row.pct, 0);
  const [largest] = rows;
  return {
    verdict,
    takeaways: takeaways([
      rows.length > 3 &&
        value > 0 &&
        fillPdfCopy(copy.topThree, {
          pct: fmt.share(topThree),
        }),
      best &&
        best.pnl > 0 &&
        fillPdfCopy(copy.bestGain, {
          symbol: best.symbol,
          amount: fmt.signed(best.pnl),
        }),
      worst &&
        worst.pnl < 0 &&
        fillPdfCopy(copy.worstLoss, {
          symbol: worst.symbol,
          amount: fmt.signed(worst.pnl),
        }),
    ]),
    concentration:
      largest && rows.length > 1 && largest.pct >= PDF_CONCENTRATION_PCT
        ? fillPdfCopy(copy.concentration, {
            symbol: largest.symbol,
            pct: fmt.share(largest.pct),
          })
        : null,
  };
}

export function closedInsights(
  copy: ReportPdfCopy["closed"],
  fmt: PdfFormat,
  input: {
    year: number;
    net: number;
    rows: ReadonlyArray<{ symbol: string; net: number }>;
  },
): PdfInsights {
  const { net, rows } = input;
  const ranked = [...rows].sort((a, b) => b.net - a.net);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  return {
    verdict: fillPdfCopy(
      net > 0
        ? copy.verdictGain
        : net < 0
          ? copy.verdictLoss
          : copy.verdictFlat,
      { year: input.year, amount: fmt.money(Math.abs(net)) },
    ),
    takeaways: takeaways([
      best &&
        best.net > 0 &&
        fillPdfCopy(copy.best, {
          symbol: best.symbol,
          amount: fmt.signed(best.net),
        }),
      worst &&
        worst.net < 0 &&
        fillPdfCopy(copy.worst, {
          symbol: worst.symbol,
          amount: fmt.signed(worst.net),
        }),
    ]),
  };
}

export function dividendsInsights(
  copy: ReportPdfCopy["dividends"],
  fmt: PdfFormat,
  input: {
    year: number;
    net: number;
    previousNet: number | null;
    topPayer: { symbol: string; net: number } | null;
    /** Net per month, January first. */
    months: readonly number[];
  },
): PdfInsights {
  const { year, net, previousNet } = input;
  const delta = known(previousNet) ? net - previousNet : null;
  const template =
    delta == null || Math.round(delta) === 0
      ? copy.verdict
      : delta > 0
        ? copy.verdictMore
        : copy.verdictLess;
  const bestMonth = input.months.reduce(
    (best, value, index) => (value > (input.months[best] ?? 0) ? index : best),
    0,
  );
  const paidMonths = input.months.filter((value) => value > 0).length;
  return {
    verdict: fillPdfCopy(template, {
      year,
      amount: fmt.money(net),
      delta: fmt.money(Math.abs(delta ?? 0)),
      previous: year - 1,
    }),
    takeaways: takeaways([
      input.topPayer &&
        net > 0 &&
        fillPdfCopy(copy.topPayer, {
          symbol: input.topPayer.symbol,
          amount: fmt.money(input.topPayer.net),
          pct: fmt.share(pdfShareOf(input.topPayer.net, net)),
        }),
      paidMonths > 1 &&
        fillPdfCopy(copy.bestMonth, {
          month: fmt.month(bestMonth + 1, "long"),
          amount: fmt.money(input.months[bestMonth]),
        }),
    ]),
  };
}

export function realizedInsights(
  copy: ReportPdfCopy["realized"],
  fmt: PdfFormat,
  input: {
    net: number;
    gross: number;
    /** Oldest first. */
    years: ReadonlyArray<{
      year: number;
      net: number;
      winners: number;
      losers: number;
    }>;
  },
): PdfInsights {
  const { net, years } = input;
  const single = years.length === 1;
  const ranked = [...years].sort((a, b) => b.net - a.net);
  const best = ranked[0];
  const worst = ranked[ranked.length - 1];
  const wins = years.reduce((sum, row) => sum + row.winners, 0);
  const total = wins + years.reduce((sum, row) => sum + row.losers, 0);
  const costs = input.gross - net;
  const template = single
    ? net >= 0
      ? copy.verdictYearGain
      : copy.verdictYearLoss
    : net >= 0
      ? copy.verdictGain
      : copy.verdictLoss;
  return {
    verdict: years[0]
      ? fillPdfCopy(template, {
          year: years[0].year,
          amount: fmt.money(Math.abs(net)),
        })
      : null,
    takeaways: takeaways([
      !single &&
        best &&
        best.net > 0 &&
        fillPdfCopy(copy.bestYear, {
          year: best.year,
          amount: fmt.signed(best.net),
        }),
      !single &&
        worst &&
        fillPdfCopy(copy.worstYear, {
          year: worst.year,
          amount: fmt.signed(worst.net),
        }),
      total > 0 && fillPdfCopy(copy.winRate, { wins, total }),
      costs > 0 && fillPdfCopy(copy.costs, { amount: fmt.money(costs) }),
    ]),
  };
}

export function yearEndInsights(
  copy: ReportPdfCopy["yearEnd"],
  fmt: PdfFormat,
  input: {
    first: { year: number; total: number } | null;
    last: { year: number; total: number } | null;
    growth: number | null;
    growthPct: number | null;
    largestClass: { name: string; pct: number } | null;
  },
): PdfInsights & { annualGrowthPct: number | null } {
  const { first, last } = input;
  const annualGrowthPct =
    first && last
      ? pdfAnnualGrowthPct(first.total, last.total, last.year - first.year)
      : null;
  let verdict: string | null = null;
  if (first && last && known(input.growth) && known(annualGrowthPct)) {
    verdict = fillPdfCopy(
      input.growth >= 0 ? copy.verdictUp : copy.verdictDown,
      {
        amount: fmt.money(Math.abs(input.growth)),
        pct: fmt.change(input.growthPct),
        first: first.year,
        last: last.year,
        cagr: fmt.change(annualGrowthPct),
      },
    );
  } else if (last) {
    verdict = fillPdfCopy(copy.verdictOne, {
      last: last.year,
      value: fmt.money(last.total),
    });
  }
  return {
    annualGrowthPct,
    verdict,
    takeaways: takeaways([
      input.largestClass &&
        last &&
        fillPdfCopy(copy.largestClass, {
          year: last.year,
          name: input.largestClass.name,
          pct: fmt.share(input.largestClass.pct),
        }),
    ]),
  };
}

export function budgetPlanInsights(
  copy: ReportPdfCopy["budgetPlan"],
  fmt: PdfFormat,
  input: {
    year: number;
    income: number;
    expense: number;
    fixed: number;
    top: { category: string; amount: number } | null;
    months: ReadonlyArray<{ month: number; net: number }>;
  },
): PdfInsights {
  const { income, expense } = input;
  const net = income - expense;
  const tightest = input.months.reduce<{ month: number; net: number } | null>(
    (low, point) => (low == null || point.net < low.net ? point : low),
    null,
  );
  const evenMonths = input.months.every(
    (point) => Math.round(point.net - (tightest?.net ?? 0)) === 0,
  );
  return {
    verdict: fillPdfCopy(
      Math.round(net) === 0
        ? copy.verdictEven
        : net > 0
          ? copy.verdictLeft
          : copy.verdictShort,
      {
        year: input.year,
        amount: fmt.money(Math.abs(net)),
        pct: fmt.share(pdfSavingsRatePct(income, expense)),
      },
    ),
    takeaways: takeaways([
      input.top &&
        expense > 0 &&
        fillPdfCopy(copy.topCategory, {
          category: input.top.category,
          amount: fmt.money(input.top.amount),
          pct: fmt.share(pdfShareOf(input.top.amount, expense)),
        }),
      input.fixed > 0 &&
        income > 0 &&
        fillPdfCopy(copy.fixedShare, {
          pct: fmt.share(pdfShareOf(input.fixed, income)),
        }),
      tightest &&
        !evenMonths &&
        fillPdfCopy(copy.tightestMonth, {
          month: fmt.month(tightest.month, "long"),
          amount: fmt.signed(tightest.net),
        }),
    ]),
  };
}

export function budgetActualsInsights(
  copy: ReportPdfCopy["budgetActuals"],
  fmt: PdfFormat,
  input: {
    period: string;
    income: number;
    expense: number;
    expensePlanned: number;
    /** Expense categories; `variance` is actual minus plan. */
    categories: ReadonlyArray<{
      name: string;
      planned: number;
      variance: number;
    }>;
  },
): PdfInsights {
  const { income, expense, expensePlanned, period } = input;
  const net = income - expense;
  const parts: string[] = [];
  if (expensePlanned > 0) {
    const gap = expense - expensePlanned;
    parts.push(
      fillPdfCopy(
        Math.round(gap) === 0
          ? copy.verdictOnPlan
          : gap > 0
            ? copy.verdictOver
            : copy.verdictUnder,
        { period, amount: fmt.money(Math.abs(gap)) },
      ),
    );
  }
  if (income > 0 && Math.round(net) !== 0) {
    parts.push(
      fillPdfCopy(net > 0 ? copy.left : copy.short, {
        amount: fmt.money(Math.abs(net)),
      }),
    );
  }
  const planned = input.categories
    .filter((row) => row.planned > 0)
    .sort((a, b) => b.variance - a.variance);
  const over = planned[0];
  const under = planned[planned.length - 1];
  const rate = pdfSavingsRatePct(income, expense);
  return {
    verdict: parts.length > 0 ? parts.join(" ") : null,
    takeaways: takeaways([
      over &&
        Math.round(over.variance) > 0 &&
        fillPdfCopy(copy.mostOver, {
          category: over.name,
          amount: fmt.signed(over.variance),
        }),
      under &&
        Math.round(under.variance) < 0 &&
        fillPdfCopy(copy.mostUnder, {
          category: under.name,
          amount: fmt.signed(under.variance),
        }),
      known(rate) &&
        rate > 0 &&
        fillPdfCopy(copy.savings, { pct: fmt.share(rate) }),
    ]),
  };
}
