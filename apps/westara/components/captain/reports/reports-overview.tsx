"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useId, useState, useTransition } from "react";

import { ExportPdfButton } from "@/components/captain/reports/export-pdf-button";
import { ReportsPlanNote } from "@/components/captain/reports/reports-plan-note";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useCaptainLocale } from "@/hooks/use-captain-locale";
import { useFormatLocale } from "@/hooks/use-format-locale";
import {
  createAccountStatementPdf,
  isAccountStatementTooLong,
} from "@/lib/captain/accounts/account-statement-client";
import {
  ACCOUNT_STATEMENT_PRESETS,
  type AccountStatementPreset,
  accountStatementPresetRange,
} from "@/lib/captain/accounts/account-statement-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import { CAPTAIN_HEADER_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import { accountStatementPdfLabelsFromCopy } from "@/lib/captain/reports/pdf/report-pdf-labels-from-copy";
import { downloadReportPdfBlob } from "@/lib/captain/reports/pdf/report-pdf-shared";
import {
  type ReportCard,
  type ReportCardId,
  reportSectionsForFocus,
} from "@/lib/captain/reports/report-catalog-shared";
import {
  newReportRun,
  type ReportDownloadId,
  type ReportDownloadPayload,
  reportDownloadHref,
  reportsHrefWithoutDownload,
  reportYearOptions,
} from "@/lib/captain/reports/report-download-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";
import { useReportsAccess } from "@/providers/captain-reports-access";

const ReportDownloadRunner = dynamic(
  () =>
    import("@/components/captain/reports/report-download-runner").then(
      (m) => m.ReportDownloadRunner,
    ),
  { ssr: false },
);

export type ReportsOverviewAccount = { id: string; name: string };

type ReportsOverviewProps = {
  currentYear: number;
  /** Accounts with a statement. Empty without reports in the plan. */
  accounts: ReportsOverviewAccount[];
  /** Where an AI analysis starts, when none is saved yet. */
  analysisHref: string | null;
  /** The report the last click asked for. */
  payload: ReportDownloadPayload | null;
};

type Pending = { card: ReportCardId; run: string };

/** One quiet card per PDF. The page reads a report only after its click. */
export function ReportsOverview({
  currentYear,
  accounts,
  analysisHref,
  payload,
}: ReportsOverviewProps) {
  const t = useTranslations("reports.hub");
  const { focus } = useCaptainFocus();
  const allowed = useReportsAccess();
  const router = useRouter();
  const searchParams = useSearchParams();
  const [pending, setPending] = useState<Pending | null>(null);
  const [loading, startLoading] = useTransition();

  const download = (card: ReportCardId, id: ReportDownloadId, year: number) => {
    const run = newReportRun();
    setPending({ card, run });
    startLoading(() => {
      router.replace(
        reportDownloadHref({ id, year, run }, searchParams.toString()),
        { scroll: false },
      );
    });
  };

  // The address goes back to plain /reports without another page load.
  const finish = useCallback(() => {
    setPending(null);
    window.history.replaceState(
      null,
      "",
      reportsHrefWithoutDownload(window.location.search),
    );
  }, []);

  const arrived = pending != null && payload?.run === pending.run;
  // The page came back without the report (signed out, plan changed).
  if (pending && !loading && !arrived) setPending(null);

  return (
    <div className="space-y-8">
      {allowed ? null : (
        <div className="rounded-xl border border-border/60 bg-card/60 px-4 py-3.5 sm:px-5">
          <ReportsPlanNote layout="row" />
        </div>
      )}
      {reportSectionsForFocus(focus).map((section) => (
        <section
          key={section.id}
          className="space-y-3"
          aria-labelledby={`reports-section-${section.id}`}
          data-testid={`reports-section-${section.id}`}
        >
          <h2
            id={`reports-section-${section.id}`}
            className="captain-type-label text-muted-foreground"
          >
            {t(`sections.${section.id}`)}
          </h2>
          <ul className="divide-y divide-border/50 overflow-hidden rounded-[var(--captain-product-card-radius)] border border-[var(--captain-product-card-border)] bg-[var(--captain-product-card-bg)] shadow-[var(--captain-product-card-shadow)]">
            {section.cards.map((card) => (
              <ReportCardItem
                key={card.id}
                card={card}
                accounts={accounts}
                analysisHref={analysisHref}
                allowed={allowed}
                busy={pending?.card === card.id}
                blocked={pending != null}
                currentYear={currentYear}
                onDownload={(id, year) => download(card.id, id, year)}
              />
            ))}
          </ul>
        </section>
      ))}
      {arrived ? (
        <ReportDownloadRunner
          key={payload.run}
          payload={payload}
          onDone={finish}
        />
      ) : null}
    </div>
  );
}

type CardProps = {
  card: ReportCard;
  accounts: ReportsOverviewAccount[];
  analysisHref: string | null;
  allowed: boolean;
  busy: boolean;
  /** Another card is downloading. */
  blocked: boolean;
  currentYear: number;
  onDownload: (id: ReportDownloadId, year: number) => void;
};

type BudgetView = "budgetPlan" | "budgetActuals";

function ReportCardItem({
  card,
  accounts,
  analysisHref,
  allowed,
  busy,
  blocked,
  currentYear,
  onDownload,
}: CardProps) {
  const t = useTranslations("reports.hub");
  const Icon = card.icon;
  const [year, setYear] = useState(currentYear);
  const [budgetView, setBudgetView] = useState<BudgetView>("budgetPlan");
  const statement = useStatementDownload(accounts);
  const title = t(`cards.${card.id}.title`);
  const needsAnalysis = allowed && card.id === "ai" && analysisHref != null;

  const exportCard = () => {
    if (card.id === "statement") statement.download();
    else if (card.id === "budget") onDownload(budgetView, year);
    else onDownload(card.id, year);
  };

  return (
    <li
      className="flex min-w-0 flex-col gap-3 px-4 py-3.5 transition-colors hover:bg-muted/20 sm:flex-row sm:items-center sm:justify-between sm:gap-4 sm:px-5"
      data-testid={`report-card-${card.id}`}
    >
      <div className="flex min-w-0 flex-1 items-start gap-3">
        <Icon
          className="mt-0.5 size-4 shrink-0 text-muted-foreground"
          aria-hidden
        />
        <div className="min-w-0 space-y-0.5">
          <h3 className="text-sm font-semibold tracking-tight text-foreground">
            {title}
          </h3>
          <p className="captain-type-meta text-pretty text-muted-foreground">
            {t(`cards.${card.id}.description`)}
          </p>
        </div>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 sm:justify-end">
        {allowed && card.scope === "statement" ? (
          <StatementScope accounts={accounts} statement={statement} />
        ) : null}
        {allowed && card.scope === "budget" ? (
          <SegmentedControl<BudgetView>
            size="compact"
            aria-label={title}
            value={budgetView}
            onChange={setBudgetView}
            options={[
              { value: "budgetPlan", label: t("budgetPlan") },
              { value: "budgetActuals", label: t("budgetActuals") },
            ]}
          />
        ) : null}
        {allowed && (card.scope === "year" || card.scope === "budget") ? (
          <ScopeSelect
            label={t("year")}
            value={String(year)}
            onChange={(next) => setYear(Number(next))}
            options={reportYearOptions(currentYear).map((option) => ({
              value: String(option),
              label: String(option),
            }))}
            testId={`report-card-${card.id}-year`}
          />
        ) : null}
        {needsAnalysis ? (
          <Button
            variant="outline"
            size="sm"
            className={cn(CAPTAIN_HEADER_ACTION_CLASS, "px-3.5")}
            render={<Link href={analysisHref} />}
            data-testid="report-card-ai-start"
          >
            {t("startAnalysis")}
          </Button>
        ) : (
          <ExportPdfButton
            variant="card"
            label={t("pdf")}
            className="px-3.5"
            ariaLabel={`${title}: ${t("downloadPdf")}`}
            busy={busy || statement.busy}
            disabled={
              blocked || (card.id === "statement" && accounts.length === 0)
            }
            onExport={exportCard}
            testId={`report-card-${card.id}-download`}
          />
        )}
      </div>
    </li>
  );
}

function ScopeSelect({
  label,
  value,
  onChange,
  options,
  testId,
  className,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: { value: string; label: string }[];
  testId: string;
  className?: string;
}) {
  const id = useId();
  return (
    <>
      <label htmlFor={id} className="sr-only">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        data-testid={testId}
        className={cn(
          "captain-select captain-touch min-w-0 max-sm:h-11 max-sm:text-base max-sm:leading-[calc(2.75rem-2px)]!",
          className,
        )}
      >
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </>
  );
}

type StatementDownload = ReturnType<typeof useStatementDownload>;

function StatementScope({
  accounts,
  statement,
}: {
  accounts: ReportsOverviewAccount[];
  statement: StatementDownload;
}) {
  const t = useTranslations("reports.hub");
  const { presets } = useAccountsCopy().statement;
  const displayName = useAccountDisplayName();
  if (accounts.length === 0) return null;
  return (
    <>
      <ScopeSelect
        label={t("account")}
        value={statement.accountId}
        onChange={statement.setAccountId}
        options={accounts.map((account) => ({
          value: account.id,
          label: displayName(account.name),
        }))}
        testId="report-card-statement-account"
        className="max-w-56"
      />
      <ScopeSelect
        label={t("period")}
        value={statement.preset}
        onChange={(next) => statement.setPreset(next as AccountStatementPreset)}
        options={ACCOUNT_STATEMENT_PRESETS.map((preset) => ({
          value: preset,
          label: presets[preset],
        }))}
        testId="report-card-statement-period"
        className="flex-none"
      />
    </>
  );
}

/** The statement reads its own API, so it does not reload the page. */
function useStatementDownload(accounts: ReportsOverviewAccount[]) {
  const t = useTranslations("reports.hub");
  const copy = useAccountsCopy();
  const { locale } = useCaptainLocale();
  const formatLocale = useFormatLocale();
  const [accountId, setAccountId] = useState(accounts[0]?.id ?? "");
  const [preset, setPreset] = useState<AccountStatementPreset>("lastQuarter");
  const [busy, setBusy] = useState(false);

  const download = () => {
    const { start, end } = accountStatementPresetRange(preset, isoDateToday());
    void withBusy(setBusy, async () => {
      try {
        const built = await createAccountStatementPdf({
          accountId,
          start,
          end,
          locale,
          formatLocale,
          labels: accountStatementPdfLabelsFromCopy(copy),
        });
        if (!built) {
          toast.error(t("failed"));
          return;
        }
        downloadReportPdfBlob(built.blob, built.filename);
        toast.success(t("done"));
      } catch (error) {
        toast.error(
          isAccountStatementTooLong(error)
            ? copy.statement.tooLong
            : t("failed"),
        );
      }
    });
  };

  return { accountId, setAccountId, preset, setPreset, busy, download };
}
