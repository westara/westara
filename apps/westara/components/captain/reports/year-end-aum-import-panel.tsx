"use client";

import { Check, Download, Loader2, Upload } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { YearEndAumImportPreviewTable } from "@/components/captain/year-end-aum-import-preview";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useImportCopy } from "@/hooks/use-import-copy";
import { useIsMobile } from "@/hooks/use-mobile";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import {
  captainFetchErrorFromResult,
  captainFetchResult,
} from "@/lib/api/captain-fetch-shared";
import { postYearEndAumImportCommit } from "@/lib/captain/reports/year-end-aum-import-client";
import {
  mergeExistingYearsAfterCommit,
  YEAR_END_AUM_EXAMPLE_CSV_PATH,
  YEAR_END_AUM_EXAMPLE_FILENAME,
  YEAR_END_AUM_HELP_HREF,
  type YearEndAumImportConflictPolicy,
  type YearEndAumImportPreview,
  type YearEndAumImportResult,
  type YearEndAumRowOverride,
  type YearEndAumRowOverrides,
} from "@/lib/captain/reports/year-end-aum-import-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { formatResultCount } from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

type YearEndAumImportPanelProps = {
  existingYears: number[];
  /** Called after a successful commit (e.g. close parent sheet). */
  onComplete?: () => void;
  /** Compact layout when embedded in a sheet. */
  embedded?: boolean;
};

type PreviewResponse = {
  ok?: boolean;
  preview: YearEndAumImportPreview;
  existingYears: number[];
  error?: string;
};

const ACCEPT = ".csv";

const BTN_OUTLINE =
  "captain-button captain-button-outline captain-focus-ring captain-touch h-10 min-h-10 gap-2 px-4";
const BTN_GOLD =
  "captain-button captain-button-gold captain-bg-gold captain-bg-gold-hover captain-text-on-gold captain-focus-ring captain-touch h-10 min-h-10 gap-2 px-4 font-cta";

export function YearEndAumImportPanel({
  existingYears: initialExistingYears,
  onComplete,
  embedded = false,
}: YearEndAumImportPanelProps) {
  const copy = useReportsCopy();
  const importCopy = useImportCopy();
  const formatLocale = useFormatLocale();
  const router = useRouter();
  const isMobile = useIsMobile();
  const { toastCaptainError } = useCaptainErrorToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);
  const [committing, setCommitting] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [preview, setPreview] = useState<YearEndAumImportPreview | null>(null);
  const [existingYears, setExistingYears] = useState(
    () => new Set(initialExistingYears),
  );
  const [conflictPolicy, setConflictPolicy] =
    useState<YearEndAumImportConflictPolicy>("update");
  const [rowOverrides, setRowOverrides] = useState<YearEndAumRowOverrides>({});
  const [lastResult, setLastResult] = useState<YearEndAumImportResult | null>(
    null,
  );

  async function handleFile(file: File) {
    setLastResult(null);
    setRowOverrides({});
    await withBusy(setParsing, async () => {
      try {
        const formData = new FormData();
        formData.append("file", file);
        const previewResult = await captainFetchResult<PreviewResponse>(
          withHouseholdPersonQuery("/api/reports/year-end-aum/import"),
          { method: "POST", body: formData },
        );
        if (!previewResult.ok || !previewResult.data?.preview) {
          if (!previewResult.ok && previewResult.status >= 500) {
            toastCaptainError(
              copy.aum.errors.couldNotParse,
              captainFetchErrorFromResult(previewResult),
            );
          } else {
            toast.error(
              !previewResult.ok
                ? previewResult.error
                : copy.aum.errors.couldNotParse,
            );
          }
          setPreview(null);
          return;
        }
        const data = previewResult.data;
        setPreview(data.preview);
        setExistingYears(new Set(data.existingYears ?? initialExistingYears));
        if (data.preview.rows.length === 0) {
          toast.error(copy.aum.toasts.noImportableRows);
        } else {
          toast.success(
            copy.aum.toasts.parsedRows(
              data.preview.rows.length,
              data.preview.sheetName,
            ),
          );
        }
      } catch (err) {
        toastCaptainError(copy.aum.errors.parseFailed, err);
        setPreview(null);
      }
    });
  }

  async function commitImport() {
    if (!preview?.rows.length) return;
    await withBusy(setCommitting, async () => {
      try {
        const rows = preview.rows;
        const result = await postYearEndAumImportCommit({
          conflictPolicy,
          rows,
          rowOverrides,
        });
        setLastResult(result);
        setExistingYears(
          mergeExistingYearsAfterCommit(
            existingYears,
            rows,
            conflictPolicy,
            rowOverrides,
          ),
        );
        setPreview(null);
        setRowOverrides({});
        const { imported, updated, skipped } = result;
        const facts = [
          imported > 0
            ? {
                label: copy.aum.toasts.resultNew,
                value: formatResultCount(imported, formatLocale),
              }
            : null,
          updated > 0
            ? {
                label: copy.aum.toasts.resultUpdated,
                value: formatResultCount(updated, formatLocale),
              }
            : null,
          skipped > 0
            ? {
                label: copy.aum.toasts.resultSkipped,
                value: formatResultCount(skipped, formatLocale),
              }
            : null,
        ].filter((fact) => fact != null);
        showCaptainResultToast({
          tone: "success",
          title: copy.aum.toasts.resultTitle,
          facts,
        });
        router.refresh();
        onComplete?.();
      } catch (err) {
        toastCaptainError(copy.aum.errors.importFailed, err);
      }
    });
  }

  function openFilePicker() {
    if (parsing) return;
    inputRef.current?.click();
  }

  const previewRowCount = preview?.rows.length ?? 0;
  // Desktop/tablet: gold CTA in preview header. Mobile embedded: sticky footer only.
  const importAction =
    previewRowCount > 0 && !(embedded && isMobile) ? (
      <button
        type="button"
        className={cn(BTN_GOLD, "w-full sm:w-auto")}
        disabled={committing}
        onClick={() => void commitImport()}
      >
        {committing ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : (
          <Check className="size-4" aria-hidden />
        )}
        {copy.aum.import.importRows(previewRowCount)}
      </button>
    ) : null;

  return (
    <div
      className={cn(
        "fleet-stagger space-y-4",
        embedded && "min-h-0 flex-1 overflow-y-auto px-5 py-4",
      )}
    >
      <section className="space-y-3 rounded-xl border border-border/60 bg-muted/15 px-4 py-3.5">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-foreground/90">
            {copy.aum.import.whenTitle}
          </p>
          <ul className="list-disc space-y-1 pl-4 text-xs leading-relaxed text-muted-foreground">
            <li>{copy.aum.import.whenMigrating}</li>
            <li>{copy.aum.import.whenBeforeLogbook}</li>
          </ul>
        </div>

        <div className="space-y-1.5 border-t border-border/50 pt-3">
          <p className="text-sm font-medium text-foreground/90">
            {copy.aum.import.formatTitle}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.aum.import.formatRequired}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.aum.import.formatOptional}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {copy.aum.import.formatSheet}
          </p>
        </div>

        <div className="border-t border-border/50 pt-3">
          <a
            href={YEAR_END_AUM_EXAMPLE_CSV_PATH}
            download={YEAR_END_AUM_EXAMPLE_FILENAME}
            className={cn(
              BTN_OUTLINE,
              "inline-flex w-full items-center justify-center text-sm sm:w-auto",
            )}
            data-testid="year-end-aum-example-download"
          >
            <Download className="size-3.5" aria-hidden />
            {copy.aum.import.downloadExample}
          </a>
        </div>

        <div className="border-t border-border/50 pt-3">
          <CaptainHelpTopicLink
            href={YEAR_END_AUM_HELP_HREF}
            label={importCopy.yearEndAum.helpLink}
            ariaLabel={importCopy.yearEndAum.helpLinkAria}
          />
        </div>
      </section>

      <section
        aria-label={copy.aum.import.dropHint}
        aria-busy={parsing}
        aria-describedby="year-end-aum-import-file-hint"
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-xl border border-dashed px-6 py-8 text-center transition-colors duration-captain-whisper ease-captain-calm",
          parsing || dragOver
            ? "border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/[0.04]"
            : "border-border/70 hover:border-[var(--captain-gold)]/25 hover:bg-muted/20",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void handleFile(dropped);
        }}
      >
        <input
          ref={inputRef}
          type="file"
          accept={ACCEPT}
          aria-label={copy.aum.import.browseFile}
          className="sr-only"
          data-testid="year-end-aum-import-file"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) void handleFile(file);
            e.target.value = "";
          }}
        />
        {parsing ? (
          <Loader2
            className="size-8 animate-spin text-[var(--captain-gold)]"
            aria-hidden
          />
        ) : (
          <Upload
            className="size-8 text-[var(--captain-gold)]/70"
            aria-hidden
          />
        )}
        <div className="space-y-1">
          <p className="text-sm font-medium">
            {parsing ? copy.aum.import.parsing : copy.aum.import.dropHint}
          </p>
          <p
            id="year-end-aum-import-file-hint"
            className="text-xs text-muted-foreground"
          >
            {copy.aum.import.fileHint}
          </p>
        </div>
        <button
          type="button"
          className={BTN_OUTLINE}
          disabled={parsing}
          onClick={openFilePicker}
        >
          {copy.aum.import.browseFile}
        </button>
      </section>

      {preview && preview.rows.length > 0 ? (
        <YearEndAumImportPreviewTable
          preview={preview}
          existingYears={existingYears}
          conflictPolicy={conflictPolicy}
          onConflictPolicyChange={setConflictPolicy}
          rowOverrides={rowOverrides}
          onRowOverrideChange={(year, action: YearEndAumRowOverride) =>
            setRowOverrides((current) => ({ ...current, [year]: action }))
          }
          showRowOverrides
          compact={isMobile}
          headerAction={importAction}
        />
      ) : preview ? (
        <YearEndAumImportPreviewTable
          preview={preview}
          existingYears={existingYears}
          conflictPolicy={conflictPolicy}
          onConflictPolicyChange={setConflictPolicy}
          compact={isMobile}
        />
      ) : null}

      {/* Only when not auto-closing via onComplete (e.g. standalone hosts). */}
      {lastResult && !onComplete ? (
        <p className="border-t border-border/50 pt-3 text-sm text-muted-foreground">
          <span className="font-medium text-foreground/80">
            {copy.aum.import.lastImport}
          </span>
          {" · "}
          {copy.aum.import.lastImportSummary(
            lastResult.imported,
            lastResult.updated,
            lastResult.skipped,
          )}
        </p>
      ) : null}

      {embedded && previewRowCount > 0 ? (
        <div className="sticky bottom-0 -mx-5 border-t border-border/50 bg-background/95 px-5 py-3 backdrop-blur-sm sm:hidden">
          <Button
            type="button"
            className="h-10 w-full gap-2"
            disabled={committing}
            onClick={() => void commitImport()}
          >
            {committing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <Check className="size-4" aria-hidden />
            )}
            {copy.aum.import.importRows(previewRowCount)}
          </Button>
        </div>
      ) : null}
    </div>
  );
}
