"use client";

import Link from "next/link";
import type { ReactNode } from "react";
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
  IlliquidLoanTip,
  IlliquidLoanTipAsset,
  IlliquidLoanTipContract,
} from "@/lib/captain/bridge/bridge-illiquid-loan-tip-shared";
import { budgetRulesPageHref } from "@/lib/captain/budget/budget-rules-shared";
import { CONTRACT_NAV_HREF } from "@/lib/captain/contracts/contracts-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

/** Cross-page loan article: where Restschuld counts, once. */
const ILLIQUID_LOAN_HELP_HREF = "/help?item=accounts-illiquid-loan";

const ROW_CLASS = "flex items-baseline justify-between gap-4 py-3";

const LABEL_CLASS = "text-base leading-snug text-foreground";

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

function LedgerRow({
  label,
  meta,
  value,
  valueClassName,
  divider = true,
  amountsHidden,
}: {
  label: string;
  meta?: ReactNode;
  value: string;
  valueClassName?: string;
  divider?: boolean;
  amountsHidden: boolean;
}) {
  return (
    <div className={cn(ROW_CLASS, divider && "border-t border-border/40")}>
      <dt className="min-w-0">
        <span className={LABEL_CLASS}>{label}</span>
        {meta ? (
          <span className="mt-0.5 block captain-type-meta text-muted-foreground">
            {meta}
          </span>
        ) : null}
      </dt>
      <dd className={cn(FIGURE_CLASS, !amountsHidden && valueClassName)}>
        <SheetFigure text={value} amountsHidden={amountsHidden} />
      </dd>
    </div>
  );
}

function AssetBlock({
  asset,
  money,
  formatLocale,
  person,
  showHeading,
  showNet,
  amountsHidden,
}: {
  asset: IlliquidLoanTipAsset;
  money: (value: number) => string;
  formatLocale: string;
  person: string | null;
  /** Several Sachwerte share the header total, so each one needs its name. */
  showHeading: boolean;
  /** Header already is this net when the sheet has a single asset. */
  showNet: boolean;
  amountsHidden: boolean;
}) {
  const copy = useBridgeCopy();
  const asOf = asset.loanAsOf ? formatDate(asset.loanAsOf, formatLocale) : null;
  const loanMeta =
    asset.loanName || asOf ? (
      <>
        {asset.loanName}
        {asset.loanName && asOf ? " · " : null}
        {asOf ? <FormattedDate text={asOf} announce={false} /> : null}
      </>
    ) : null;

  return (
    <section>
      {showHeading && asset.name ? (
        <h3 className="border-b border-border/40 py-3 text-base font-semibold leading-snug">
          {asset.name}
        </h3>
      ) : null}
      <dl>
        <LedgerRow
          label={copy.kpi.illiquidLoanYourValue}
          value={money(asset.yourValue)}
          divider={false}
          amountsHidden={amountsHidden}
        />
        <LedgerRow
          label={copy.kpi.illiquidLoanRemaining}
          meta={loanMeta}
          value={money(asset.remaining === 0 ? 0 : -asset.remaining)}
          amountsHidden={amountsHidden}
        />
        {showNet ? (
          <LedgerRow
            label={copy.kpi.illiquidLoanNet}
            value={money(asset.net)}
            valueClassName={accountSaldoToneClass(asset.net)}
            amountsHidden={amountsHidden}
          />
        ) : null}
      </dl>
      {asset.contracts.length > 0 ? (
        <div className="border-t border-border/40">
          {asset.contracts.length > 1 ? (
            <p className="pt-4 text-base font-semibold">
              {copy.kpi.illiquidLoanContracts}
            </p>
          ) : null}
          <ul>
            {asset.contracts.map((contract) => {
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
      ) : null}
    </section>
  );
}

/**
 * Read-only breakdown for one Sachwerte type row.
 * Phone slides up; desktop opens from the right, same as a Konto sheet.
 */
export function IlliquidLoanSheet({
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
  tip: IlliquidLoanTip | null;
  /** Household `?person=` so Vertrag and Regel stay on the same scope. */
  person?: string | null;
}) {
  const copy = useBridgeCopy();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const { money, formatLocale } = useFormatBaseMoney();
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const assets = tip?.assets ?? [];
  const singleAsset = assets.length === 1 ? assets[0] : null;
  const showEachNet = assets.length > 1 || (tip != null && tip.moreNet !== 0);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss={sheetSide === "bottom" ? "drag" : "overlay"}
        data-illiquid-loan-sheet=""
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
          {singleAsset?.name ? (
            <p className="mt-1 truncate text-base text-muted-foreground">
              {singleAsset.name}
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
            {copy.kpi.illiquidLoanLead}
          </SheetDescription>
        </SheetHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-6 pb-5">
          {assets.map((asset, index) => (
            <div
              key={asset.id}
              className={cn(index > 0 && "border-t border-border/40 pt-5")}
            >
              <AssetBlock
                asset={asset}
                money={money}
                formatLocale={formatLocale}
                person={person}
                showHeading={assets.length > 1}
                showNet={showEachNet}
                amountsHidden={amountsHidden}
              />
            </div>
          ))}
          {tip && tip.moreNet !== 0 ? (
            <p className={cn(ROW_CLASS, "border-t border-border/40")}>
              <span className={LABEL_CLASS}>
                {copy.kpi.illiquidLoanMore("").trim()}
              </span>
              <SheetFigure
                text={money(tip.moreNet)}
                amountsHidden={amountsHidden}
                className={cn(
                  FIGURE_CLASS,
                  !amountsHidden && accountSaldoToneClass(tip.moreNet),
                )}
              />
            </p>
          ) : null}
          <div className="border-t border-border/40">
            <CaptainHelpTopicLink
              href={ILLIQUID_LOAN_HELP_HREF}
              label={copy.kpi.illiquidLoanHelp}
              ariaLabel={copy.kpi.illiquidLoanHelpAria}
            />
          </div>
        </div>
      </SheetContent>
    </Sheet>
  );
}
