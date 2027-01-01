"use client";

import {
  ArrowDownLeft,
  ArrowUpRight,
  ChevronRight,
  Ellipsis,
  Wallet,
} from "lucide-react";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { BudgetCategoryIcon } from "@/components/captain/budget/budget-category-icon";
import {
  type CashTapeFilter,
  cashTapeDayNet,
  cashTapeHasBothSides,
  cashTapeMatches,
  cashTapePreviewGroups,
} from "@/components/captain/cash/cash-tape-list-shared";
import { formatCashSigned } from "@/components/captain/cash/cash-wallet-face";
import {
  FormattedAmount,
  FormattedDate,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { formatCashCardFullDate } from "@/lib/captain/bridge/bridge-cash-card-state-shared";
import type { CashArrivalEntry } from "@/lib/captain/budget/budget-cash-tape-shared";
import { cn } from "@/lib/utils";

/** Newest first, grouped by ISO day. */
function groupArrival(
  entries: readonly CashArrivalEntry[],
): { date: string; entries: CashArrivalEntry[] }[] {
  const groups = new Map<string, CashArrivalEntry[]>();
  for (const entry of entries) {
    const day = entry.date.length >= 10 ? entry.date.slice(0, 10) : "";
    const list = groups.get(day);
    if (list) list.push(entry);
    else groups.set(day, [entry]);
  }
  return [...groups.entries()].map(([date, list]) => ({ date, entries: list }));
}

function isoDay(offset: number): string {
  const day = new Date();
  day.setDate(day.getDate() + offset);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${day.getFullYear()}-${pad(day.getMonth() + 1)}-${pad(day.getDate())}`;
}

function deltaText(value: number, money: (n: number) => string): string {
  const text = formatCashSigned(value, money);
  return value > 0 ? `+${text}` : text;
}

type CashArrivalHistoryProps = {
  entries: readonly CashArrivalEntry[];
  onEdit: (budgetId: string) => void;
  /** Opening balance or a hand-typed movement. */
  onEditLedger: (entry: CashArrivalEntry) => void;
  onUndo: (identityId: string) => void;
};

/**
 * Portemonnaie Verlauf. One card per day, newest first.
 * A week stays open. Rein / Raus filters when both exist.
 * A wallet Ausgabe, the opening and a hand-typed movement are row buttons.
 * The plug, withdrawals and deposits are read-only.
 */
export function CashArrivalHistory({
  entries,
  onEdit,
  onEditLedger,
  onUndo,
}: CashArrivalHistoryProps) {
  const t = useTranslations("cash");
  const [filter, setFilter] = useState<CashTapeFilter>("all");
  const [showAll, setShowAll] = useState(false);
  const showFilter = cashTapeHasBothSides(entries);
  const active: CashTapeFilter = showFilter ? filter : "all";
  const groups = groupArrival(
    entries.filter((entry) => cashTapeMatches(entry, active)),
  );
  const { visible, hidden } = cashTapePreviewGroups(groups, showAll);

  if (entries.length === 0) {
    return (
      <div className="cash-surface cash-tape__empty" data-cash-tape>
        <p className="cash-tape__empty-title">{t("page.historyEmpty")}</p>
        <p className="captain-type-meta text-pretty">
          {t("history.emptyHint")}
        </p>
      </div>
    );
  }

  return (
    <div className="cash-tape" data-cash-tape>
      {showFilter ? (
        <SegmentedControl
          aria-label={t("history.filterLabel")}
          className="captain-segmented--calm cash-tape__filter"
          options={[
            { value: "all", label: t("history.filterAll") },
            { value: "in", label: t("history.filterIn") },
            { value: "out", label: t("history.filterOut") },
          ]}
          value={active}
          onChange={setFilter}
        />
      ) : null}
      {visible.length === 0 ? (
        <p className="captain-type-meta text-pretty" data-cash-tape-empty>
          {t("history.filterEmpty")}
        </p>
      ) : (
        visible.map((group) => (
          <CashTapeDay
            key={group.date || "plug"}
            date={group.date}
            entries={group.entries}
            onEdit={onEdit}
            onEditLedger={onEditLedger}
            onUndo={onUndo}
          />
        ))
      )}
      {hidden > 0 ? (
        <button
          type="button"
          className="cash-tape__more captain-focus-ring"
          data-cash-tape-more
          onClick={() => setShowAll(true)}
        >
          <span>{t("history.showOlder")}</span>
          <span className="cash-tape__more-count">{hidden}</span>
        </button>
      ) : null}
    </div>
  );
}

function CashTapeDay({
  date,
  entries,
  onEdit,
  onEditLedger,
  onUndo,
}: {
  date: string;
  entries: readonly CashArrivalEntry[];
  onEdit: (budgetId: string) => void;
  onEditLedger: (entry: CashArrivalEntry) => void;
  onUndo: (identityId: string) => void;
}) {
  const t = useTranslations("cash");
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const today = isoDay(0);
  const yesterday = isoDay(-1);
  const label = !date
    ? null
    : date === today
      ? t("page.today")
      : date === yesterday
        ? t("page.yesterday")
        : formatCashCardFullDate(date, formatLocale);
  const net = cashTapeDayNet(entries);

  return (
    <section className="cash-tape__day">
      {label ? (
        <header className="cash-tape__day-head">
          <h3 className="cash-tape__day-label">
            {date === today || date === yesterday ? (
              label
            ) : (
              <FormattedDate text={label ?? ""} />
            )}
          </h3>
          {net == null ? null : (
            <p className={cn("cash-tape__amount", amountTone(net))}>
              <FormattedAmount text={deltaText(net, money)} />
            </p>
          )}
        </header>
      ) : null}
      <ul className="cash-surface cash-tape__rows">
        {entries.map((entry) => (
          <CashTapeRow
            key={entry.id}
            entry={entry}
            onEdit={onEdit}
            onEditLedger={onEditLedger}
            onUndo={onUndo}
          />
        ))}
      </ul>
    </section>
  );
}

function amountTone(value: number): string {
  if (value > 0) return "cash-tape__amount--in";
  if (value < 0) return "cash-tape__amount--out";
  return "cash-tape__amount--zero";
}

function CashTapeMark({ entry }: { entry: CashArrivalEntry }) {
  if (entry.category) {
    return (
      <span className="cash-tape__mark" aria-hidden>
        <BudgetCategoryIcon category={entry.category} />
      </span>
    );
  }
  const Icon =
    entry.origin === "opening"
      ? Wallet
      : entry.origin === "plug"
        ? Ellipsis
        : entry.signed < 0
          ? ArrowUpRight
          : ArrowDownLeft;
  return (
    <span className="cash-tape__mark" aria-hidden>
      <Icon className="size-4" strokeWidth={1.75} />
    </span>
  );
}

function CashTapeRow({
  entry,
  onEdit,
  onEditLedger,
  onUndo,
}: {
  entry: CashArrivalEntry;
  onEdit: (budgetId: string) => void;
  onEditLedger: (entry: CashArrivalEntry) => void;
  onUndo: (identityId: string) => void;
}) {
  const t = useTranslations("cash");
  const budgetCopy = useBudgetCopy();
  const { money } = useFormatBaseMoney();
  const editable = Boolean(entry.budgetId ?? entry.ledgerEdit);
  const title = tapeTitle(entry, t, budgetCopy.categoryLabel);
  const whisper = tapeWhisper(entry, t);
  const amount = deltaText(entry.signed, money);
  const stand = t("history.running", {
    amount: formatCashSigned(entry.running, money),
  });

  return (
    <li
      className="cash-tape__row"
      data-cash-tape-origin={entry.origin}
      data-cash-tape-editable={editable ? "true" : "false"}
    >
      <CashTapeMark entry={entry} />
      <div className="cash-tape__copy">
        {editable ? (
          <button
            type="button"
            className="cash-tape__hit"
            aria-label={t("history.editAria", { title, amount, stand })}
            onClick={() =>
              entry.budgetId ? onEdit(entry.budgetId) : onEditLedger(entry)
            }
          >
            <span className="cash-tape__title">{title}</span>
          </button>
        ) : (
          <span className="cash-tape__title">{title}</span>
        )}
        {whisper || entry.undoIdentityId ? (
          <p className="cash-tape__meta">
            {whisper ? (
              <span className="captain-type-meta">{whisper}</span>
            ) : null}
            {entry.undoIdentityId ? (
              <button
                type="button"
                className="cash-tape__undo captain-focus-ring"
                onClick={(event) => {
                  event.stopPropagation();
                  onUndo(entry.undoIdentityId as string);
                }}
              >
                {t("actions.undo")}
              </button>
            ) : null}
          </p>
        ) : null}
      </div>
      <div className="cash-tape__figures">
        <span className={cn("cash-tape__amount", amountTone(entry.signed))}>
          <FormattedAmount text={amount} />
        </span>
        <span className="cash-tape__stand">
          <FormattedNumericText text={stand} zero="figure" />
        </span>
      </div>
      {editable ? (
        <ChevronRight className="cash-tape__chevron" aria-hidden />
      ) : (
        <span className="cash-tape__chevron" aria-hidden />
      )}
    </li>
  );
}

function tapeTitle(
  entry: CashArrivalEntry,
  t: ReturnType<typeof useTranslations<"cash">>,
  categoryLabel: (category: string) => string,
): string {
  if (entry.origin === "opening") return t("history.opening");
  if (entry.origin === "plug") return t("history.plug");
  if (entry.category) return categoryLabel(entry.category);
  return entry.origin === "out" ? t("history.left") : t("history.arrived");
}

function tapeWhisper(
  entry: CashArrivalEntry,
  t: ReturnType<typeof useTranslations<"cash">>,
): string | null {
  if (!entry.category) return null;
  if (entry.origin === "in") return t("history.arrived");
  if (entry.origin === "out") return t("history.left");
  return null;
}
