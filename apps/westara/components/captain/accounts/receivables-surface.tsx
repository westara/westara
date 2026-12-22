"use client";

import { MoreHorizontal } from "lucide-react";
import { useMemo, useState } from "react";
import type { ReceivableDetailMode } from "@/components/captain/accounts/receivable-detail-sheet";
import { ReceivableDetailSheet } from "@/components/captain/accounts/receivable-detail-sheet";
import { ReceivableFormSheet } from "@/components/captain/accounts/receivable-form-sheet";
import { ReceivablePaidMark } from "@/components/captain/accounts/receivable-paid-mark";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { useFormatLocale } from "@/hooks/use-format-locale";
import type { ReceivablesCopy } from "@/hooks/use-receivables-copy";
import { useReceivablesCopy } from "@/hooks/use-receivables-copy";
import { dispatchAccountsRowsRefresh } from "@/lib/captain/accounts/accounts-page-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import {
  receivableLayout,
  receivableScheduleFacts,
} from "@/lib/captain/receivables/receivable-balance-shared";
import type { ReceivableAccountView } from "@/lib/captain/receivables/receivable-types-shared";
import { cn } from "@/lib/utils";

type ReceivablesSurfaceProps = {
  rows: readonly AccountSettingsRow[];
  baseCurrency: string;
  /** Verliehenes Geld filter: card list instead of the account rows. */
  active: boolean;
  /** Bumped by Manuelles Konto → Verliehenes Geld. Opens the create sheet. */
  createTicket?: number;
  /** Account-list click. Opens the same loan sheet as a card. */
  openId?: string | null;
  onOpenIdClear?: () => void;
  /** Named Inhaber already on the book, for the create and edit form. */
  ownerChips?: readonly string[];
};

type DetailState = {
  id: string;
  mode: ReceivableDetailMode;
  closeKind: "forgiven" | "written_off";
};

const DONE = new Set(["repaid", "forgiven", "written_off"]);

export function ReceivablesSurface({
  rows,
  baseCurrency,
  active,
  createTicket = 0,
  openId = null,
  onOpenIdClear,
  ownerChips = [],
}: ReceivablesSurfaceProps) {
  const copy = useReceivablesCopy();
  const [form, setForm] = useState<{
    mode: "create" | "edit";
    id: string | null;
  } | null>(null);
  const [detail, setDetail] = useState<DetailState | null>(null);
  const [openedFromList, setOpenedFromList] = useState<string | null>(null);
  const [seenCreateTicket, setSeenCreateTicket] = useState(createTicket);
  if (createTicket !== seenCreateTicket) {
    setSeenCreateTicket(createTicket);
    if (createTicket > 0) setForm({ mode: "create", id: null });
  }
  if (openId && openId !== openedFromList) {
    setOpenedFromList(openId);
    setDetail({ id: openId, mode: "detail", closeKind: "forgiven" });
  } else if (!openId && openedFromList) {
    setOpenedFromList(null);
  }
  const layout = receivableLayout(rows.length);
  const editing = rows.find((row) => row.id === form?.id) ?? null;
  const detailRow = rows.find((row) => row.id === detail?.id) ?? null;
  const chips = useMemo(() => {
    const names = new Set<string>();
    for (const row of rows) {
      const name = row.name.trim();
      if (name) names.add(name);
    }
    return [...names].slice(0, 6);
  }, [rows]);
  const openRows = rows.filter(
    (row) => !DONE.has(row.receivable?.lifecycle ?? "open"),
  );
  const doneRows = rows.filter((row) =>
    DONE.has(row.receivable?.lifecycle ?? ""),
  );

  function saved() {
    dispatchAccountsRowsRefresh();
  }

  function reopenDetail(row: AccountSettingsRow) {
    setDetail({
      id: row.id,
      mode: "reopen",
      closeKind:
        row.receivable?.lifecycle === "written_off"
          ? "written_off"
          : "forgiven",
    });
  }

  if (!active && form == null && detail == null) return null;

  return (
    <div className="flex flex-col gap-3">
      {active ? (
        <>
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="captain-button captain-button-outline h-11 px-4"
              onClick={() => setForm({ mode: "create", id: null })}
            >
              {copy.add}
            </button>
          </div>
          <div
            className={cn(
              layout === "cards"
                ? "grid gap-3 md:grid-cols-2"
                : "flex flex-col gap-2",
            )}
          >
            {openRows.map((row) => (
              <ReceivableItem
                key={row.id}
                row={row}
                layout={layout}
                copy={copy}
                onOpen={() =>
                  setDetail({
                    id: row.id,
                    mode: "detail",
                    closeKind: "forgiven",
                  })
                }
                onPay={() =>
                  setDetail({ id: row.id, mode: "pay", closeKind: "forgiven" })
                }
                onEdit={() => setForm({ mode: "edit", id: row.id })}
                onForgive={() =>
                  setDetail({
                    id: row.id,
                    mode: "close",
                    closeKind: "forgiven",
                  })
                }
                onWriteOff={() =>
                  setDetail({
                    id: row.id,
                    mode: "close",
                    closeKind: "written_off",
                  })
                }
                onDelete={() =>
                  setDetail({
                    id: row.id,
                    mode: "delete",
                    closeKind: "forgiven",
                  })
                }
                onReopen={() => reopenDetail(row)}
              />
            ))}
          </div>
          {doneRows.length > 0 ? (
            <details className="border-t border-border/50 pt-2">
              <summary className="captain-touch flex h-11 cursor-pointer items-center text-sm font-medium">
                {copy.done}
              </summary>
              <div className="flex flex-col gap-2 pb-2">
                {doneRows.map((row) => (
                  <ReceivableItem
                    key={row.id}
                    row={row}
                    layout="rows"
                    copy={copy}
                    muted
                    onOpen={() =>
                      setDetail({
                        id: row.id,
                        mode: "detail",
                        closeKind: "forgiven",
                      })
                    }
                    onPay={() => undefined}
                    onEdit={() => setForm({ mode: "edit", id: row.id })}
                    onForgive={() => undefined}
                    onWriteOff={() => undefined}
                    onDelete={() =>
                      setDetail({
                        id: row.id,
                        mode: "delete",
                        closeKind: "forgiven",
                      })
                    }
                    onReopen={() => reopenDetail(row)}
                  />
                ))}
              </div>
            </details>
          ) : null}
        </>
      ) : null}
      <ReceivableFormSheet
        key={form ? `${form.mode}-${form.id ?? "new"}` : "closed-form"}
        open={form != null}
        mode={form?.mode ?? "create"}
        row={editing}
        baseCurrency={baseCurrency}
        borrowerChips={chips.filter((name) => name !== editing?.name)}
        ownerChips={ownerChips}
        onOpenChange={(next) => {
          if (!next) setForm(null);
        }}
        onSaved={saved}
      />
      <ReceivableDetailSheet
        key={
          detail
            ? `${detail.id}-${detail.mode}-${detail.closeKind}`
            : "closed-detail"
        }
        open={detail != null}
        row={detailRow}
        mode={detail?.mode ?? "detail"}
        closeKind={detail?.closeKind ?? "forgiven"}
        layout={layout}
        onOpenChange={(next) => {
          if (!next) {
            setDetail(null);
            onOpenIdClear?.();
          }
        }}
        onSaved={saved}
        onEdit={() => {
          const id = detail?.id;
          if (!id) return;
          setDetail(null);
          onOpenIdClear?.();
          setForm({ mode: "edit", id });
        }}
        onPay={() => {
          if (!detail) return;
          setDetail({ ...detail, mode: "pay" });
        }}
        onForgive={() => {
          if (!detail) return;
          setDetail({ ...detail, mode: "close", closeKind: "forgiven" });
        }}
        onWriteOff={() => {
          if (!detail) return;
          setDetail({ ...detail, mode: "close", closeKind: "written_off" });
        }}
        onReopen={() => {
          if (!detail) return;
          setDetail({ ...detail, mode: "reopen" });
        }}
        onDelete={() => {
          if (!detail) return;
          setDetail({ ...detail, mode: "delete" });
        }}
        onReturn={() => {
          if (!detail) return;
          setDetail({ ...detail, mode: "detail" });
        }}
      />
    </div>
  );
}

function ReceivableItem({
  row,
  layout,
  copy,
  muted = false,
  onOpen,
  onPay,
  onEdit,
  onForgive,
  onWriteOff,
  onReopen,
  onDelete,
}: {
  row: AccountSettingsRow;
  layout: "cards" | "rows";
  copy: ReceivablesCopy;
  muted?: boolean;
  onOpen: () => void;
  onPay: () => void;
  onEdit: () => void;
  onForgive: () => void;
  onWriteOff: () => void;
  onReopen: () => void;
  onDelete: () => void;
}) {
  const formatLocale = useFormatLocale();
  const view = row.receivable;
  if (!view) return null;
  const today = isoDateToday();
  const facts = receivableScheduleFacts({
    planKind: view.planKind,
    instalment: view.instalment,
    firstDue: view.firstDue,
    dueDate: view.dueDate,
    openBalance: view.openBalance,
    closedReason: view.closedReason,
    today,
  });
  const money = (value: number) =>
    formatMoney(value, row.nativeCurrency, true, formatLocale);
  const payoutDate =
    view.events.find((event) => event.kind === "payout")?.date ??
    row.purchaseDate;
  const closed = view.lifecycle === "repaid" || view.closedReason != null;
  const overdue = facts.whisper === "overdue" && facts.daysLate > 0;
  const dueSoon = facts.whisper === "due_soon" && facts.daysLate >= 1;

  return (
    <article
      className={cn(
        "rounded-lg border border-border/60 bg-card",
        muted && "opacity-70",
      )}
    >
      <div className="flex items-start gap-2 p-3">
        <button
          type="button"
          className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left"
          onClick={onOpen}
        >
          {layout === "cards" ? (
            <ReceivablePaidMark share={view.paidShare} size={44} />
          ) : null}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-base font-semibold">
              {row.name}
            </span>
            {layout === "rows" ? (
              <ReceivablePaidMark share={view.paidShare} size="bar" />
            ) : null}
            <span className="mt-1 block font-mono text-base tabular-nums">
              <FormattedAmount text={money(view.openBalance)} />{" "}
              <span className="captain-type-meta font-sans text-muted-foreground">
                {copy.openWord}
              </span>
            </span>
            <span className="captain-type-meta block text-muted-foreground">
              {copy.ofAmount(money(view.paidOut))}
              {payoutDate
                ? ` · ${copy.since(formatDate(payoutDate, formatLocale))}`
                : ""}
            </span>
            <StateLine
              view={view}
              copy={copy}
              overdue={overdue}
              dueSoon={dueSoon}
              daysLate={facts.daysLate}
              formatLocale={formatLocale}
            />
            {view.fxMissing && view.openBalance > 0 ? (
              <span className="captain-type-meta block text-muted-foreground">
                {copy.fxMissing}
              </span>
            ) : null}
          </span>
        </button>
        <ItemMenu
          copy={copy}
          closed={closed}
          reopenLabel={
            view.lifecycle === "written_off"
              ? copy.reopenWriteOff
              : view.lifecycle === "forgiven"
                ? copy.reopenForgiven
                : null
          }
          onEdit={onEdit}
          onForgive={onForgive}
          onWriteOff={onWriteOff}
          onReopen={onReopen}
          onDelete={onDelete}
        />
      </div>
      {!closed && view.openBalance > 0 ? (
        <div className="flex flex-col gap-2 border-t border-border/50 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
          <p className="captain-type-meta text-muted-foreground">
            {facts.dueDate && facts.amount != null
              ? `${copy.nextRate} ${money(facts.amount)} ${copy.onDate(formatDate(facts.dueDate, formatLocale))}`
              : copy.stateOpen}
          </p>
          <button
            type="button"
            className="captain-button captain-button-outline h-11 px-4 sm:w-auto"
            onClick={onPay}
          >
            {copy.payment}
          </button>
        </div>
      ) : null}
    </article>
  );
}

function StateLine({
  view,
  copy,
  overdue,
  dueSoon,
  daysLate,
  formatLocale,
}: {
  view: ReceivableAccountView;
  copy: ReceivablesCopy;
  overdue: boolean;
  dueSoon: boolean;
  daysLate: number;
  formatLocale: string;
}) {
  if (view.lifecycle === "repaid" && view.closedAt) {
    return (
      <span className="captain-type-meta block text-muted-foreground">
        {copy.repaidOn(formatDate(view.closedAt.slice(0, 10), formatLocale))}
      </span>
    );
  }
  if (view.lifecycle === "forgiven" || view.lifecycle === "written_off") {
    return (
      <span className="captain-type-meta block text-muted-foreground">
        {view.lifecycle === "forgiven"
          ? copy.stateForgiven
          : copy.stateWrittenOff}
      </span>
    );
  }
  if (overdue) {
    return (
      <span className="receivable-overdue captain-type-meta flex items-center gap-2">
        <span className="receivable-dot--overdue size-1.5 rounded-full" />
        {copy.overdueSince(daysLate)}
      </span>
    );
  }
  if (dueSoon) {
    return (
      <span className="captain-type-meta flex items-center gap-2 text-muted-foreground">
        <span className="receivable-dot--due size-1.5 rounded-full" />
        {copy.dueSince(daysLate)}
      </span>
    );
  }
  if (view.lifecycle === "partly_repaid") {
    return (
      <span className="captain-type-meta block text-muted-foreground">
        {copy.statePartly}
      </span>
    );
  }
  return null;
}

function ItemMenu({
  copy,
  closed,
  reopenLabel,
  onEdit,
  onForgive,
  onWriteOff,
  onReopen,
  onDelete,
}: {
  copy: ReceivablesCopy;
  closed: boolean;
  reopenLabel: string | null;
  onEdit: () => void;
  onForgive: () => void;
  onWriteOff: () => void;
  onReopen: () => void;
  onDelete: () => void;
}) {
  return (
    <Popover>
      <PopoverTrigger
        className="captain-touch inline-flex size-11 items-center justify-center rounded-md"
        aria-label={copy.menu}
      >
        <MoreHorizontal className="size-4" aria-hidden />
      </PopoverTrigger>
      <PopoverContent className="flex w-64 flex-col p-1">
        <MenuButton label={copy.edit} onClick={onEdit} />
        {closed ? null : (
          <>
            <MenuButton label={copy.forgive} onClick={onForgive} />
            <MenuButton label={copy.writeOff} onClick={onWriteOff} />
          </>
        )}
        {reopenLabel ? (
          <MenuButton label={reopenLabel} onClick={onReopen} />
        ) : null}
        <MenuButton label={copy.remove} onClick={onDelete} />
      </PopoverContent>
    </Popover>
  );
}

function MenuButton({
  label,
  onClick,
}: {
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className="h-11 rounded-md px-3 text-left text-sm hover:bg-muted"
      onClick={onClick}
    >
      {label}
    </button>
  );
}
