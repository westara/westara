"use client";

import { useQueryClient } from "@tanstack/react-query";
import { Check, Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";

import { useFirstNetWorthCelebrating } from "@/components/captain/bridge/first-net-worth-moment";
import { MoneyAmountField } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { FormattedNumericText } from "@/components/ui/formatted-amount";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import {
  BALANCE_CHECK_UNKNOWN,
  balanceCheckMayAsk,
  readBalanceCheckLater,
  subscribeBalanceCheckLater,
  writeBalanceCheckLater,
} from "@/lib/captain/bridge/bridge-balance-check-client-shared";
import type { BridgeDueBalance } from "@/lib/captain/bridge/bridge-missing-balance-shared";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import type { FirstNetWorthFacts } from "@/lib/captain/bridge/first-net-worth-progress-shared";
import { applyBankImportFleetCashSnapshot } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import {
  formatDateDayLongMonth,
  formatMoney,
  formatSignedEur,
} from "@/lib/captain/core/formatters";
import {
  formatNumberForGermanInput,
  parseSignedGermanMoneyInput,
} from "@/lib/captain/core/number-input-shared";
import { CAPTAIN_QUIET_LINK } from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type Answer = { accountId: string; amount: number };
type Checked = { delta: number; since: string };

/** Saves each answer as today's balance. Stops at the first that fails. */
function useSaveAnswers() {
  const t = useTranslations("accounts.balance");
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);

  async function save(
    answers: readonly Answer[],
    onSaved?: (answer: Answer) => void,
  ): Promise<{ accountId: string; message: string } | null> {
    savingRef.current = true;
    setSaving(true);
    try {
      for (const answer of answers) {
        const res = await applyBankImportFleetCashSnapshot({
          accountId: answer.accountId,
          balanceEur: answer.amount,
          asOfDate: bridgeNetWorthTodayYmd(),
          notesKind: "snapshot",
          fallbackError: t("saveFailed"),
        });
        if (!res.ok) return { accountId: answer.accountId, message: res.error };
        onSaved?.(answer);
      }
      return null;
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return { saving, savingRef, save };
}

/**
 * Once a month, as the last line of the wealth card: is the balance still
 * right? One tap when it is.
 */
export function BridgeBalanceCheck({
  due,
  facts,
}: {
  due: readonly BridgeDueBalance[];
  facts: FirstNetWorthFacts;
}) {
  const t = useTranslations("accounts.balance");
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const [amountsHidden] = useBridgeWealthAmountsHidden();
  const later = useSyncExternalStore(
    subscribeBalanceCheckLater,
    readBalanceCheckLater,
    () => BALANCE_CHECK_UNKNOWN,
  );
  // The first total has this place to itself; the question can wait a visit.
  const celebrating = useFirstNetWorthCelebrating(facts);
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [checked, setChecked] = useState<Checked | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const { saving, savingRef, save } = useSaveAnswers();
  const resultRef = useRef<HTMLParagraphElement>(null);
  const titleId = useId();

  const answered = checked != null && !refreshing;
  // The button that was pressed is gone: keep the keyboard where it was.
  useEffect(() => {
    if (answered) resultRef.current?.focus();
  }, [answered]);

  if (answered) {
    const changed = Math.abs(checked.delta) >= 0.005;
    return (
      <div className="bridge-balance-checked">
        <p
          ref={resultRef}
          tabIndex={-1}
          role="status"
          className="bridge-first-total captain-whisper-enter outline-none"
          data-testid="bridge-balance-checked"
        >
          <Check className="size-3.5 shrink-0" strokeWidth={2.75} aria-hidden />
          <span>
            {changed && !amountsHidden ? (
              <FormattedNumericText
                text={t("checkDelta", {
                  delta: formatSignedEur(checked.delta, formatLocale),
                  date: formatDateDayLongMonth(checked.since, formatLocale),
                })}
              />
            ) : (
              t("checkSame")
            )}
          </span>
        </p>
      </div>
    );
  }

  const oldest = due[0];
  const today = bridgeNetWorthTodayYmd();
  if (
    !oldest ||
    !(checked || (!celebrating && balanceCheckMayAsk(later, today)))
  ) {
    return null;
  }

  const finish = (delta: number) => {
    setOpen(false);
    setChecked({ delta, since: oldest.asOfDate });
    // The live total keeps its own copy and would hold the old amount.
    invalidateCaptainBarStats(queryClient);
    startRefresh(() => router.refresh());
  };
  async function confirmSame(row: BridgeDueBalance) {
    if (savingRef.current || refreshing) return;
    setError(null);
    const failed = await save([
      { accountId: row.accountId, amount: row.balanceEur },
    ]);
    if (failed) setError(failed.message);
    else finish(0);
  }

  const busy = saving || refreshing;
  const date = formatDateDayLongMonth(oldest.asOfDate, formatLocale);
  // Nobody can confirm a figure that is not on screen.
  const seesAmount = due.length === 1 && !amountsHidden;

  return (
    <section
      className="bridge-balance-check"
      aria-labelledby={titleId}
      aria-busy={busy}
      data-testid="bridge-balance-check"
    >
      <div className="text-pretty">
        <h3 id={titleId} className="bridge-balance-check__title">
          {t("checkTitle", { count: due.length })}
        </h3>{" "}
        <FormattedNumericText
          text={
            due.length > 1
              ? t("checkMany", { count: due.length, date })
              : seesAmount
                ? t("checkOne", {
                    name: oldest.name,
                    amount: formatMoney(
                      oldest.balanceEur,
                      "EUR",
                      true,
                      formatLocale,
                    ),
                    date,
                  })
                : t("checkOneHidden", { name: oldest.name, date })
          }
        />
      </div>
      {error ? (
        <p
          role="alert"
          className="captain-type-meta text-pretty text-destructive"
        >
          {error}
        </p>
      ) : null}
      <div className="bridge-balance-check__actions">
        <button
          type="button"
          className={cn(CAPTAIN_QUIET_LINK, "bridge-balance-check__main")}
          disabled={busy}
          onClick={() =>
            seesAmount ? void confirmSame(oldest) : setOpen(true)
          }
          data-testid="bridge-balance-check-main"
        >
          {busy ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {seesAmount ? t("checkYes") : t("checkReview", { count: due.length })}
        </button>
        {seesAmount ? (
          <button
            type="button"
            className={CAPTAIN_QUIET_LINK}
            disabled={busy}
            onClick={() => setOpen(true)}
            data-testid="bridge-balance-check-change"
          >
            {t("checkChange")}
          </button>
        ) : null}
        <Tooltip>
          <TooltipTrigger
            type="button"
            className={CAPTAIN_QUIET_LINK}
            disabled={busy}
            onClick={() => writeBalanceCheckLater(today)}
            data-testid="bridge-balance-check-later"
          >
            {t("checkLater")}
            <span className="sr-only">. {t("checkLaterHint")}</span>
          </TooltipTrigger>
          <TooltipContent variant="label" side="top" sideOffset={6}>
            {t("checkLaterHint")}
          </TooltipContent>
        </Tooltip>
      </div>
      <BalanceCheckSheet
        due={due}
        open={open}
        onOpenChange={setOpen}
        onDone={finish}
      />
    </section>
  );
}

function BalanceCheckSheet({
  due,
  open,
  onOpenChange,
  onDone,
}: {
  due: readonly BridgeDueBalance[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onDone: (delta: number) => void;
}) {
  const isMobile = useIsMobile();
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss="drag"
        className={cn(
          "captain-sheet flex flex-col gap-0 overflow-hidden p-0",
          isMobile && "max-h-[95dvh] rounded-t-2xl",
        )}
      >
        {open ? <BalanceCheckForm due={due} onDone={onDone} /> : null}
      </SheetContent>
    </Sheet>
  );
}

/** "1250,001570" is a new amount typed behind the old one. */
function hasSplitCents(amount: number): boolean {
  return Math.abs(amount * 100 - Math.round(amount * 100)) > 1e-4;
}

function BalanceCheckForm({
  due,
  onDone,
}: {
  due: readonly BridgeDueBalance[];
  onDone: (delta: number) => void;
}) {
  const t = useTranslations("accounts.balance");
  const isMobile = useIsMobile();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const queryClient = useQueryClient();
  const formId = useId();
  const [values, setValues] = useState(
    () =>
      new Map(
        due.map((row) => [
          row.accountId,
          formatNumberForGermanInput(row.balanceEur, {
            minFractionDigits: 2,
            maxFractionDigits: 2,
            grouping: false,
            formatLocale,
          }),
        ]),
      ),
  );
  const [error, setError] = useState<{
    accountId: string;
    message: string;
  } | null>(null);
  const { saving, savingRef, save } = useSaveAnswers();
  const savedRef = useRef(new Map<string, number>());
  const doneRef = useRef(false);

  // Closed with only some accounts saved: the page should show those.
  useEffect(
    () => () => {
      if (savedRef.current.size === 0 || doneRef.current) return;
      invalidateCaptainBarStats(queryClient);
      router.refresh();
    },
    [queryClient, router],
  );

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (savingRef.current) return;
    const answers: Answer[] = [];
    for (const row of due) {
      const amount = parseSignedGermanMoneyInput(
        values.get(row.accountId) ?? "",
      );
      if (amount == null || hasSplitCents(amount)) {
        setError({ accountId: row.accountId, message: t("invalid") });
        return;
      }
      if (savedRef.current.get(row.accountId) !== amount) {
        answers.push({ accountId: row.accountId, amount });
      }
    }
    setError(null);
    const failed = await save(answers, (answer) =>
      savedRef.current.set(answer.accountId, answer.amount),
    );
    if (failed) {
      setError(failed);
      return;
    }
    doneRef.current = true;
    onDone(
      due.reduce(
        (sum, row) =>
          sum + (savedRef.current.get(row.accountId) ?? 0) - row.balanceEur,
        0,
      ),
    );
  }

  return (
    <form
      className="flex min-h-0 flex-1 flex-col"
      noValidate
      onSubmit={submit}
      onFocus={(event) => {
        // Typing replaces the old amount. The field reformats on focus first.
        const field = event.target;
        if (!(field instanceof HTMLInputElement)) return;
        setTimeout(() => {
          if (document.activeElement === field) field.select();
        });
      }}
      data-testid="bridge-balance-check-form"
    >
      <SheetHeader className="shrink-0 space-y-1 px-6 pt-6 pb-2 pr-12 md:px-7">
        <SheetTitle className="font-[family-name:var(--font-captain-display)] text-lg font-semibold tracking-tight text-pretty">
          {t("checkSheetTitle", { count: due.length })}
        </SheetTitle>
        <SheetDescription
          className={cn(
            "text-sm text-pretty text-muted-foreground",
            // One account: there is nothing to leave as it is.
            due.length === 1 && "sr-only",
          )}
        >
          {t("checkSheetHint")}
        </SheetDescription>
      </SheetHeader>
      <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-4 md:px-7">
        {due.map((row, index) => {
          const id = `${formId}-${row.accountId}`;
          const failed = error?.accountId === row.accountId ? error : null;
          return (
            <div key={row.accountId} className="space-y-1.5">
              <MoneyAmountField
                id={id}
                label={row.name}
                showCurrencyInLabel={false}
                allowNegative
                grouping
                value={values.get(row.accountId) ?? ""}
                onChange={(next) => {
                  setValues((current) =>
                    new Map(current).set(row.accountId, next),
                  );
                  if (failed) setError(null);
                }}
                disabled={saving}
                autoFocus={!isMobile && index === 0}
                aria-invalid={failed != null}
                aria-describedby={`${id}-note`}
                labelClassName="text-[0.9375rem] font-medium text-foreground"
                data-testid="bridge-balance-check-field"
              />
              <p
                id={`${id}-note`}
                role={failed ? "alert" : undefined}
                className={cn(
                  "captain-type-meta text-pretty",
                  failed ? "text-destructive" : "text-muted-foreground",
                )}
              >
                {failed?.message ??
                  t("checkRowAsOf", {
                    date: formatDateDayLongMonth(row.asOfDate, formatLocale),
                  })}
              </p>
            </div>
          );
        })}
      </div>
      <div className="shrink-0 border-t border-border/30 bg-card px-6 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] md:px-7">
        <Button
          type="submit"
          variant="gold"
          className="captain-touch h-11 w-full gap-2 font-medium"
          disabled={saving}
          aria-busy={saving}
          data-testid="bridge-balance-check-save"
        >
          {saving ? (
            <Loader2 className="size-4 animate-spin" aria-hidden />
          ) : null}
          {t("checkSave", { count: due.length })}
        </Button>
      </div>
    </form>
  );
}
