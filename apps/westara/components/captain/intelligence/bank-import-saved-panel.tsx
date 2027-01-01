"use client";

/**
 * Last page of the import sheet: what was saved and what is on the account
 * now, or the question for it. It owns the sheet's heading and footer.
 */

import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { CashBalanceField } from "@/components/captain/accounts/cash-balance-field";
import { Button } from "@/components/ui/button";
import {
  FormattedAmount,
  FormattedNumericText,
} from "@/components/ui/formatted-amount";
import type { BankCsvImportView } from "@/hooks/use-bank-csv-import";
import { useCashBalanceEntry } from "@/hooks/use-cash-balance-entry";
import { readAccountSettingsRow } from "@/lib/captain/accounts/accounts-client-shared";
import { BRIDGE_HOUSEHOLD_DASHBOARD_PATH } from "@/lib/captain/bridge/bridge-home-shared";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import { undoBankImportAutoStichtag } from "@/lib/captain/budget/bank-import-auto-stichtag-client";
import { formatBankImportStatementAmount } from "@/lib/captain/budget/bank-import-auto-stichtag-shared";
import { applyBankImportFleetCashSnapshot } from "@/lib/captain/budget/bank-import-fleet-cash-shared";
import {
  type BankImportKeptReason,
  type BankImportSaved,
  type BankImportSavedBalance,
  bankImportSavedBalance,
} from "@/lib/captain/budget/bank-import-saved-shared";
import type { BankImportModalSaveChrome } from "@/lib/captain/budget/budget-bank-import-shared";
import { formatDateDayLongMonth } from "@/lib/captain/core/formatters";
import { formatNumberForGermanInput } from "@/lib/captain/core/number-input-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { CAPTAIN_TOAST_ID } from "@/lib/captain/toast/captain-toast-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { numberFormatLocale } from "@/lib/i18n/config";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const META = "text-[0.9375rem] text-pretty text-muted-foreground";
const LINK =
  "captain-focus-ring captain-touch inline-flex min-h-11 shrink-0 items-center rounded-sm text-[0.9375rem] font-semibold text-[var(--captain-gold-dim)] underline-offset-2 hover:underline";

type BankImportSavedPanelProps = {
  imp: BankCsvImportView;
  saved: BankImportSaved;
  onClose?: () => void;
  onChromeChange?: (chrome: BankImportModalSaveChrome | null) => void;
  /** The balance changed after the save: the page under the sheet reloads. */
  onBalanceSaved?: () => void;
};

export function BankImportSavedPanel({
  imp,
  saved,
  onClose,
  onChromeChange,
  onBalanceSaved,
}: BankImportSavedPanelProps) {
  const t = useTranslations("bankCsv.saved");
  const tBalance = useTranslations("accounts.balance");
  const router = useRouter();
  const { copy, formatLocale, setSavedImport } = imp;
  const { balance, accountId } = saved;
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const rootRef = useRef<HTMLElement>(null);
  const today = bridgeNetWorthTodayYmd();
  const day = (iso: string) => formatDateDayLongMonth(iso, formatLocale);
  const money = (value: number) =>
    formatBankImportStatementAmount(value, formatLocale);

  // „Noch nichts gespeichert“ can still be up when the save was quick.
  useEffect(() => {
    toast.dismiss(CAPTAIN_TOAST_ID.bankImportUnsaved);
  }, []);

  const setBalance = (next: BankImportSavedBalance) => {
    // The look for contracts may have added its line in the meantime.
    setSavedImport((current) => ({ ...(current ?? saved), balance: next }));
    setEditing(false);
    setProblem(null);
    onBalanceSaved?.();
  };
  const entry = useCashBalanceEntry((done) =>
    setBalance({
      kind: "entered",
      amount: done.amount,
      asOfDate: done.asOfDate,
    }),
  );
  const asks = accountId != null && (balance.kind === "missing" || editing);
  const entryDay = editing && "asOfDate" in balance ? balance.asOfDate : today;
  const submit = () => {
    if (accountId) void entry.submit({ accountId, asOfDate: entryDay });
  };

  const retry = () =>
    withBusy(setBusy, async () => {
      if (balance.kind !== "failed" || !accountId) return;
      const res = await applyBankImportFleetCashSnapshot({
        accountId,
        balanceEur: balance.amount,
        asOfDate: balance.asOfDate,
        statementIban: balance.statementIban,
        fallbackError: tBalance("saveFailed"),
      });
      if (!res.ok) {
        setProblem(res.error);
        return;
      }
      setBalance(
        bankImportSavedBalance({
          account: null,
          file: null,
          taken: {
            accountId,
            amount: res.balanceEur,
            asOfDate: res.asOfDate,
            previous: res.previous,
            undoToken: res.undoToken,
          },
        }),
      );
    });

  const undo = () =>
    withBusy(setBusy, async () => {
      if (balance.kind !== "from_file" || !balance.undo) return;
      const file = { amount: balance.amount, asOfDate: balance.asOfDate };
      const res = await undoBankImportAutoStichtag({
        ...balance.undo,
        expected: { balanceEur: file.amount, asOfDate: file.asOfDate },
      });
      if (!res.ok) {
        setProblem(
          res.reason === "changed"
            ? copy.toasts.autoStichtagUndoFailed
            : copy.toasts.fleetCashFailedOnly,
        );
        return;
      }
      setBalance(
        bankImportSavedBalance({
          account: await readAccountSettingsRow(balance.undo.accountId),
          file,
        }),
      );
    });

  const title = saved.cashOnly
    ? t("titleBalance")
    : saved.created > 0
      ? t("title", { count: saved.created })
      : saved.failed > 0
        ? t("titleFailed")
        : t("titleNone");
  const sub =
    saved.accountName && saved.period
      ? t("range", {
          account: saved.accountName,
          from: day(saved.period.from),
          to: day(saved.period.to),
        })
      : saved.accountName;

  // The footer lives in the sheet. It calls whatever is current.
  const leave = (href: string) => {
    onClose?.();
    router.push(href);
  };
  // Bookings show up on Haushalt; a balance alone is wealth.
  const toOverview = () =>
    leave(
      saved.cashOnly
        ? "/bridge"
        : withHouseholdPersonQuery(BRIDGE_HOUSEHOLD_DASHBOARD_PATH),
    );
  const primary = asks ? submit : toOverview;
  const secondary = !asks
    ? saved.bookingsHref
      ? {
          label: t("viewBookings"),
          run: () => leave(saved.bookingsHref ?? "/budget/spend"),
        }
      : null
    : editing
      ? { label: t("cancel"), run: () => setEditing(false) }
      : { label: tBalance("later"), run: toOverview };
  const actionsRef = useRef({ primary, secondary: secondary?.run });
  useEffect(() => {
    actionsRef.current = { primary, secondary: secondary?.run };
  });
  const primaryLabel = asks ? tBalance("save") : t("toOverview");
  const secondaryLabel = secondary?.label ?? null;
  const applying = busy || entry.busy;
  useEffect(() => {
    onChromeChange?.({
      ready: true,
      kind: "saved",
      heading: { title, sub: sub ?? null },
      saveDisabled: applying,
      applying,
      saveLabel: primaryLabel,
      summary: "",
      onSave: () => actionsRef.current.primary(),
      secondary: secondaryLabel
        ? {
            label: secondaryLabel,
            onAction: () => actionsRef.current.secondary?.(),
          }
        : undefined,
    });
  }, [onChromeChange, title, sub, applying, primaryLabel, secondaryLabel]);

  // The save button just turned into "to the overview": a second Enter must
  // not leave the page unread, and screen readers should hear the result.
  useEffect(() => {
    rootRef.current?.focus();
  }, []);

  return (
    <section
      ref={rootRef}
      tabIndex={-1}
      aria-label={sub ? `${title}. ${sub}` : title}
      className="captain-whisper-enter space-y-6 outline-none"
      data-testid="bank-import-saved"
      data-balance={balance.kind}
    >
      {asks ? (
        <div className="space-y-4">
          {balance.kind === "missing" ? (
            <div className="space-y-1.5">
              <p className="font-[family-name:var(--font-captain-display)] text-xl font-semibold tracking-tight text-pretty text-foreground">
                {tBalance("sheetTitle")}
              </p>
              <p className={META}>
                {balance.fileHadBalance ? tBalance("sheetHint") : t("askBody")}
              </p>
            </div>
          ) : null}
          <CashBalanceField
            key={entryDay}
            entry={entry}
            label={tBalance(entryDay === today ? "fieldToday" : "fieldOn", {
              date: day(entryDay),
            })}
            autoFocus={editing}
            onSubmit={submit}
          />
          {editing && balance.kind === "from_file" && balance.undo?.previous ? (
            <button
              type="button"
              className={cn(LINK, "text-left")}
              disabled={busy}
              onClick={() => void undo()}
            >
              <FormattedNumericText
                text={t("restore", {
                  amount: money(balance.undo.previous.balanceEur),
                  date: day(balance.undo.previous.asOfDate),
                })}
              />
            </button>
          ) : null}
        </div>
      ) : balance.kind === "failed" ? (
        <div>
          <p className={META}>{t("failedLabel")}</p>
          <p className="mt-0.5 font-[family-name:var(--font-captain-display)] text-2xl font-semibold tracking-tight text-foreground">
            {t("failedTitle")}
          </p>
          <p className={cn(META, "mt-1")}>
            {t("failedBody", { count: saved.created })}
          </p>
          <p className="mt-1 captain-type-meta text-pretty text-muted-foreground">
            {problem ?? balance.error}
          </p>
          <Button
            type="button"
            variant="outline"
            className="captain-touch mt-4 h-11"
            disabled={busy}
            aria-busy={busy}
            onClick={() => void retry()}
          >
            {t("retry")}
          </Button>
        </div>
      ) : balance.kind === "missing" || balance.kind === "none" ? null : (
        <div>
          <p className={META}>
            {t("balanceOn", { date: day(balance.asOfDate) })}
          </p>
          <p
            className={cn(
              "mt-1 font-mono text-[2.5rem] leading-[1.05] font-semibold tracking-tight tabular-nums",
              balance.amount < 0
                ? "text-[var(--captain-crimson)]"
                : "text-foreground",
            )}
            translate="no"
            data-testid="bank-import-saved-balance"
          >
            <FormattedAmount
              text={money(balance.amount)}
              surface="hero"
              zero="figure"
            />
          </p>
          <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 sm:justify-start sm:gap-x-5">
            <p className={META}>
              <FormattedNumericText text={balanceSource()} />
            </p>
            {accountId && balance.kind !== "kept" ? (
              <button
                type="button"
                className={LINK}
                onClick={() => {
                  entry.reset(
                    formatNumberForGermanInput(balance.amount, {
                      minFractionDigits: 2,
                      maxFractionDigits: 2,
                      grouping: false,
                      formatLocale,
                    }),
                  );
                  setEditing(true);
                }}
              >
                {t("change")}
              </button>
            ) : null}
          </div>
          {balance.amount < 0 ? <p className={META}>{t("negative")}</p> : null}
        </div>
      )}
      {problem && balance.kind !== "failed" ? (
        <p
          role="alert"
          className="captain-type-meta text-pretty text-destructive"
        >
          {problem}
        </p>
      ) : null}

      {saved.cashOnly ? null : (
        <SavedFacts
          imp={imp}
          saved={saved}
          heading={asks ? t("savedHeading") : null}
        />
      )}
    </section>
  );

  function balanceSource(): string {
    if (balance.kind === "from_file") {
      return saved.bankLabel
        ? t("fromBankFile", { bank: saved.bankLabel })
        : t("fromFile");
    }
    if (balance.kind === "kept") return keptText(balance.reason);
    return t("entered");
  }

  function keptText(reason: BankImportKeptReason | null): string {
    switch (reason?.kind) {
      case "file_older":
        return t("keptOlder", { days: reason.days });
      case "same":
        return t("keptSame");
      case "file_differs":
        return t("keptOther", { amount: money(reason.amount) });
      case "computed":
        return t("keptComputed", { date: day(reason.openingAsOf) });
      default:
        return t("kept");
    }
  }
}

function FactRow({
  label,
  detail,
  children,
}: {
  label: string;
  detail?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-center justify-between gap-4 px-4 py-3">
      <dt className="min-w-0 text-[0.9375rem] text-muted-foreground">
        {label}
        {detail ? (
          <span className="block captain-type-meta">{detail}</span>
        ) : null}
      </dt>
      <dd className="shrink-0 text-right text-base font-medium text-foreground tabular-nums">
        {children}
      </dd>
    </div>
  );
}

/** Sums of what was really saved, then everything that was not. */
function SavedFacts({
  imp,
  saved,
  heading,
}: {
  imp: BankCsvImportView;
  saved: BankImportSaved;
  heading: string | null;
}) {
  const t = useTranslations("bankCsv.saved");
  const { copy, formatLocale, autopilotCopy } = imp;
  const labels = copy.importResult;
  const money = (value: number) =>
    formatBankImportStatementAmount(value, formatLocale);
  const counted = (count: number, label: string) =>
    count > 0
      ? [`${count.toLocaleString(numberFormatLocale(formatLocale))} ${label}`]
      : [];
  const { created, totals, integrity, contracts } = saved;

  const problems = [
    ...counted(saved.failed, labels.failedLabel(saved.failed)),
    ...counted(saved.unreadable, labels.unreadableLabel(saved.unreadable)),
    ...(saved.balanceBlocked ? [copy.toasts.fleetCashSkippedFailedRows] : []),
    ...(integrity?.status === "gap"
      ? [labels.gapNote(money(Math.abs(integrity.delta)))]
      : []),
  ];
  const notes = [
    ...counted(saved.skipped, labels.skippedLabel(saved.skipped)),
    ...counted(saved.updated, labels.refreshedLabel(saved.updated)),
    ...(saved.replaced > 0 ? [t("replaced", { count: saved.replaced })] : []),
    ...(saved.linked > 0 ? [t("linked", { count: saved.linked })] : []),
    ...(saved.starterRules > 0
      ? [
          saved.starterRules === 1
            ? autopilotCopy.toast.starterAddedOne
            : autopilotCopy.toast.starterAddedMany.replace(
                "{count}",
                String(saved.starterRules),
              ),
        ]
      : []),
  ];

  return (
    <div className="space-y-3">
      {heading ? (
        <h3 className="text-[0.9375rem] font-semibold text-foreground">
          {heading}
        </h3>
      ) : null}
      {created > 0 ? (
        <dl className="divide-y divide-border/40 rounded-xl border border-border/60">
          {saved.expenseCount > 0 ? (
            <FactRow
              label={labels.expense}
              detail={t("bookings", { count: saved.expenseCount })}
            >
              <span className="font-mono">
                <FormattedAmount text={money(totals.expenseTotal)} />
              </span>
            </FactRow>
          ) : null}
          {saved.incomeCount > 0 ? (
            <FactRow
              label={labels.income}
              detail={t("bookings", { count: saved.incomeCount })}
            >
              <span className="font-mono">
                <FormattedAmount text={money(totals.incomeTotal)} />
              </span>
            </FactRow>
          ) : null}
          <FactRow label={t("categorized")}>
            {t("categorizedOf", {
              done: totals.categorizedCount,
              total: created,
            })}
          </FactRow>
          {integrity?.status === "balanced" ? (
            <FactRow label={labels.check}>{labels.checkOk}</FactRow>
          ) : null}
          {contracts && contracts.waiting > 0 ? (
            <FactRow label={t("recurring")} detail={t("recurringConfirm")}>
              {t("recurringFound", { count: contracts.waiting })}
            </FactRow>
          ) : contracts?.tooShort ? (
            <FactRow label={t("recurring")} detail={t("recurringNeeds")}>
              {t("recurringNone")}
            </FactRow>
          ) : null}
        </dl>
      ) : null}
      {problems.length > 0 ? (
        <ul className="list-none space-y-1 text-sm text-pretty text-amber-800 dark:text-amber-300">
          {problems.map((line) => (
            <li key={line}>
              <FormattedNumericText text={line} />
            </li>
          ))}
        </ul>
      ) : null}
      {notes.length > 0 ? (
        <ul className="list-none space-y-1 captain-type-meta text-pretty text-muted-foreground">
          {notes.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
