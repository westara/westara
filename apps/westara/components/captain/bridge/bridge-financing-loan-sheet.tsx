"use client";

import Link from "next/link";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useIsMobile } from "@/hooks/use-mobile";
import { accountSaldoToneClass } from "@/lib/captain/accounts/account-saldo-tone-shared";
import type {
  IlliquidLoanCadence,
  IlliquidLoanTipContract,
} from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import type {
  StandaloneLoanTip,
  StandaloneLoanTipLoan,
} from "@/lib/captain/bridge/bridge-standalone-loan-tip-shared";
import { budgetRulesPageHref } from "@/lib/captain/budget/budget-rules-shared";
import { CONTRACT_NAV_HREF } from "@/lib/captain/contracts/contracts-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

/** Where a Kredit Restschuld counts, once. */
const FINANCING_LOAN_HELP_HREF = "/help?item=accounts-loan";

const FIGURE_CLASS = "shrink-0 text-right text-base font-semibold";

function scopedHref(href: string, person: string | null): string {
  return withHouseholdPersonQuery(href, person);
}

function cadenceSuffix(
  cadence: IlliquidLoanCadence,
  label: (cadence: string) => string,
): string {
  if (cadence === "irregular") return "";
  return label(cadence);
}

function ruleLine(
  contract: IlliquidLoanTipContract,
  ruleWord: string,
): string | null {
  if (!contract.ruleLabel) return null;
  if (
    contract.name.trim().toLowerCase() ===
    contract.ruleLabel.trim().toLowerCase()
  ) {
    return ruleWord;
  }
  return `${ruleWord} · ${contract.ruleLabel}`;
}

function SheetFigure({
  text,
  className,
  amountsHidden,
}: {
  text: string;
  className?: string;
  amountsHidden: boolean;
}) {
  if (!amountsHidden) {
    return <FormattedAmount text={text} className={className} />;
  }
  return (
    <span className={cn(className, "text-muted-foreground")}>
      <BridgePrivacyDots text={text} />
    </span>
  );
}

function ContractLines({
  loan,
  money,
  person,
  amountsHidden,
}: {
  loan: StandaloneLoanTipLoan;
  money: (value: number) => string;
  person: string | null;
  amountsHidden: boolean;
}) {
  const copy = useBridgeCopy();
  if (loan.contracts.length === 0) return null;
  return (
    <div className="border-t border-border/40">
      {loan.contracts.length > 1 ? (
        <p className="pt-4 text-base font-semibold">
          {copy.kpi.illiquidLoanContracts}
        </p>
      ) : null}
      <ul>
        {loan.contracts.map((contract) => {
          const suffix = cadenceSuffix(
            contract.cadence,
            copy.kpi.illiquidLoanCadence,
          );
          const ruleText = ruleLine(contract, copy.kpi.illiquidLoanRule);
          const ruleHref = contract.ruleId
            ? scopedHref(budgetRulesPageHref(contract.ruleId), person)
            : null;
          return (
            <li key={contract.id} className="py-3">
              <div className="flex items-baseline justify-between gap-3">
                <Link
                  href={scopedHref(
                    `${CONTRACT_NAV_HREF}?open=${encodeURIComponent(contract.id)}`,
                    person,
                  )}
                  className="captain-focus-ring inline-flex min-h-11 min-w-0 max-w-full items-center text-base font-semibold underline-offset-2 hover:underline"
                >
                  <span className="truncate">
                    {contract.name || copy.kpi.illiquidLoanContract}
                  </span>
                </Link>
                {contract.amount != null ? (
                  <span className={FIGURE_CLASS}>
                    <SheetFigure
                      text={money(contract.amount)}
                      amountsHidden={amountsHidden}
                    />
                    {suffix ? (
                      <span className="captain-amount-copy font-normal text-muted-foreground">
                        {" "}
                        {suffix}
                      </span>
                    ) : null}
                  </span>
                ) : null}
              </div>
              {contract.status === "paused" ||
              contract.paymentAccountName ||
              ruleText ? (
                <div className="space-y-0.5">
                  {contract.status === "paused" ? (
                    <p className="captain-type-meta text-muted-foreground">
                      {copy.kpi.illiquidLoanPaused}
                    </p>
                  ) : null}
                  {contract.paymentAccountName ? (
                    <p className="captain-type-meta text-muted-foreground">
                      {copy.kpi.illiquidLoanPayment(
                        contract.paymentAccountName,
                      )}
                    </p>
                  ) : null}
                  {ruleText ? (
                    <p className="captain-type-meta text-muted-foreground">
                      {ruleHref ? (
                        <Link
                          href={ruleHref}
                          className="captain-focus-ring inline-flex min-h-11 items-center underline-offset-2 hover:text-foreground hover:underline"
                        >
                          {ruleText}
                        </Link>
                      ) : (
                        ruleText
                      )}
                    </p>
                  ) : null}
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/**
 * Read-only breakdown for the Finanzierung Kredit row.
 * Names the loans behind the type total. The Konto stays on Konten.
 */
export function FinancingLoanSheet({
  open,
  onOpenChange,
  label,
  total,
  tip,
  person = null,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  label: string;
  total: number;
  tip: StandaloneLoanTip | null;
  /** Household `?person=` so Vertrag and Regel stay on the same scope. */
  person?: string | null;
}) {
  const copy = useBridgeCopy();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const { money, formatLocale } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const loans = tip?.loans ?? [];
  const single = loans.length === 1 ? loans[0] : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss={sheetSide === "bottom" ? "drag" : "overlay"}
        data-financing-loan-sheet=""
        className={cn(
          "captain-sheet gap-0 overflow-hidden bg-card p-0",
          sheetSide === "bottom"
            ? "max-h-[85dvh] rounded-t-2xl pb-[env(safe-area-inset-bottom)]"
            : "sm:max-w-md",
        )}
      >
        <SheetHeader className="gap-0 border-b border-border/40 px-6 py-5 pr-14 text-left">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight">
            {label}
          </SheetTitle>
          {single?.name ? (
            <p className="mt-1 truncate text-base text-muted-foreground">
              {single.name}
            </p>
          ) : null}
          <p className="mt-3">
            <SheetFigure
              text={money(total)}
              amountsHidden={amountsHidden}
              className={cn(
                "text-2xl font-semibold",
                !amountsHidden && accountSaldoToneClass(total),
              )}
            />
          </p>
          <SheetDescription className="captain-type-meta mt-1 text-pretty text-muted-foreground">
            {copy.kpi.financingLoanLead}
            {single?.asOf ? (
              <>
                {" · "}
                <FormattedDate
                  text={formatDate(single.asOf, formatLocale)}
                  announce={false}
                />
              </>
            ) : null}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">
          {single ? (
            <ContractLines
              loan={single}
              money={money}
              person={person}
              amountsHidden={amountsHidden}
            />
          ) : (
            loans.map((loan, index) => (
              <section
                key={loan.id}
                className={cn(index > 0 && "border-t border-border/40 pt-5")}
              >
                <h3
                  className={cn(
                    "text-base font-semibold leading-snug",
                    index === 0 && "pt-4",
                  )}
                >
                  {loan.name}
                </h3>
                <div className="flex items-baseline justify-between gap-4 border-t border-border/40 py-3">
                  <div className="min-w-0">
                    <p className="text-base leading-snug">
                      {copy.kpi.illiquidLoanRemaining}
                    </p>
                    {loan.asOf ? (
                      <p className="captain-type-meta text-muted-foreground">
                        <FormattedDate
                          text={formatDate(loan.asOf, formatLocale)}
                          announce={false}
                        />
                      </p>
                    ) : null}
                  </div>
                  <SheetFigure
                    text={money(loan.remaining)}
                    amountsHidden={amountsHidden}
                    className={cn(
                      FIGURE_CLASS,
                      !amountsHidden && accountSaldoToneClass(loan.remaining),
                    )}
                  />
                </div>
                <ContractLines
                  loan={loan}
                  money={money}
                  person={person}
                  amountsHidden={amountsHidden}
                />
              </section>
            ))
          )}
          <div className="border-t border-border/40">
            <CaptainHelpTopicLink
              href={FINANCING_LOAN_HELP_HREF}
              label={copy.kpi.financingLoanHelp}
              ariaLabel={copy.kpi.financingLoanHelpAria}
            />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
