"use client";

import {
  Banknote,
  MinusCircle,
  Pencil,
  RotateCcw,
  Trash2,
  Undo2,
} from "lucide-react";
import { useState } from "react";
import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { ReceivablePaidMark } from "@/components/captain/accounts/receivable-paid-mark";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { moneyCurrencySymbol } from "@/components/captain/money-amount-field";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReceivablesCopy } from "@/hooks/use-receivables-copy";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import { formatDate, formatMoney } from "@/lib/captain/core/formatters";
import { receivableScheduleFacts } from "@/lib/captain/receivables/receivable-balance-shared";
import {
  parseReceivableAmount,
  receivableEventLabelKey,
} from "@/lib/captain/receivables/receivable-form-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

export type ReceivableDetailMode =
  | "detail"
  | "pay"
  | "close"
  | "delete"
  | "reopen";

type Mode = ReceivableDetailMode;

type ReceivableDetailSheetProps = {
  open: boolean;
  row: AccountSettingsRow | null;
  mode: Mode;
  closeKind: "forgiven" | "written_off";
  layout: "cards" | "rows";
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
  /** Gold footer. Opens the loan form. */
  onEdit?: () => void;
  /** Aktionen. Each one replaces this view; cancel returns here. */
  onPay?: () => void;
  onForgive?: () => void;
  onWriteOff?: () => void;
  onReopen?: () => void;
  onReturn?: () => void;
};

export function ReceivableDetailSheet({
  open,
  row,
  mode,
  closeKind,
  layout,
  onOpenChange,
  onSaved,
  onEdit,
  onPay,
  onForgive,
  onWriteOff,
  onReopen,
  onReturn,
}: ReceivableDetailSheetProps) {
  const copy = useReceivablesCopy();
  const accountsCopy = useAccountsCopy();
  const isMobile = useIsMobile();
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const view = row?.receivable ?? null;
  const today = isoDateToday();
  const facts =
    view == null
      ? null
      : receivableScheduleFacts({
          planKind: view.planKind,
          instalment: view.instalment,
          firstDue: view.firstDue,
          dueDate: view.dueDate,
          openBalance: view.openBalance,
          closedReason: view.closedReason,
          today,
        });
  const [amount, setAmount] = useState(() => {
    if (!view) return "";
    if (mode === "pay") {
      return String(facts?.amount ?? view.openBalance);
    }
    return String(view.openBalance);
  });
  const [date, setDate] = useState(today);
  const [surplus, setSurplus] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  if (!row || !view) return null;
  const account = row;

  const currencyCode = account.nativeCurrency.trim().toUpperCase() || "EUR";
  const money = (value: number) =>
    formatMoney(value, currencyCode, true, formatLocale);
  const received = money(view.principalReceived + view.interestReceived);

  async function submit(action: Mode = mode) {
    const parsed = parseReceivableAmount(amount);
    if ((action === "pay" || action === "close") && parsed == null) return;
    setSaving(true);
    try {
      if (action === "pay") {
        const result = await captainFetchJson<{
          repayment: number;
          interest: number;
          openBalance: number;
          currency: string;
        }>(`/api/receivables/${account.id}/payments`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            amount: parsed,
            date,
            surplusAsInterest: surplus,
          }),
        });
        captainToast.success(
          copy.toast(
            formatMoney(
              result.repayment + result.interest,
              result.currency,
              true,
              formatLocale,
            ),
            formatMoney(
              result.openBalance,
              result.currency,
              true,
              formatLocale,
            ),
          ),
        );
      } else if (action === "close") {
        await captainFetchJson(`/api/receivables/${account.id}/close`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ kind: closeKind, amount: parsed, date }),
        });
      } else if (action === "delete") {
        await captainFetchJson(`/api/receivables/${account.id}`, {
          method: "DELETE",
        });
      } else if (action === "reopen") {
        await captainFetchJson(`/api/receivables/${account.id}/reopen`, {
          method: "POST",
        });
      }
      onSaved();
      onOpenChange(false);
    } catch (error) {
      if (
        error instanceof CaptainFetchError &&
        error.code === "QUOTA_EXCEEDED"
      ) {
        captainToast.error(copy.cap);
      } else {
        toastCaptainError(copy.couldNotSave, error);
      }
    } finally {
      setSaving(false);
    }
  }

  const title =
    mode === "pay"
      ? copy.payment
      : mode === "close"
        ? closeKind === "forgiven"
          ? copy.forgive
          : copy.writeOff
        : mode === "reopen"
          ? view.lifecycle === "forgiven"
            ? copy.reopenForgiven
            : copy.reopenWriteOff
          : row.name;
  const marked =
    view.lifecycle === "forgiven" || view.lifecycle === "written_off";
  const closed =
    view.lifecycle === "repaid" ||
    view.lifecycle === "forgiven" ||
    view.lifecycle === "written_off";

  return (
    <>
      <Sheet open={open && mode !== "delete"} onOpenChange={onOpenChange}>
        <SheetContent
          side={isMobile ? "bottom" : "right"}
          className={cn(
            "captain-sheet flex w-full flex-col overflow-hidden p-0 sm:max-w-[26.25rem]",
            isMobile && "max-h-[95dvh] pb-[env(safe-area-inset-bottom)]",
          )}
        >
          <SheetHeader className="shrink-0 space-y-1 border-b border-border/30 px-6 py-5 pr-14 text-left">
            {mode === "detail" ? (
              <p className="captain-type-label text-muted-foreground">
                {accountsCopy.detail.eyebrow}
              </p>
            ) : null}
            <SheetTitle>{title}</SheetTitle>
            <SheetDescription
              className={
                mode === "detail"
                  ? "text-[0.9375rem] leading-snug sm:text-sm"
                  : "sr-only"
              }
            >
              {mode === "detail"
                ? [
                    accountsCopy.accountTypeListLabel("receivable"),
                    account.ownerLabel?.trim() || null,
                  ]
                    .filter((part) => part)
                    .join(" · ")
                : copy.timeline}
            </SheetDescription>
          </SheetHeader>
          {mode === "detail" ? (
            <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-6 py-5">
              <div className="flex items-center gap-4">
                <ReceivablePaidMark
                  share={view.paidShare}
                  size={layout === "rows" ? "bar" : 96}
                />
                <div>
                  <p className="font-mono text-base tabular-nums">
                    <FormattedAmount text={money(view.openBalance)} />{" "}
                    <span className="captain-type-meta text-muted-foreground">
                      {copy.openWord}
                    </span>
                  </p>
                  {view.fxMissing && view.openBalance > 0 ? (
                    <p className="captain-type-meta text-muted-foreground">
                      {copy.fxMissing}
                    </p>
                  ) : null}
                </div>
              </div>
              <div className="grid grid-cols-3 gap-2">
                <Fact label={copy.lent} text={money(view.paidOut)} />
                <Fact
                  label={copy.received}
                  text={money(view.principalReceived)}
                />
                <Fact label={copy.stillOpen} text={money(view.openBalance)} />
              </div>
              <div>
                <h3 className="mb-2 text-sm font-medium">{copy.timeline}</h3>
                <ol className="flex flex-col gap-2 border-l border-border/70 pl-3">
                  {view.events.map((event) => (
                    <li key={event.id} className="text-sm">
                      <span className="captain-type-meta text-muted-foreground">
                        {formatDate(event.date, formatLocale)}
                        {" · "}
                        {copy[receivableEventLabelKey(event.kind)]}
                      </span>
                      <span
                        className={cn(
                          "ml-2 font-mono tabular-nums",
                          event.kind === "repayment" ||
                            event.kind === "interest"
                            ? "captain-status-positive-text"
                            : "",
                        )}
                      >
                        {event.kind === "repayment" || event.kind === "interest"
                          ? "+"
                          : ""}
                        {formatMoney(
                          event.amount,
                          event.currency,
                          true,
                          formatLocale,
                        )}
                      </span>
                    </li>
                  ))}
                  {facts?.dueDate && facts.daysLate === 0 ? (
                    <li className="text-sm text-muted-foreground">
                      <span className="mr-2 inline-block size-2 rounded-full border border-muted-foreground" />
                      {formatDate(facts.dueDate, formatLocale)} · {copy.planned}
                    </li>
                  ) : null}
                </ol>
              </div>
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                <dt className="text-muted-foreground">{copy.plan}</dt>
                <dd>
                  {view.planKind === "monthly"
                    ? copy.planMonthly
                    : view.planKind === "one_off"
                      ? copy.planOneOff
                      : copy.planOpen}
                </dd>
                {view.interestRatePa != null ? (
                  <>
                    <dt className="text-muted-foreground">{copy.interest}</dt>
                    <dd className="font-mono tabular-nums">
                      {view.interestRatePa} %
                    </dd>
                  </>
                ) : null}
                {row.notes ? (
                  <>
                    <dt className="text-muted-foreground">{copy.note}</dt>
                    <dd>{row.notes}</dd>
                  </>
                ) : null}
              </dl>
              <section className="space-y-2.5">
                <p className="bridge-section-label">
                  {accountsCopy.detail.quickActions}
                </p>
                <div className="grid gap-2">
                  {closed || !onPay ? null : (
                    <AccountsHubActionButton
                      type="button"
                      actionVariant="secondary"
                      leading={<Banknote className="size-4" />}
                      onClick={onPay}
                    >
                      {copy.payment}
                    </AccountsHubActionButton>
                  )}
                  {closed || !onForgive ? null : (
                    <AccountsHubActionButton
                      type="button"
                      actionVariant="secondary"
                      leading={<Undo2 className="size-4" />}
                      onClick={onForgive}
                    >
                      {copy.forgive}
                    </AccountsHubActionButton>
                  )}
                  {closed || !onWriteOff ? null : (
                    <AccountsHubActionButton
                      type="button"
                      actionVariant="secondary"
                      leading={<MinusCircle className="size-4" />}
                      onClick={onWriteOff}
                    >
                      {copy.writeOff}
                    </AccountsHubActionButton>
                  )}
                  {marked && onReopen ? (
                    <AccountsHubActionButton
                      type="button"
                      actionVariant="secondary"
                      leading={<RotateCcw className="size-4" />}
                      onClick={onReopen}
                    >
                      {view.lifecycle === "forgiven"
                        ? copy.reopenForgiven
                        : copy.reopenWriteOff}
                    </AccountsHubActionButton>
                  ) : null}
                  <AccountsHubActionButton
                    type="button"
                    actionVariant="destructive"
                    leading={<Trash2 className="size-4" />}
                    onClick={() => setConfirmDelete(true)}
                  >
                    {copy.remove}
                  </AccountsHubActionButton>
                </div>
              </section>
            </div>
          ) : (
            <div className="flex flex-col gap-4 overflow-y-auto px-6 py-5">
              {mode === "close" ? (
                <p className="text-pretty text-sm">
                  {copy.confirmEffect(received)}
                </p>
              ) : null}
              {mode === "reopen" ? (
                <p className="text-pretty text-sm">
                  {view.lifecycle === "forgiven"
                    ? copy.reopenForgivenConfirm
                    : copy.reopenWriteOffConfirm}
                </p>
              ) : null}
              {mode === "pay" || mode === "close" ? (
                <>
                  <div className="flex flex-col items-center gap-2 pt-1 pb-2">
                    <label
                      htmlFor="receivable-action-amount"
                      className="inline-flex cursor-text items-baseline justify-center gap-1.5 border-b border-transparent pb-0.5 transition-colors focus-within:border-[var(--captain-gold)]/55"
                    >
                      <input
                        id="receivable-action-amount"
                        type="text"
                        inputMode="decimal"
                        autoComplete="off"
                        aria-label={`${mode === "close" ? copy.closeAmount : copy.amount} · ${currencyCode}`}
                        value={amount}
                        placeholder="0,00"
                        onChange={(event) => setAmount(event.target.value)}
                        className="w-48 bg-transparent text-center font-mono text-3xl font-semibold tracking-tight text-foreground placeholder:text-placeholder outline-none sm:text-4xl"
                      />
                      <span
                        aria-hidden
                        className="font-mono text-xl font-medium text-muted-foreground/70 sm:text-2xl"
                      >
                        {moneyCurrencySymbol(currencyCode)}
                      </span>
                    </label>
                    <span className="rounded-full bg-muted/45 px-3 py-1 text-xs font-medium text-muted-foreground">
                      {mode === "close" ? copy.closeAmount : copy.amount} ·{" "}
                      {currencyCode}
                    </span>
                  </div>

                  <div className="divide-y divide-border/50 overflow-hidden rounded-2xl border border-border/70 bg-card/70 md:rounded-none md:border-x-0 md:border-t md:border-b-0 md:bg-transparent">
                    <div className="flex min-h-12 items-center justify-between gap-3 px-4 py-2 md:px-0">
                      <Label
                        htmlFor="receivable-action-date"
                        className="shrink-0 text-xs font-medium text-muted-foreground"
                      >
                        {copy.date}
                      </Label>
                      <LocaleDateInput
                        id="receivable-action-date"
                        wrapperClassName="w-[10.5rem] shrink-0"
                        className="budget-form-input budget-form-date h-9 w-full py-0 font-mono text-sm"
                        value={date}
                        onChange={setDate}
                      />
                    </div>
                    {mode === "pay" &&
                    parseReceivableAmount(amount) != null &&
                    (parseReceivableAmount(amount) ?? 0) > view.openBalance ? (
                      <label className="captain-touch flex min-h-12 cursor-pointer items-center justify-between gap-3 px-4 py-2.5 md:px-0">
                        <span className="text-sm font-medium leading-snug text-foreground">
                          {copy.surplus}
                        </span>
                        <span className="relative inline-flex shrink-0 items-center">
                          <input
                            type="checkbox"
                            role="switch"
                            aria-checked={surplus}
                            className="peer sr-only"
                            checked={surplus}
                            onChange={(event) =>
                              setSurplus(event.target.checked)
                            }
                          />
                          <span
                            aria-hidden
                            className={cn(
                              "h-6 w-10 rounded-full p-0.5 transition-colors peer-focus-visible:ring-2 peer-focus-visible:ring-[var(--captain-gold)]/50",
                              surplus
                                ? "bg-[var(--captain-gold)]"
                                : "bg-muted-foreground/25",
                            )}
                          >
                            <span
                              className={cn(
                                "block size-5 rounded-full bg-white shadow-xs transition-transform",
                                surplus ? "translate-x-4" : "translate-x-0",
                              )}
                            />
                          </span>
                        </span>
                      </label>
                    ) : null}
                  </div>
                </>
              ) : null}
              <CaptainDecisionRow>
                <button
                  type="button"
                  className="captain-button captain-button-outline h-11 px-4"
                  onClick={() => (onReturn ? onReturn() : onOpenChange(false))}
                >
                  {onReturn ? copy.back : copy.cancel}
                </button>
                <button
                  type="button"
                  className="captain-button captain-button-gold h-11 px-4"
                  disabled={saving}
                  onClick={() => void submit()}
                >
                  {mode === "pay" ? copy.book : copy.confirm}
                </button>
              </CaptainDecisionRow>
            </div>
          )}
          {mode === "detail" && onEdit ? (
            <SheetFooter className="accounts-hub-footer shrink-0 gap-3 border-t border-border/30 px-6 py-4 sm:flex-col sm:items-stretch">
              <AccountsHubActionButton
                type="button"
                actionVariant="primary"
                leading={<Pencil className="size-4" />}
                onClick={onEdit}
              >
                {accountsCopy.detail.editAccount}
              </AccountsHubActionButton>
            </SheetFooter>
          ) : null}
        </SheetContent>
      </Sheet>
      <CaptainConfirmDialog
        open={open && (mode === "delete" || confirmDelete)}
        onOpenChange={(next) => {
          if (next) return;
          if (mode === "delete") onOpenChange(false);
          else setConfirmDelete(false);
        }}
        title={copy.deleteConfirm}
        description={row.name}
        confirmLabel={copy.remove}
        cancelLabel={copy.cancel}
        variant="destructive"
        loading={saving}
        onConfirm={() => submit("delete")}
      />
    </>
  );
}

function Fact({ label, text }: { label: string; text: string }) {
  return (
    <div className="rounded-md bg-muted/60 px-2 py-3">
      <p className="captain-type-meta text-muted-foreground">{label}</p>
      <p className="font-mono text-sm tabular-nums">
        <FormattedAmount text={text} />
      </p>
    </div>
  );
}
