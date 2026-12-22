"use client";

import Link from "next/link";
import { useId } from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { RunwayGlance } from "@/components/captain/cfo/cfo-pack-cards";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  type BridgeLoanRepaid,
  splitPctTemplate,
} from "@/lib/captain/bridge/bridge-loan-repaid-shared";
import {
  formatPctPoints,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";

/**
 * Vermögen dashboard: how much of the household's loans is repaid
 * („62 % getilgt“), with Restschuld and Darlehen as small figures, and
 * the financed home less what is still owed when a counted loan is linked
 * to one. Only loans with a typed Darlehensbetrag count; without one the
 * page omits the card.
 */
export function BridgeLoanRepaidCard({
  loan,
  moreHref = null,
}: {
  loan: BridgeLoanRepaid;
  /** Another loan still lacks its Darlehensbetrag: link to enter it. */
  moreHref?: string | null;
}) {
  const headingId = useId();
  const copy = useBridgeCopy();
  const charts = copy.charts;
  const { money, formatLocale } = useFormatBaseMoney();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const figure = formatPctPoints(loan.repaidPct, formatLocale, 0);
  const label = charts.cashflowLoanRepaid(
    formatPercentPoints(loan.repaidPct, formatLocale, 0),
  );
  const words = splitPctTemplate(charts.cashflowLoanRepaidTemplate);

  return (
    <section
      className="bridge-loan-repaid-card"
      aria-labelledby={headingId}
      data-bridge-loan-repaid=""
    >
      <header className="bridge-loan-repaid-card__head">
        <h2 id={headingId} className="bridge-section-label">
          {charts.cashflowLoanTitle}
        </h2>
      </header>
      <p className="bridge-loan-repaid-card__figure">
        {amountsHidden ? (
          <BridgePrivacyDots text={label} dots="•••" />
        ) : (
          <span className="bridge-loan-repaid__value">
            {words.before ? (
              <span className="bridge-loan-repaid__words" aria-hidden="true">
                {words.before}
              </span>
            ) : null}
            <RunwayGlance figure={figure} unit="%" announced={label} />
            {words.after ? (
              <span className="bridge-loan-repaid__words" aria-hidden="true">
                {words.after}
              </span>
            ) : null}
          </span>
        )}
      </p>
      {amountsHidden ? null : (
        <span
          className="bridge-loan-repaid__bar bridge-loan-repaid-card__bar"
          role="img"
          aria-label={label}
        >
          <span
            className="bridge-loan-repaid__fill"
            style={{ inlineSize: `${loan.repaidPct}%` }}
          />
        </span>
      )}
      <span className="bridge-month-savings__parts">
        <span>
          {charts.cashflowLoanRemaining(
            amountsHidden ? "••••" : money(loan.remaining),
          )}
        </span>
        <span>
          {charts.cashflowLoanOriginal(
            amountsHidden ? "••••" : money(loan.original),
          )}
        </span>
      </span>
      {loan.propertyEquity ? (
        <p className="bridge-loan-repaid-card__equity">
          <span>
            {loan.propertyEquity.propertyCount > 1
              ? charts.cashflowLoanEquityMany
              : charts.cashflowLoanEquity}
          </span>
          <span className="bridge-loan-repaid-card__equity-value">
            {amountsHidden ? (
              <BridgePrivacyDots />
            ) : (
              <FormattedAmount text={money(loan.propertyEquity.value)} />
            )}
          </span>
        </p>
      ) : null}
      {moreHref ? (
        <Link
          href={moreHref}
          className="bridge-recent-activity-link bridge-loan-repaid-card__link captain-focus-ring"
        >
          {charts.cashflowLoanMoreCta} ›
        </Link>
      ) : null}
    </section>
  );
}

/**
 * Finanzierung without a Darlehensbetrag (2026-12-22): the card cannot show
 * what is repaid yet, so it asks for the one amount it needs and opens that
 * loan on Konten. Before, the card was simply missing.
 */
export function BridgeLoanPrincipalPrompt({ href }: { href: string }) {
  const headingId = useId();
  const charts = useBridgeCopy().charts;
  return (
    <section
      className="bridge-loan-repaid-card bridge-loan-repaid-card--prompt"
      aria-labelledby={headingId}
      data-bridge-loan-prompt=""
    >
      <header className="bridge-loan-repaid-card__head">
        <h2 id={headingId} className="bridge-section-label">
          {charts.cashflowLoanTitle}
        </h2>
      </header>
      <p className="bridge-loan-repaid-card__prompt-text">
        {charts.cashflowLoanPromptText}
      </p>
      <Link
        href={href}
        className="bridge-recent-activity-link bridge-loan-repaid-card__link captain-focus-ring"
      >
        {charts.cashflowLoanPromptCta} ›
      </Link>
    </section>
  );
}
