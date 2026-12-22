"use client";

import { ArrowRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { type ReactNode, useId, useState } from "react";

import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Skeleton } from "@/components/ui/skeleton";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

/**
 * "To review" on the Rules page: one panel of decisions. Every row has the
 * same shape — what → result, one grey line that says the consequence, one
 * button, and ⋯ for the rest. Rule suggestions and possible own-account
 * transfers share it; the grey line tells them apart.
 */

/** The commit (Create rule / Mark as transfer): the same quiet outline as "+ Rule". */
export const REVIEW_ROW_ACTION_PRIMARY =
  "captain-quiet-outline captain-touch h-11 min-h-11 px-3 text-base md:text-sm sm:h-9 sm:min-h-9";

/** Fade in when items arrive, so the list below does not just jump. */
const REVIEW_REVEAL =
  "animate-in fade-in-0 duration-300 motion-reduce:animate-none";

/** Same tile size as `BudgetCategoryTile`, for rows without a category. */
export const REVIEW_ROW_TILE =
  "inline-flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted/60 text-muted-foreground";

const FIND_MORE_CLASS =
  "captain-focus-ring captain-touch inline-flex min-h-11 items-center gap-1 rounded-sm text-base font-medium text-[var(--captain-gold-dim)] underline-offset-4 hover:text-foreground hover:underline md:text-sm dark:text-[var(--captain-gold)]";

/** "Create rule: unlimint to Subscriptions" — visible label first (WCAG 2.5.3). */
export function useReviewActionLabel() {
  const t = useTranslations("budget.autopilot.review");
  return (label: string, target: string) =>
    formatMessage(t.raw("actionWithTarget"), { label, target });
}

/** Two rows the size of real ones, so the rules list below does not jump. */
function BudgetRulesReviewPlaceholder({
  title,
  footer,
}: {
  title: string;
  /** "Find rules for…", where the real panel shows it. */
  footer: ReactNode;
}) {
  return (
    <div
      className="rounded-lg border border-border/50 bg-card/30 px-4 pt-3 pb-1"
      data-testid="budget-rules-review-loading"
    >
      <p className="text-base font-semibold leading-6 text-foreground/70 md:text-sm md:leading-5">
        {title}
      </p>
      <ul className="mt-1 list-none p-0" aria-hidden>
        {["w-40", "w-32"].map((width) => (
          <li
            key={width}
            className="flex items-center gap-3 border-b border-border/30 py-2.5 last:border-b-0"
          >
            <Skeleton className="size-8 shrink-0 rounded-lg" />
            <div className="min-w-0 flex-1 space-y-1.5">
              <Skeleton className={cn("h-3.5 max-w-full", width)} />
              <Skeleton className="h-3 w-64 max-w-full" />
            </div>
            <Skeleton className="hidden h-9 w-24 shrink-0 rounded-full sm:block" />
          </li>
        ))}
      </ul>
      {footer ? (
        <div className="border-t border-border/40 py-1">{footer}</div>
      ) : null}
    </div>
  );
}

export function BudgetRulesReviewBlock({
  count,
  loading = false,
  unsortedCount,
  onFindMore,
  children,
}: {
  /** Items waiting across all rows. The panel hides at 0. */
  count: number;
  /** A source has not answered yet. */
  loading?: boolean;
  /** Bookings this month that no rule sorted. */
  unsortedCount: number;
  /** Opens the suggestions sheet over the booking history. */
  onFindMore?: () => void;
  /** Rows (`BudgetRulesReviewRow`). Kept mounted while empty: each source loads itself. */
  children: ReactNode;
}) {
  const t = useTranslations("budget.autopilot.review");
  const headingId = useId();
  const open = count > 0;
  // Hold the panel's space while loading, but only when items are likely
  // (unsorted bookings are known on first paint); otherwise a placeholder
  // that then vanishes would be worse than a late fade-in.
  const holding = loading && !open && unsortedCount > 0;
  // Keep the placeholder mounted only from the first hold until it has
  // collapsed, so an idle page has no empty grid row (and no extra gap).
  const [held, setHeld] = useState(holding);
  const [collapsed, setCollapsed] = useState(false);
  if (holding && !held) setHeld(true);
  const showPlaceholder = !open && held && !collapsed;
  const findMore =
    onFindMore && unsortedCount > 0 ? (
      <button
        type="button"
        className={FIND_MORE_CLASS}
        data-testid="budget-rules-opportunity"
        onClick={onFindMore}
      >
        {t("findMore", { count: unsortedCount })}
        <ArrowRight className="size-3.5 shrink-0" aria-hidden />
      </button>
    ) : null;

  return (
    <>
      {showPlaceholder ? (
        // Collapses smoothly (grid rows 1fr → 0fr) when nothing came back.
        <div
          onTransitionEnd={() => {
            if (!holding) setCollapsed(true);
          }}
          className={cn(
            "grid transition-[grid-template-rows,opacity] duration-200 ease-out motion-reduce:transition-none",
            holding
              ? "grid-rows-[1fr] opacity-100"
              : "grid-rows-[0fr] opacity-0",
          )}
          // Locked only while collapsing; the bones themselves are aria-hidden.
          inert={!holding}
        >
          <div className="min-h-0 overflow-hidden">
            {holding ? (
              <span className="sr-only" role="status">
                {t("loading")}
              </span>
            ) : null}
            <BudgetRulesReviewPlaceholder
              title={t("title")}
              footer={findMore}
            />
          </div>
        </div>
      ) : null}
      <section
        className={cn(
          open
            ? cn(
                // px-4 = the rule list's row inset, so panel tiles line up with list tiles.
                "rounded-lg border border-border/50 bg-card/30 px-4 pt-3 pb-1",
                REVIEW_REVEAL,
              )
            : "contents",
        )}
        aria-labelledby={open ? headingId : undefined}
        data-testid="budget-rules-review"
      >
        {open ? (
          <h2
            id={headingId}
            className="text-base font-semibold leading-6 text-foreground md:text-sm md:leading-5"
          >
            {t("title")}
            <span className="ms-2 font-normal tabular-nums text-muted-foreground">
              {count}
            </span>
          </h2>
        ) : null}
        <ul className={open ? "mt-1 list-none p-0" : "contents"}>{children}</ul>
        {findMore ? (
          open ? (
            <div className="border-t border-border/40 py-1">{findMore}</div>
          ) : showPlaceholder && holding ? null : (
            <div className={REVIEW_REVEAL}>{findMore}</div>
          )
        ) : null}
      </section>
    </>
  );
}

export type BudgetRulesReviewMenuItem = {
  label: string;
  /** Grey note on the right (e.g. "Hidden for 90 days"). */
  note?: string;
  onSelect: () => void;
  disabled?: boolean;
  testId?: string;
};

export function BudgetRulesReviewRow({
  tile,
  title,
  meta,
  primary,
  menuLabel,
  menu,
  children,
  ...rest
}: {
  tile: ReactNode;
  /** Subject → result. */
  title: ReactNode;
  /** One grey line: what kind of item and what the button changes. */
  meta: ReactNode;
  /** The one visible button. */
  primary: ReactNode;
  /** Accessible name of the ⋯ trigger. */
  menuLabel: string;
  menu: BudgetRulesReviewMenuItem[];
  /** Below the row (overlap note, expanded bookings). */
  children?: ReactNode;
  "data-ai-generated"?: "true";
  "data-testid"?: string;
}) {
  return (
    <li className="border-b border-border/30 py-2.5 last:border-b-0" {...rest}>
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:gap-4">
        <div className="flex min-w-0 flex-1 items-center gap-3">
          {tile}
          <div className="min-w-0">
            <p className="break-words text-base font-semibold leading-5 tracking-tight text-foreground md:text-sm">
              {title}
            </p>
            <p className="mt-0.5 captain-type-meta text-muted-foreground">
              {meta}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2 ps-11 sm:ps-0">
          {primary}
          <DropdownMenu>
            <DropdownMenuTrigger
              type="button"
              aria-label={menuLabel}
              render={<CaptainGhostOverflowButton />}
            />
            <DropdownMenuContent
              align="end"
              className="min-w-[12rem] max-w-[min(20rem,calc(100vw-1.5rem))]"
            >
              {menu.map((item) => (
                <DropdownMenuItem
                  key={item.label}
                  disabled={item.disabled}
                  data-testid={item.testId}
                  onClick={item.onSelect}
                  // Note under the label, not beside it: side by side, a short
                  // menu squeezed "Not now" onto two lines.
                  className="flex-col items-start gap-0.5 px-2 py-1.5"
                >
                  <span className="text-left">{item.label}</span>
                  {item.note ? (
                    <span className="captain-type-meta text-muted-foreground">
                      {item.note}
                    </span>
                  ) : null}
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
      {children}
    </li>
  );
}
