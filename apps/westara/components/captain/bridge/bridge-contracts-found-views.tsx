"use client";

/** What {@link BridgeContractsFoundNotice} shows: the line, the list, the reason. */

import { Check, Repeat } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useRef } from "react";

import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import {
  type BridgeFoundContract,
  foundContractsMonthly,
} from "@/lib/captain/bridge/bridge-contracts-found-shared";
import { budgetSpendImportHref } from "@/lib/captain/budget/budget-bank-import-shared";
import {
  CONTRACT_NAV_HREF,
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  formatDateDayLongMonth,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { CAPTAIN_QUIET_LINK } from "@/lib/captain/core/ui-classes-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { cn } from "@/lib/utils";

export type ContractsFoundProblem = "failed" | "changed";

const META = "text-[0.875rem] text-pretty text-muted-foreground";
const ACTION = "captain-touch h-11 max-sm:w-full";

function Amount({ text }: { text: string }) {
  const [hidden] = useBridgeWealthAmountsHidden();
  return hidden ? (
    <BridgePrivacyDots text={text} />
  ) : (
    <FormattedAmount text={text} zero="figure" />
  );
}

function LaterButton({
  working,
  onLater,
}: {
  working: boolean;
  onLater: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  return (
    <Button
      type="button"
      variant="ghost"
      className={cn(ACTION, "text-muted-foreground sm:px-4")}
      disabled={working}
      onClick={onLater}
    >
      {t("found.later")}
    </Button>
  );
}

function FoundRow({
  entry,
  working,
  onOpen,
}: {
  entry: BridgeFoundContract;
  working: boolean;
  onOpen: (entry: BridgeFoundContract) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { money, formatLocale } = useFormatBaseMoney();
  const [hidden] = useBridgeWealthAmountsHidden();
  const { row, monthly } = entry;
  return (
    <li>
      <button
        type="button"
        className="captain-focus-ring flex min-h-14 w-full items-center gap-3 px-6 py-2.5 text-left hover:bg-muted/40 md:px-7"
        disabled={working}
        aria-haspopup="dialog"
        onClick={() => onOpen(entry)}
      >
        <BudgetCategoryTile category={row.category ?? ""} />
        <span className="min-w-0 flex-1">
          <span className="block truncate text-base font-medium text-foreground">
            {visibleContractName(row.displayName, t("untitled"))}
          </span>
          <span className="block captain-type-meta text-muted-foreground">
            {t(`cadences.${row.cadence}`)}
          </span>
        </span>
        {row.lastAmount != null ? (
          <span className="shrink-0 text-right">
            <span className="block font-mono text-base font-medium text-foreground tabular-nums">
              <Amount
                text={formatMoney(
                  row.lastAmount,
                  row.currency,
                  true,
                  formatLocale,
                )}
              />
            </span>
            {row.cadence !== "monthly" && monthly != null && !hidden ? (
              <span className="block captain-type-meta text-muted-foreground tabular-nums">
                {t("found.rowPerMonth", { amount: money(monthly) })}
              </span>
            ) : null}
          </span>
        ) : null}
      </button>
    </li>
  );
}

/** One line above the month: what it is about on the left, the answer right. */
function Line({
  headingId,
  icon,
  title,
  detail,
  children,
}: {
  headingId: string;
  icon: ReactNode;
  title: string;
  detail?: ReactNode;
  children: ReactNode;
}) {
  return (
    <>
      <span className="bridge-contracts-notice__icon" aria-hidden>
        {icon}
      </span>
      <div className="bridge-contracts-notice__text">
        <h3 id={headingId} className="bridge-contracts-notice__title">
          {title}
        </h3>
        {detail ? (
          <p className="bridge-contracts-notice__detail">{detail}</p>
        ) : null}
      </div>
      <div className="bridge-contracts-notice__actions">{children}</div>
    </>
  );
}

const LINE_ICON = "size-3.5";
const LINE_MAIN = cn(CAPTAIN_QUIET_LINK, "bridge-contracts-notice__main");

/** The question. „Prüfen“ opens the list, where the yes is. */
export function ContractsFoundAsk({
  headingId,
  rows,
  undoRow,
  working,
  onReview,
  onUndo,
  onLater,
}: {
  headingId: string;
  rows: readonly BridgeFoundContract[];
  /** The last one said no to, once nothing else is left to ask. */
  undoRow: HouseholdContractRow | null;
  working: boolean;
  onReview: () => void;
  onUndo: (row: HouseholdContractRow) => void;
  onLater: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { money } = useFormatBaseMoney();
  if (rows.length === 0) {
    if (!undoRow) return null;
    return (
      <Line
        headingId={headingId}
        icon={<Repeat className={LINE_ICON} />}
        title={t("found.rejected", {
          name: visibleContractName(undoRow.displayName, t("untitled")),
        })}
      >
        <button
          type="button"
          className={LINE_MAIN}
          disabled={working}
          onClick={() => onUndo(undoRow)}
        >
          {t("found.undo")}
        </button>
      </Line>
    );
  }
  const monthly = foundContractsMonthly(rows);
  const only = rows.length === 1 ? rows[0] : null;
  return (
    <Line
      headingId={headingId}
      icon={<Repeat className={LINE_ICON} />}
      title={t("found.ask", { count: rows.length })}
      detail={
        only || monthly != null ? (
          <>
            {only
              ? visibleContractName(only.row.displayName, t("untitled"))
              : null}
            {only && monthly != null ? " · " : null}
            {monthly != null ? (
              <>
                <Amount text={money(monthly)} /> {t("found.perMonth")}
              </>
            ) : null}
          </>
        ) : null
      }
    >
      <button
        type="button"
        className={LINE_MAIN}
        aria-haspopup="dialog"
        disabled={working}
        data-testid="contracts-review"
        onClick={onReview}
      >
        {t("found.review")}
        <span aria-hidden>›</span>
      </button>
      <button
        type="button"
        className={CAPTAIN_QUIET_LINK}
        disabled={working}
        onClick={onLater}
      >
        {t("found.later")}
      </button>
    </Line>
  );
}

/** The answer after confirming, in the place of the question. */
export function ContractsFoundDone({
  headingId,
  confirmed,
  fixedMonthly,
  person,
}: {
  headingId: string;
  confirmed: number;
  /** Null until the page has counted the new ones in. */
  fixedMonthly: number | null;
  person: string | null;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { money } = useFormatBaseMoney();
  return (
    <Line
      headingId={headingId}
      icon={<Check className={LINE_ICON} strokeWidth={2.5} />}
      title={t("found.done", { count: confirmed })}
      detail={
        fixedMonthly != null ? (
          <>
            {t("fixedCostsLabel")} <Amount text={money(fixedMonthly)} />
          </>
        ) : null
      }
    >
      <Link
        href={withHouseholdPersonQuery(CONTRACT_NAV_HREF, person)}
        className={LINE_MAIN}
      >
        {t("found.view")}
        <span aria-hidden>›</span>
      </Link>
    </Line>
  );
}

/** Behind „Prüfen“: what waits for a yes. One button for the rows listed. */
export function ContractsFoundSheet({
  open,
  rows,
  problem,
  undoRow,
  working,
  returnFocus,
  onOpenChange,
  onOpen,
  onUndo,
  onConfirm,
  onLater,
}: {
  open: boolean;
  rows: readonly BridgeFoundContract[];
  problem: ContractsFoundProblem | null;
  /** The last one said no to, for „Rückgängig“. */
  undoRow: HouseholdContractRow | null;
  working: boolean;
  /** Where the keyboard goes on from; false when a row's sheet takes over. */
  returnFocus: () => HTMLElement | null | false;
  onOpenChange: (open: boolean) => void;
  onOpen: (entry: BridgeFoundContract) => void;
  onUndo: (row: HouseholdContractRow) => void;
  onConfirm: () => void;
  onLater: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { money } = useFormatBaseMoney();
  const bodyRef = useRef<HTMLDivElement>(null);
  const count = rows.length;
  const monthly = foundContractsMonthly(rows);
  return (
    <BudgetSheet
      open={open}
      onOpenChange={onOpenChange}
      dismiss="drag"
      fit
      finalFocus={returnFocus}
    >
      <BudgetSheetHeader
        title={count > 0 ? t("found.ask", { count }) : t("found.label")}
        subtitle={
          monthly != null ? (
            <>
              <Amount text={money(monthly)} /> {t("found.perMonth")}
            </>
          ) : null
        }
      />
      <BudgetSheetBody
        ref={bodyRef}
        tabIndex={-1}
        className="gap-0 px-0 py-0 outline-none md:px-0"
      >
        <div className="px-6 py-4 md:px-7">
          {problem && count > 0 ? (
            <div role="alert">
              <p className="font-medium text-foreground">
                {t("found.failedTitle")}
              </p>
              <p className={META}>
                {problem === "changed"
                  ? t("found.changedBody")
                  : t("found.failedBody", { count })}
              </p>
            </div>
          ) : undoRow ? (
            <p className={META}>
              {t("found.rejected", {
                name: visibleContractName(undoRow.displayName, t("untitled")),
              })}{" "}
              <button
                type="button"
                className="captain-focus-ring captain-touch inline-flex min-h-11 items-center rounded-sm font-semibold text-[var(--gold-text)] underline-offset-2 hover:underline sm:min-h-0"
                disabled={working}
                onClick={() => {
                  // This button goes; the keyboard stays in the list.
                  bodyRef.current?.focus({ preventScroll: true });
                  onUndo(undoRow);
                }}
              >
                {t("found.undo")}
              </button>
            </p>
          ) : (
            <p className={META}>{t("found.hint")}</p>
          )}
        </div>
        {count > 0 ? (
          <ul className="list-none divide-y divide-border/40 border-t border-border/40">
            {rows.map((entry) => (
              <FoundRow
                key={entry.row.id}
                entry={entry}
                working={working}
                onOpen={onOpen}
              />
            ))}
          </ul>
        ) : null}
      </BudgetSheetBody>
      {count > 0 ? (
        <BudgetSheetFooter>
          <Button
            type="button"
            variant={problem ? "outline" : "gold"}
            className="captain-touch h-11 w-full"
            disabled={working}
            aria-busy={working}
            data-testid="contracts-confirm-all"
            onClick={onConfirm}
          >
            {problem === "failed"
              ? t("found.retry")
              : t("found.confirm", { count })}
          </Button>
          <LaterButton working={working} onLater={onLater} />
        </BudgetSheetFooter>
      ) : null}
    </BudgetSheet>
  );
}

/** Too few months to find anything: says so and asks for an older file. */
export function ContractsFoundShort({
  headingId,
  span,
  person,
  working,
  onLater,
}: {
  headingId: string;
  span: { from: string; to: string };
  person: string | null;
  working: boolean;
  onLater: () => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { formatLocale } = useFormatBaseMoney();
  return (
    <>
      <div className="px-4 pt-4 pb-3 sm:px-5">
        <h3 id={headingId} className={META}>
          {t("found.label")}
        </h3>
        <p className="mt-0.5 font-[family-name:var(--font-captain-display)] text-2xl font-semibold tracking-tight text-foreground">
          {t("found.noneTitle")}
        </p>
        <p className={cn(META, "mt-1")}>
          {t("found.noneBody", {
            from: formatDateDayLongMonth(span.from, formatLocale),
            to: formatDateDayLongMonth(span.to, formatLocale),
          })}
        </p>
      </div>
      <div className="flex flex-col gap-1 px-4 pb-4 sm:flex-row sm:gap-2 sm:px-5">
        <Button
          variant="outline"
          className={cn(ACTION, "sm:px-5")}
          render={
            <Link
              href={withHouseholdPersonQuery(budgetSpendImportHref(), person)}
            />
          }
        >
          {t("found.older")}
        </Button>
        <LaterButton working={working} onLater={onLater} />
      </div>
    </>
  );
}
