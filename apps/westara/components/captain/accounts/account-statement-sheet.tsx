"use client";

import { FileDown, Loader2, Share2 } from "lucide-react";
import { useLocale } from "next-intl";
import { useId, useState, useSyncExternalStore } from "react";

import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { FormattedAmount } from "@/components/ui/formatted-amount";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { useAccountDisplayName } from "@/hooks/use-account-display-name";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useIsMobile } from "@/hooks/use-mobile";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { maskIban } from "@/lib/captain/accounts/account-iban-shared";
import { loadAccountStatementPdf } from "@/lib/captain/accounts/account-statement-pdf-lazy";
import {
  ACCOUNT_STATEMENT_PRESETS,
  type AccountStatementDocument,
  type AccountStatementPreset,
  accountStatementClampDate,
  accountStatementPeriodIssue,
  accountStatementPresetRange,
  parseAccountStatementDocument,
  probeCanSharePdfFile,
} from "@/lib/captain/accounts/account-statement-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { normalizeIsoCurrencyCode } from "@/lib/captain/bridge/treasury-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import {
  formatDate,
  formatMoney,
  formatSignedMoney,
} from "@/lib/captain/core/formatters";
import { downloadReportPdfBlob } from "@/lib/captain/reports/pdf/report-pdf-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";
import { normalizeCaptainLocale } from "@/lib/i18n/config";
import { cn } from "@/lib/utils";

type AccountStatementSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: AccountSettingsRow;
};

type ReadyStatement = {
  document: AccountStatementDocument;
  blob: Blob;
  filename: string;
  previewUrl: string;
};

function subscribeShareCapability(): () => void {
  return () => {};
}

export function AccountStatementSheet({
  open,
  onOpenChange,
  account,
}: AccountStatementSheetProps) {
  const copy = useAccountsCopy();
  const displayName = useAccountDisplayName();
  const formatLocale = useFormatLocale();
  const locale = normalizeCaptainLocale(useLocale()) ?? "en";
  const isMobile = useIsMobile();
  const sheetSide = isMobile ? "bottom" : "right";
  const startId = useId();
  const endId = useId();
  const canShare = useSyncExternalStore(
    subscribeShareCapability,
    probeCanSharePdfFile,
    () => false,
  );
  const [today] = useState(isoDateToday);
  const initial = accountStatementPresetRange("thisMonth", today);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [creating, setCreating] = useState(false);
  const [sharing, setSharing] = useState(false);
  const [ready, setReady] = useState<ReadyStatement | null>(null);

  const name = displayName(account.name);
  const currency =
    normalizeIsoCurrencyCode(account.nativeCurrency) ?? account.nativeCurrency;
  const masked =
    maskIban(account.iban) ??
    (account.ibanLast4 ? `···· ${account.ibanLast4}` : null);
  const issue = accountStatementPeriodIssue(start, end);
  const activePreset = ACCOUNT_STATEMENT_PRESETS.find((preset) => {
    const range = accountStatementPresetRange(preset, today);
    return range.start === start && range.end === end;
  });

  function replaceReady(next: ReadyStatement | null) {
    setReady((current) => {
      if (current) URL.revokeObjectURL(current.previewUrl);
      return next;
    });
  }

  function applyPreset(preset: AccountStatementPreset) {
    const range = accountStatementPresetRange(preset, today);
    setStart(range.start);
    setEnd(range.end);
    replaceReady(null);
  }

  function changeStart(iso: string) {
    setStart(accountStatementClampDate(iso, today));
    replaceReady(null);
  }

  function changeEnd(iso: string) {
    setEnd(accountStatementClampDate(iso, today));
    replaceReady(null);
  }

  async function createPdf() {
    if (issue || creating) return;
    setCreating(true);
    try {
      const payload = await captainFetchJson<unknown>(
        `/api/accounts/${account.id}/statement?from=${start}&to=${end}`,
      );
      const document = parseAccountStatementDocument(payload);
      if (!document) {
        captainToast.error(copy.statement.couldNot);
        return;
      }
      const { buildAccountStatementPdf } = await loadAccountStatementPdf();
      const result = await buildAccountStatementPdf({
        statement: document,
        periodLabel: `${formatDate(document.periodStart, formatLocale)} · ${formatDate(document.periodEnd, formatLocale)}`,
        locale,
        labels: pdfLabels(copy.statement.pdf),
      });
      if (!result.ok) {
        captainToast.error(copy.statement.couldNot);
        return;
      }
      replaceReady({
        document,
        blob: result.build.blob,
        filename: result.build.filename,
        previewUrl: URL.createObjectURL(result.build.blob),
      });
    } catch (error) {
      const code = error instanceof CaptainFetchError ? error.code : undefined;
      captainToast.error(
        code === "STATEMENT_TOO_LONG"
          ? copy.statement.tooLong
          : copy.statement.couldNot,
      );
    } finally {
      setCreating(false);
    }
  }

  async function sharePdf() {
    if (!ready || sharing) return;
    const nav = navigator as Navigator & {
      share?: (data?: ShareData) => Promise<void>;
    };
    if (typeof nav.share !== "function") return;
    setSharing(true);
    try {
      const file = new File([ready.blob], ready.filename, {
        type: "application/pdf",
      });
      await nav.share({
        files: [file],
        title: copy.statement.pdf.title,
        text: copy.statement.shareText.replace("{account}", name),
      });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      captainToast.error(copy.statement.couldNot);
    } finally {
      setSharing(false);
    }
  }

  function openPdf() {
    if (!ready) return;
    const url = URL.createObjectURL(ready.blob);
    const opened = window.open(url, "_blank", "noopener");
    if (!opened) downloadReportPdfBlob(ready.blob, ready.filename);
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
  }

  const statementCopy = copy.statement;
  const presetLabel: Record<AccountStatementPreset, string> = {
    thisMonth: statementCopy.presets.thisMonth,
    lastQuarter: statementCopy.presets.lastQuarter,
    thisYear: statementCopy.presets.thisYear,
    last12Months: statementCopy.presets.last12Months,
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={sheetSide}
        dismiss="drag"
        className={cn(
          "accounts-hub-sheet captain-sheet flex w-full flex-col overflow-hidden border-[var(--captain-gold)]/15 bg-card p-0",
          sheetSide === "bottom"
            ? "max-h-[95dvh] rounded-t-2xl border-t pb-[env(safe-area-inset-bottom)]"
            : "border-l sm:max-w-2xl",
        )}
      >
        <SheetHeader className="accounts-hub-header shrink-0 space-y-1.5 border-b border-border/30 px-6 py-5 pr-14 text-left md:px-7 md:pr-14">
          <SheetTitle className="text-pretty font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {statementCopy.title}
          </SheetTitle>
          <SheetDescription className="text-[0.9375rem] leading-snug text-muted-foreground sm:text-sm">
            {name}
            {currency ? ` · ${currency}` : ""}
            {masked ? ` · ${masked}` : ""}
          </SheetDescription>
        </SheetHeader>

        {ready ? (
          <StatementReady
            ready={ready}
            copy={statementCopy}
            formatLocale={formatLocale}
            isMobile={isMobile}
            onChangePeriod={() => replaceReady(null)}
          />
        ) : (
          <StatementPeriodForm
            copy={statementCopy}
            startId={startId}
            endId={endId}
            start={start}
            end={end}
            issue={issue}
            activePreset={activePreset}
            presetLabel={presetLabel}
            onPreset={applyPreset}
            onStart={changeStart}
            onEnd={changeEnd}
          />
        )}

        <SheetFooter className="accounts-hub-footer shrink-0 gap-2 border-t border-border/30 px-6 py-4 sm:flex-col sm:items-stretch md:px-7">
          {ready ? (
            <StatementReadyActions
              copy={statementCopy}
              isMobile={isMobile}
              canShare={canShare}
              sharing={sharing}
              onDownload={() =>
                downloadReportPdfBlob(ready.blob, ready.filename)
              }
              onOpen={openPdf}
              onShare={() => void sharePdf()}
            />
          ) : (
            <AccountsHubActionButton
              type="button"
              actionVariant="primary"
              disabled={issue != null || creating}
              leading={
                creating ? <Loader2 className="size-4 animate-spin" /> : null
              }
              onClick={() => void createPdf()}
              data-testid="account-statement-create"
            >
              {creating ? statementCopy.creating : statementCopy.create}
            </AccountsHubActionButton>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

type StatementCopy = ReturnType<typeof useAccountsCopy>["statement"];

function StatementReady({
  ready,
  copy,
  formatLocale,
  isMobile,
  onChangePeriod,
}: {
  ready: ReadyStatement;
  copy: StatementCopy;
  formatLocale: string;
  isMobile: boolean;
  onChangePeriod: () => void;
}) {
  const document = ready.document;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-6 py-5 md:px-7">
      <p className="captain-type-meta text-muted-foreground">
        {formatDate(document.periodStart, formatLocale)} ·{" "}
        {formatDate(document.periodEnd, formatLocale)}
      </p>
      {isMobile ? (
        <>
          <StatementFacts
            document={document}
            copy={copy}
            formatLocale={formatLocale}
          />
          {document.snapshotDiffers ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {copy.pdf.snapshotNote}
            </p>
          ) : null}
          {document.importedClosingDiffers ? (
            <p className="captain-type-meta text-pretty text-muted-foreground">
              {copy.pdf.importedNote}
            </p>
          ) : null}
        </>
      ) : (
        <iframe
          title={copy.previewTitle}
          src={ready.previewUrl}
          sandbox="allow-same-origin allow-scripts"
          className="min-h-[32rem] w-full flex-1 rounded-md border border-border/40 bg-white"
        />
      )}
      <button
        type="button"
        className="captain-focus-ring captain-type-meta self-start text-muted-foreground underline-offset-2 hover:underline"
        onClick={onChangePeriod}
      >
        {copy.changePeriod}
      </button>
    </div>
  );
}

function StatementPeriodForm({
  copy,
  startId,
  endId,
  start,
  end,
  issue,
  activePreset,
  presetLabel,
  onPreset,
  onStart,
  onEnd,
}: {
  copy: StatementCopy;
  startId: string;
  endId: string;
  start: string;
  end: string;
  issue: "invalid" | "order" | null;
  activePreset: AccountStatementPreset | undefined;
  presetLabel: Record<AccountStatementPreset, string>;
  onPreset: (preset: AccountStatementPreset) => void;
  onStart: (iso: string) => void;
  onEnd: (iso: string) => void;
}) {
  return (
    <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-6 py-6 md:px-7">
      <p className="text-[0.9375rem] leading-snug text-muted-foreground sm:text-sm">
        {copy.description}
      </p>
      <div className="flex flex-wrap gap-2">
        {ACCOUNT_STATEMENT_PRESETS.map((preset) => {
          const selected = activePreset === preset;
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={selected}
              className={cn(
                "captain-focus-ring captain-touch inline-flex h-11 items-center rounded-full border px-3 text-sm",
                selected
                  ? "border-[var(--captain-gold)]/50 text-foreground"
                  : "border-border/60 text-muted-foreground",
              )}
              onClick={() => onPreset(preset)}
            >
              {presetLabel[preset]}
            </button>
          );
        })}
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-2">
          <label htmlFor={startId} className="captain-type-label">
            {copy.start}
          </label>
          <LocaleDateInput
            id={startId}
            value={start}
            onChange={onStart}
            aria-label={copy.start}
            className="captain-input h-11 sm:h-10"
          />
        </div>
        <div className="space-y-2">
          <label htmlFor={endId} className="captain-type-label">
            {copy.end}
          </label>
          <LocaleDateInput
            id={endId}
            value={end}
            onChange={onEnd}
            aria-label={copy.end}
            className="captain-input h-11 sm:h-10"
          />
        </div>
      </div>
      {issue === "order" ? (
        <p className="text-sm text-[var(--captain-crimson)]" role="alert">
          {copy.rangeError}
        </p>
      ) : (
        <p className="captain-type-meta text-muted-foreground">
          {copy.bookNote}
        </p>
      )}
    </div>
  );
}

function StatementReadyActions({
  copy,
  isMobile,
  canShare,
  sharing,
  onDownload,
  onOpen,
  onShare,
}: {
  copy: StatementCopy;
  isMobile: boolean;
  canShare: boolean;
  sharing: boolean;
  onDownload: () => void;
  onOpen: () => void;
  onShare: () => void;
}) {
  return (
    <>
      <AccountsHubActionButton
        type="button"
        actionVariant="primary"
        leading={<FileDown className="size-4" />}
        onClick={onDownload}
      >
        {copy.download}
      </AccountsHubActionButton>
      {isMobile ? (
        <AccountsHubActionButton
          type="button"
          actionVariant="secondary"
          onClick={onOpen}
        >
          {copy.open}
        </AccountsHubActionButton>
      ) : null}
      {canShare ? (
        <AccountsHubActionButton
          type="button"
          actionVariant="secondary"
          leading={
            sharing ? (
              <Loader2 className="size-4 animate-spin" />
            ) : (
              <Share2 className="size-4" />
            )
          }
          disabled={sharing}
          onClick={onShare}
        >
          {sharing ? copy.sharing : copy.share}
        </AccountsHubActionButton>
      ) : null}
    </>
  );
}

function StatementFacts({
  document,
  copy,
  formatLocale,
}: {
  document: AccountStatementDocument;
  copy: ReturnType<typeof useAccountsCopy>["statement"];
  formatLocale: string;
}) {
  const currency = document.currency;
  if (document.presentation === "activity") {
    return (
      <dl className="grid grid-cols-2 gap-4">
        <Fact
          label={copy.pdf.inflow}
          value={formatMoney(document.inflow, currency, true, formatLocale)}
        />
        <Fact
          label={copy.pdf.outflow}
          value={formatMoney(document.outflow, currency, true, formatLocale)}
        />
        {document.loanPrincipal != null ? (
          <Fact
            label={copy.pdf.loanPrincipal}
            value={formatMoney(
              document.loanPrincipal,
              currency,
              true,
              formatLocale,
            )}
            hint={copy.pdf.loanPrincipalHint}
          />
        ) : null}
      </dl>
    );
  }
  return (
    <dl className="grid grid-cols-2 gap-4">
      <Fact
        label={copy.pdf.opening}
        value={formatMoney(document.opening, currency, true, formatLocale)}
      />
      <Fact
        label={copy.pdf.closing}
        value={formatMoney(document.closing, currency, true, formatLocale)}
        tone={document.closing < 0 ? "negative" : "ink"}
      />
      <Fact
        label={copy.pdf.net}
        value={formatSignedMoney(document.net, currency, formatLocale)}
        tone={document.net < 0 ? "negative" : "ink"}
      />
    </dl>
  );
}

function Fact({
  label,
  value,
  hint,
  tone = "ink",
}: {
  label: string;
  value: string;
  hint?: string;
  tone?: "ink" | "negative";
}) {
  return (
    <div className="min-w-0 space-y-1">
      <dt className="captain-type-label text-muted-foreground">{label}</dt>
      <dd
        className={cn(
          "font-mono text-base font-semibold tabular-nums",
          tone === "negative" && "text-[var(--captain-crimson)]",
        )}
      >
        <FormattedAmount text={value} />
      </dd>
      {hint ? (
        <p className="captain-type-meta text-muted-foreground">{hint}</p>
      ) : null}
    </div>
  );
}

function pdfLabels(
  pdf: ReturnType<typeof useAccountsCopy>["statement"]["pdf"],
) {
  return {
    brand: pdf.brand,
    confidential: pdf.confidential,
    personalData: pdf.personalData,
    generatedTemplate: pdf.generated,
    footer: pdf.footer,
    footerSecondary: pdf.footerSecondary,
    pageOf: pdf.pageOf,
    showingOf: pdf.showingOf,
    truncatedCsvHint: pdf.truncatedCsv,
    refTemplate: pdf.ref,
    title: pdf.title,
    opening: pdf.opening,
    closing: pdf.closing,
    inflow: pdf.inflow,
    outflow: pdf.outflow,
    net: pdf.net,
    movements: pdf.movements,
    colDate: pdf.colDate,
    colText: pdf.colText,
    colAmount: pdf.colAmount,
    colBalance: pdf.colBalance,
    empty: pdf.empty,
    snapshotNote: pdf.snapshotNote,
    importedNote: pdf.importedNote,
    loanPrincipal: pdf.loanPrincipal,
    loanPrincipalHint: pdf.loanPrincipalHint,
  };
}
