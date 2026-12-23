"use client";

import { CalendarClock } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";

import { BridgeContractNextName } from "@/components/captain/bridge/bridge-contract-next-name";
import { BridgeFoundContractSheet } from "@/components/captain/bridge/bridge-found-contract-sheet";
import { BridgePrivacyDots } from "@/components/captain/bridge/bridge-privacy-figure";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { Button } from "@/components/ui/button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { useBridgeCopy } from "@/hooks/use-bridge-copy";
import { useBridgeWealthAmountsHidden } from "@/hooks/use-bridge-wealth-privacy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import {
  type BridgeContractsFound,
  type BridgeFoundContract,
  CONTRACTS_LATER_COOKIE,
  contractsLaterValue,
  contractsPutOff,
  foundContractsMonthly,
} from "@/lib/captain/bridge/bridge-contracts-found-shared";
import { writeBridgeHomeCookie } from "@/lib/captain/bridge/bridge-home-client";
import { budgetSpendImportHref } from "@/lib/captain/budget/budget-bank-import-shared";
import {
  confirmHouseholdContractsClient,
  deleteHouseholdContractClient,
  patchHouseholdContractClient,
} from "@/lib/captain/contracts/contracts-api-client";
import {
  CONTRACT_NAV_HREF,
  type HouseholdContractRow,
  visibleContractName,
} from "@/lib/captain/contracts/contracts-shared";
import {
  formatDateDayLongMonth,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

/** Loaded with the first „Name oder Betrag ändern“, not with the overview. */
const BudgetContractsFormSheet = dynamic(
  () =>
    import("@/components/captain/contracts/budget-contracts-form-sheet").then(
      (m) => m.BudgetContractsFormSheet,
    ),
  { ssr: false },
);

const META = "text-[0.875rem] text-pretty text-muted-foreground";
const ACTION = "captain-touch h-11 max-sm:w-full";

type BridgeContractsFoundCardProps = {
  found: BridgeContractsFound;
  /** This device's "later" cookie as the server read it. */
  later: string | null;
  person: string | null;
  /** Another card on the page asks first. */
  quietCta?: boolean;
  /** „Fixkosten im Monat“ and the next debit, once contracts are active. */
  fixedMonthly: number | null;
  next: { amount: number | null; dueIso: string } | null;
  nextName: Promise<string | null> | null;
};

/**
 * Haushalt: the regular payments Westara found in the bookings. One button
 * confirms the ones on the card, and only those; a row opens to say no or to
 * correct it. It stays mounted while empty, so what was just confirmed is
 * still answered after the page refreshed.
 */
export function BridgeContractsFoundCard({
  found,
  later: laterCookie,
  person,
  quietCta = false,
  fixedMonthly,
  next,
  nextName,
}: BridgeContractsFoundCardProps) {
  const t = useTranslations("pages.budgetContracts");
  const charts = useBridgeCopy().charts;
  const router = useRouter();
  const { money, formatLocale } = useFormatBaseMoney();
  const { toastCaptainError } = useCaptainErrorToast();
  const [hidden] = useBridgeWealthAmountsHidden();
  const headingId = useId();
  const cardRef = useRef<HTMLElement>(null);
  const [later, setLater] = useState(laterCookie);
  const [busy, setBusy] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [problem, setProblem] = useState<"failed" | "changed" | null>(null);
  const [confirmed, setConfirmed] = useState(0);
  const [rejected, setRejected] = useState<readonly string[]>([]);
  /** The last one said no to, for „Rückgängig“. */
  const [undoRow, setUndoRow] = useState<HouseholdContractRow | null>(null);
  /** The last one put back with it. */
  const [putBack, setPutBack] = useState<string | null>(null);
  const [current, setCurrent] = useState<BridgeFoundContract | null>(null);
  const [sheet, setSheet] = useState<"details" | "edit" | null>(null);

  const rows = found.rows.filter(({ row }) => !rejected.includes(row.id));
  const working = busy || refreshing;
  const putOff = contractsPutOff(found, later);
  const view =
    confirmed > 0 && rows.length === 0 && !undoRow
      ? "done"
      : putOff
        ? null
        : rows.length > 0 || undoRow
          ? "list"
          : found.tooShort
            ? "short"
            : null;

  // The pressed button is gone: go on from what replaced it.
  const moved = view === "done" ? "done" : (undoRow?.id ?? putBack);
  useEffect(() => {
    if (!moved) return;
    cardRef.current?.focus({ preventScroll: true });
    // The button was at the end of a long list. Without the list the card
    // is above the phone's screen, and its answer with it.
    if (moved === "done") {
      cardRef.current?.scrollIntoView({ block: "nearest" });
    }
  }, [moved]);

  const nameOf = (row: HouseholdContractRow) =>
    visibleContractName(row.displayName, t("untitled"));
  const amount = (text: string) =>
    hidden ? (
      <BridgePrivacyDots text={text} />
    ) : (
      <FormattedAmount text={text} zero="figure" />
    );
  const refresh = () => startRefresh(() => router.refresh());

  const confirm = () =>
    withBusy(setBusy, async () => {
      try {
        const count = await confirmHouseholdContractsClient(
          rows.map(({ row }) => row.id),
          person,
        );
        setConfirmed(count);
        setProblem(null);
        setUndoRow(null);
      } catch (error) {
        // Answered elsewhere in the meantime: nothing was confirmed here.
        const changed =
          error instanceof CaptainFetchError &&
          (error.status === 404 || error.status === 409);
        setProblem(changed ? "changed" : "failed");
        if (!changed) return;
      }
      refresh();
    });

  const setStatus = (
    row: HouseholdContractRow,
    status: "rejected" | "suggested",
  ) =>
    withBusy(setBusy, async () => {
      try {
        await patchHouseholdContractClient(row.id, { status }, person);
      } catch (error) {
        toastCaptainError(t("saveError"), error);
        return;
      }
      setProblem(null);
      setSheet(null);
      if (status === "rejected") {
        setRejected((ids) => [...ids, row.id]);
        setUndoRow(row);
        return;
      }
      setPutBack(`back:${row.id}`);
      setRejected((ids) => ids.filter((id) => id !== row.id));
      setUndoRow(null);
      refresh();
    });

  const putOffNow = () => {
    const value = contractsLaterValue(found);
    writeBridgeHomeCookie(CONTRACTS_LATER_COOKIE, value);
    setLater(value);
    document.getElementById("main-content")?.focus({ preventScroll: true });
  };
  const laterButton = (
    <Button
      type="button"
      variant="ghost"
      className={cn(ACTION, "text-muted-foreground sm:px-4")}
      disabled={working}
      onClick={putOffNow}
    >
      {t("found.later")}
    </Button>
  );

  const head = (input: {
    label: string;
    figure?: ReactNode;
    unit?: string;
    title?: string;
    children?: ReactNode;
  }) => (
    <div className="px-4 pt-4 pb-3 sm:px-5">
      <h3 id={headingId} className={META}>
        {input.label}
      </h3>
      {input.title ? (
        <p className="mt-0.5 font-[family-name:var(--font-captain-display)] text-2xl font-semibold tracking-tight text-foreground">
          {input.title}
        </p>
      ) : null}
      {input.figure ? (
        <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
          <span className="font-mono text-[1.75rem] leading-tight font-semibold tracking-tight text-foreground tabular-nums">
            {input.figure}
          </span>
          {input.unit ? <span className={META}>{input.unit}</span> : null}
        </p>
      ) : null}
      {input.children}
    </div>
  );

  function list() {
    const monthly = foundContractsMonthly(rows);
    const count = rows.length;
    const failed = problem != null && count > 0;
    return (
      <>
        {head({
          label: failed
            ? t("title")
            : count > 0
              ? t("found.title", { count })
              : t("found.label"),
          title: failed ? t("found.failedTitle") : undefined,
          figure:
            !failed && monthly != null ? amount(money(monthly)) : undefined,
          unit: t("found.perMonth"),
          children: failed ? (
            <p role="alert" className={cn(META, "mt-1")}>
              {problem === "changed"
                ? t("found.changedBody")
                : t("found.failedBody", { count })}
            </p>
          ) : undoRow ? (
            <p className={cn(META, "mt-1")}>
              {t("found.rejected", { name: nameOf(undoRow) })}{" "}
              <button
                type="button"
                className="captain-focus-ring captain-touch inline-flex min-h-11 items-center rounded-sm font-semibold text-[var(--captain-gold-dim)] underline-offset-2 hover:underline sm:min-h-0"
                disabled={working}
                onClick={() => void setStatus(undoRow, "suggested")}
              >
                {t("found.undo")}
              </button>
            </p>
          ) : (
            <p className={cn(META, "mt-0.5")}>{t("found.hint")}</p>
          ),
        })}
        {count > 0 ? (
          <>
            <ul className="list-none divide-y divide-border/40 border-y border-border/40">
              {rows.map((entry) => (
                <li key={entry.row.id}>
                  <button
                    type="button"
                    className="captain-focus-ring flex min-h-14 w-full items-center gap-3 px-4 py-2.5 text-left hover:bg-muted/40 sm:px-5"
                    disabled={working}
                    aria-haspopup="dialog"
                    onClick={() => {
                      setCurrent(entry);
                      setSheet("details");
                    }}
                  >
                    <BudgetCategoryTile
                      category={entry.row.category ?? ""}
                      plate="card"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-base font-medium text-foreground">
                        {nameOf(entry.row)}
                      </span>
                      <span className="block captain-type-meta text-muted-foreground">
                        {t(`cadences.${entry.row.cadence}`)}
                      </span>
                    </span>
                    {rowFigures(entry)}
                  </button>
                </li>
              ))}
            </ul>
            <div className="flex flex-col gap-1 p-4 sm:flex-row sm:flex-wrap sm:gap-2 sm:px-5">
              <Button
                type="button"
                variant={quietCta || failed ? "outline" : "gold"}
                className={cn(ACTION, "sm:px-5")}
                disabled={working}
                aria-busy={working}
                data-testid="contracts-confirm-all"
                onClick={() => void confirm()}
              >
                {problem === "failed"
                  ? t("found.retry")
                  : t("found.confirm", { count })}
              </Button>
              {laterButton}
            </div>
          </>
        ) : null}
      </>
    );
  }

  function rowFigures({ row, monthly }: BridgeFoundContract) {
    if (row.lastAmount == null) return null;
    return (
      <span className="shrink-0 text-right">
        <span className="block font-mono text-base font-medium text-foreground tabular-nums">
          {amount(
            formatMoney(row.lastAmount, row.currency, true, formatLocale),
          )}
        </span>
        {row.cadence !== "monthly" && monthly != null && !hidden ? (
          <span className="block captain-type-meta text-muted-foreground tabular-nums">
            {t("found.rowPerMonth", { amount: money(monthly) })}
          </span>
        ) : null}
      </span>
    );
  }

  function done() {
    const due = next ? formatDateDayLongMonth(next.dueIso, formatLocale) : null;
    return (
      <>
        {head({
          label: fixedMonthly != null ? t("fixedCostsLabel") : t("found.label"),
          figure: fixedMonthly != null ? amount(money(fixedMonthly)) : null,
          children: (
            <p className={cn(META, "mt-0.5")}>
              {t("found.done", { count: confirmed })}
            </p>
          ),
        })}
        {due ? (
          <div className="flex min-h-14 items-center gap-3 border-t border-border/40 px-4 py-2.5 sm:px-5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted/50 text-foreground">
              <CalendarClock
                className="size-4"
                strokeWidth={1.75}
                aria-hidden
              />
            </span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-medium text-foreground">
                {charts.monthGlanceNextDebit}
              </span>
              <span className="block captain-type-meta text-muted-foreground">
                {nextName ? (
                  <BridgeContractNextName name={nextName} due={due} />
                ) : (
                  due
                )}
              </span>
            </span>
            {next?.amount != null ? (
              <span className="shrink-0 font-mono text-base font-medium text-foreground tabular-nums">
                {amount(money(next.amount))}
              </span>
            ) : null}
          </div>
        ) : null}
        <div className="border-t border-border/40 p-4 sm:px-5">
          <Button
            variant="outline"
            className={cn(ACTION, "sm:px-5")}
            render={
              <Link
                href={withHouseholdPersonQuery(CONTRACT_NAV_HREF, person)}
              />
            }
          >
            {t("found.view")}
          </Button>
        </div>
      </>
    );
  }

  function short({ from, to }: { from: string; to: string }) {
    return (
      <>
        {head({
          label: t("found.label"),
          title: t("found.noneTitle"),
          children: (
            <p className={cn(META, "mt-1")}>
              {t("found.noneBody", {
                from: formatDateDayLongMonth(from, formatLocale),
                to: formatDateDayLongMonth(to, formatLocale),
              })}
            </p>
          ),
        })}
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
          {laterButton}
        </div>
      </>
    );
  }

  return (
    <>
      {view ? (
        <section
          ref={cardRef}
          tabIndex={-1}
          className="bridge-dashboard-card bridge-contracts-found p-0 outline-none"
          aria-labelledby={headingId}
          data-contracts-found={view}
        >
          {view === "list"
            ? list()
            : view === "done"
              ? done()
              : found.tooShort
                ? short(found.tooShort)
                : null}
        </section>
      ) : null}
      {current ? (
        <BridgeFoundContractSheet
          open={sheet === "details"}
          row={current.row}
          name={nameOf(current.row)}
          amountsHidden={hidden}
          busy={working}
          onOpenChange={(open) => setSheet(open ? "details" : null)}
          onReject={() => void setStatus(current.row, "rejected")}
          onEdit={() => setSheet("edit")}
        />
      ) : null}
      {current && sheet === "edit" ? (
        <BudgetContractsFormSheet
          open
          row={current.row}
          onOpenChange={(open) => setSheet(open ? "edit" : null)}
          onSaved={async (input) => {
            try {
              const saved = await patchHouseholdContractClient(
                current.row.id,
                input,
                person,
              );
              setSheet(null);
              toast.success(t("saved"));
              refresh();
              return saved;
            } catch (error) {
              toastCaptainError(t("saveError"), error);
              return undefined;
            }
          }}
          onDeleted={async () => {
            try {
              await deleteHouseholdContractClient(current.row.id, person);
              setSheet(null);
              refresh();
            } catch (error) {
              toastCaptainError(t("saveError"), error);
            }
          }}
        />
      ) : null}
    </>
  );
}
