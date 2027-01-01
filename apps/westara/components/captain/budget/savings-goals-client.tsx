"use client";

import { SETTINGS_BILLING_PATH } from "@captain/billing-shared";
import { Plus } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { SavingsGoalRing } from "@/components/captain/budget/savings-goal-ring";
import { SavingsGoalSheet } from "@/components/captain/budget/savings-goal-sheet";
import { CaptainEmptyState } from "@/components/captain/captain-empty-state";
import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { Illustration } from "@/components/captain/illustration";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type {
  SavingsGoalCard,
  SavingsGoalPotLine,
  SavingsGoalPotOption,
} from "@/lib/captain/budget/savings-goals-shared";
import {
  formatMoney,
  formatMonthYear,
  formatPercentPoints,
} from "@/lib/captain/core/formatters";
import {
  CAPTAIN_EMPTY_BTN_GOLD,
  CAPTAIN_HEADER_ACTION_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

function splitOnce(template: string, token: string): [string, string] {
  const index = template.indexOf(token);
  if (index < 0) return [template, ""];
  return [template.slice(0, index), template.slice(index + token.length)];
}

/** Raw catalog string. `t()` formats ICU and, with `{amount}` unset, returns the key path. */
function rawTemplate(value: unknown): string {
  return typeof value === "string" ? value : "";
}

function MoneyLine({
  template,
  amount,
  month,
}: {
  template: string;
  amount: string;
  month: string;
}) {
  const withMonth = template.replace("{month}", month);
  const [before, after] = splitOnce(withMonth, "{amount}");
  return (
    <>
      {before}
      <FormattedAmount text={amount} className="whitespace-nowrap" />
      {after}
    </>
  );
}

function PotLinks({
  goal,
  formatLocale,
}: {
  goal: SavingsGoalCard;
  formatLocale: string;
}) {
  const pots = goal.pots ?? [];
  if (pots.length === 0) {
    const accountLine = goal.accountLabels.join(" · ");
    if (!accountLine) return null;
    return (
      <p
        className="truncate captain-type-meta text-muted-foreground"
        title={accountLine}
      >
        {accountLine}
      </p>
    );
  }
  const showBalance = pots.length > 1;
  return (
    <p
      className={cn(
        "min-w-0 text-muted-foreground",
        showBalance ? "text-sm leading-snug" : "truncate captain-type-meta",
      )}
    >
      {pots.map((pot, index) => (
        <span key={pot.id}>
          {index > 0 ? " · " : null}
          <PotLink
            pot={pot}
            showBalance={showBalance}
            goal={goal}
            formatLocale={formatLocale}
          />
        </span>
      ))}
    </p>
  );
}

function PotLink({
  pot,
  showBalance,
  goal,
  formatLocale,
}: {
  pot: SavingsGoalPotLine;
  showBalance: boolean;
  goal: SavingsGoalCard;
  formatLocale: string;
}) {
  const amount =
    showBalance && pot.balance != null
      ? formatMoney(pot.balance, goal.currency, true, formatLocale)
      : null;
  const className =
    "captain-focus-ring rounded-sm underline-offset-2 hover:underline";
  const body = (
    <>
      {pot.name}
      {amount ? (
        <>
          {" "}
          <FormattedAmount text={amount} className="whitespace-nowrap" />
        </>
      ) : null}
    </>
  );
  if (!pot.href) return <span className={className}>{body}</span>;
  return (
    <Link
      href={pot.href}
      data-testid="savings-goal-pot"
      className={cn(className, "pointer-events-auto relative z-[1]")}
    >
      {body}
    </Link>
  );
}

/** Reached or late, shared accounts, and a balance that is not complete. */
function GoalNotes({ goal }: { goal: SavingsGoalCard }) {
  const t = useTranslations("pages.savingsGoals");
  return (
    <>
      {goal.status === "reached" || goal.status === "date_passed" ? (
        <p
          className={cn(
            "mt-2 w-fit rounded-full border border-border/70 px-2.5 py-1 captain-type-meta",
            goal.status === "reached" && "text-foreground",
          )}
        >
          {goal.status === "reached" ? t("reached") : t("datePassed")}
        </p>
      ) : null}
      {goal.sharing ? (
        <p className="captain-type-meta break-words">
          {t(goal.sharing.whole ? "shared" : "sharedPart", {
            count: goal.sharing.count,
            goal: goal.sharing.goal,
          })}
        </p>
      ) : null}
      {goal.balanceIncomplete ? (
        <p className="captain-type-meta">{t("incomplete")}</p>
      ) : null}
    </>
  );
}

function GoalCard({
  goal,
  onOpen,
}: {
  goal: SavingsGoalCard;
  onOpen: (() => void) | null;
}) {
  const t = useTranslations("pages.savingsGoals");
  const formatLocale = useFormatLocale();
  const month = goal.targetDate
    ? formatMonthYear(
        Number(goal.targetDate.slice(0, 4)),
        Number(goal.targetDate.slice(5, 7)),
        formatLocale,
      )
    : "";
  const currentText = formatMoney(
    goal.current,
    goal.currency,
    true,
    formatLocale,
  );
  const targetText = formatMoney(
    goal.target,
    goal.currency,
    true,
    formatLocale,
  );
  const balanceTemplate = rawTemplate(t.raw("currentOfTarget"));
  const [beforeCurrent, rest] = splitOnce(balanceTemplate, "{current}");
  const [between, afterTarget] = splitOnce(rest, "{target}");
  const tone = goal.status === "date_passed" ? "muted" : "gold";
  const percentText = formatPercentPoints(goal.percent, formatLocale, 0);

  const className =
    "flex h-full flex-col rounded-xl border border-card-line/70 bg-card text-left";
  const body = (
    <div
      className={cn(
        "flex min-w-0 flex-1 flex-col gap-5 p-5",
        onOpen && "pointer-events-none relative z-[1]",
      )}
    >
      <SavingsGoalRing
        percent={goal.percent}
        tone={tone}
        pacePercent={goal.pacePercent}
        label={t("ringLabel", { name: goal.name, percent: goal.percent })}
      >
        <FormattedAmount
          text={percentText}
          zero="figure"
          className="text-3xl font-semibold leading-none"
        />
      </SavingsGoalRing>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        <h2 className="truncate text-base font-semibold leading-snug">
          {goal.name}
        </h2>
        <PotLinks goal={goal} formatLocale={formatLocale} />
        <p className="mt-2 text-base leading-snug">
          {beforeCurrent}
          <FormattedAmount text={currentText} className="whitespace-nowrap" />
          {between}
          <FormattedAmount text={targetText} className="whitespace-nowrap" />
          {afterTarget}
        </p>
        {goal.perMonth != null && month ? (
          <p className="captain-type-meta">
            <MoneyLine
              template={rawTemplate(t.raw("perMonth"))}
              amount={formatMoney(
                goal.perMonth,
                goal.currency,
                true,
                formatLocale,
              )}
              month={month}
            />
          </p>
        ) : null}
        {goal.lump != null && month ? (
          <p className="captain-type-meta">
            <MoneyLine
              template={rawTemplate(t.raw("untilMonth"))}
              amount={formatMoney(goal.lump, goal.currency, true, formatLocale)}
              month={month}
            />
          </p>
        ) : null}
        <GoalNotes goal={goal} />
      </div>
    </div>
  );
  if (!onOpen) {
    return (
      <article data-testid="savings-goal-card" className={className}>
        {body}
      </article>
    );
  }
  return (
    <article
      data-testid="savings-goal-card"
      className={cn(
        className,
        "relative transition-colors duration-captain-whisper ease-captain-calm hover:bg-muted/30 motion-reduce:transition-none",
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        aria-label={`${t("edit")}, ${goal.name}`}
        className="absolute inset-0 rounded-xl captain-focus-ring"
      />
      {body}
    </article>
  );
}

export function SavingsGoalsClient({
  goals,
  pots,
  currency,
  canWrite,
  limit,
  count,
  limitReason,
}: {
  goals: SavingsGoalCard[];
  pots: SavingsGoalPotOption[];
  currency: string;
  canWrite: boolean;
  limit: number;
  count: number;
  limitReason: "upgrade" | "cap";
}) {
  const t = useTranslations("pages.savingsGoals");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<SavingsGoalCard | null>(null);
  const atLimit = count >= limit;
  const copy = {
    add: t("add"),
    edit: t("edit"),
    save: t("save"),
    cancel: t("cancel"),
    delete: t("delete"),
    deleteConfirm: t("deleteConfirm"),
    confirmDelete: t("confirmDelete"),
    name: t("name"),
    namePlaceholder: t("namePlaceholder"),
    amount: t("amount"),
    date: t("date"),
    dateOptional: t("dateOptional"),
    accounts: t("accounts"),
    accountsHint: t("accountsHint"),
    accountsRequired: t("accountsRequired"),
    noAccounts: t("noAccounts"),
    accountsLink: t("accountsLink"),
    doesNotMove: t("doesNotMove"),
    close: t("close"),
    invalid: t("invalid"),
    upgrade: t("upgrade"),
    upgradeLink: t("upgradeLink"),
    cap: t("cap"),
    saveError: t("saveError"),
    deleteError: t("deleteError"),
  };

  function openCreate() {
    setEditing(null);
    setOpen(true);
  }

  function openEdit(goal: SavingsGoalCard) {
    setEditing(goal);
    setOpen(true);
  }

  return (
    <CaptainPageShell
      className="savings-goals-page-shell"
      title={t("title")}
      titleBadge={<HouseholdPersonFilterChip />}
      description={t("shellDescription")}
      wide
      compact
      showDescription
      actions={
        // Exactly one add button: the empty state carries it, unless the limit
        // hides that one; then the disabled header button explains the cap.
        canWrite && (goals.length > 0 || atLimit) ? (
          /* Same quiet "+ Label" pill as every page header. Gold stays on the arcs. */
          <Button
            type="button"
            variant="outline"
            size="sm"
            className={CAPTAIN_HEADER_ACTION_CLASS}
            disabled={atLimit}
            aria-label={t("add")}
            title={t("add")}
            data-testid="savings-goal-add"
            onClick={openCreate}
          >
            <Plus className="size-4 shrink-0" aria-hidden />
            <span className="hidden sm:inline">{t("addShort")}</span>
          </Button>
        ) : null
      }
      meta={
        atLimit ? (
          <p className="captain-type-meta">
            {limitReason === "upgrade" ? (
              <>
                {t("upgrade")}{" "}
                <Link href={SETTINGS_BILLING_PATH} className="underline">
                  {t("upgradeLink")}
                </Link>
              </>
            ) : (
              t("cap")
            )}
          </p>
        ) : null
      }
    >
      {goals.length === 0 ? (
        <CaptainEmptyState
          picture={<Illustration name="no-goals" />}
          title={t("empty")}
          description={t("emptyBody")}
        >
          {canWrite && !atLimit ? (
            <Button
              type="button"
              variant="gold"
              className={CAPTAIN_EMPTY_BTN_GOLD}
              data-testid="savings-goal-empty-add"
              onClick={openCreate}
            >
              <Plus className="size-3.5" aria-hidden />
              {t("add")}
            </Button>
          ) : null}
        </CaptainEmptyState>
      ) : (
        <div
          data-testid="savings-goals-page"
          className="fleet-stagger grid gap-4 sm:grid-cols-2 xl:grid-cols-3"
        >
          {goals.map((goal) => (
            <GoalCard
              key={goal.id}
              goal={goal}
              onOpen={canWrite ? () => openEdit(goal) : null}
            />
          ))}
        </div>
      )}
      {canWrite ? (
        <SavingsGoalSheet
          open={open}
          goal={editing}
          pots={pots}
          currency={currency}
          limitReason={limitReason}
          copy={copy}
          onOpenChange={setOpen}
          onSaved={(kind) => {
            captainToast.success(kind === "delete" ? t("deleted") : t("saved"));
            router.refresh();
          }}
        />
      ) : null}
    </CaptainPageShell>
  );
}
