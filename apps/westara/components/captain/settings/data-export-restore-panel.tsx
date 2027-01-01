"use client";

import { useTranslations } from "next-intl";
import { type ChangeEvent, useId, useRef, useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { ProfileSettingsRow } from "@/components/captain/settings/profile-section-card";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { toast } from "@/lib/captain/toast/captain-toast";
import { numberFormatLocale } from "@/lib/i18n/config";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

type RestorePreview = {
  empty: boolean;
  counts: Record<string, number>;
  skipped: string[];
  updated: string[];
  unmapped: string[];
};

/** Sections named in the summary line, in reading order. */
const SUMMARY_SECTIONS = [
  "accounts",
  "holdings",
  "transactions",
  "budgetTransactions",
  "budgetEntries",
  "householdContracts",
  "savingsGoals",
] as const;

type SummarySection = (typeof SUMMARY_SECTIONS)[number];

const ROW_ACTION_CLASS =
  "profile-settings-action captain-button-outline captain-touch h-9";

async function postZip(
  path: string,
  file: File,
  confirmReset: boolean,
): Promise<Response> {
  const body = new FormData();
  body.set("file", file);
  if (confirmReset) body.set("confirmReset", "true");
  return fetch(path, { method: "POST", body });
}

/** Named sections with rows, then one count for every other restored row. */
function restorePreviewSummaryParts(
  preview: RestorePreview,
): { section: SummarySection | "other"; count: number }[] {
  const named = new Set<string>(SUMMARY_SECTIONS);
  const notInserted = new Set([
    ...preview.skipped,
    ...preview.updated,
    ...preview.unmapped,
  ]);
  const parts: { section: SummarySection | "other"; count: number }[] = [];
  for (const section of SUMMARY_SECTIONS) {
    const count = preview.counts[section] ?? 0;
    if (count > 0) parts.push({ section, count });
  }
  let other = 0;
  for (const [section, count] of Object.entries(preview.counts)) {
    if (named.has(section) || notInserted.has(section)) continue;
    other += count;
  }
  if (other > 0) parts.push({ section: "other", count: other });
  return parts;
}

/**
 * Owner restore from a Datenexport ZIP. Hidden unless Ops turned the flag on.
 * Pick a file → preview runs → Restore… confirms (replace is never pre-ticked).
 */
export function DataExportRestorePanel() {
  const runtime = useOptionalDeploymentRuntime();
  const t = useTranslations("profile.yourData.restore");
  const formatLocale = useFormatLocale();
  const { localizeError } = useCaptainErrorToast();
  const inputId = useId();
  const statusId = useId();
  const fileRef = useRef<HTMLInputElement>(null);
  const chooseRef = useRef<HTMLButtonElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [preview, setPreview] = useState<RestorePreview | null>(null);
  const [reading, setReading] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [restoring, setRestoring] = useState(false);

  if (!runtime?.dataExportRestoreEnabled) return null;

  const blocked = (preview?.unmapped.length ?? 0) > 0;
  const needsReset = preview != null && !preview.empty;
  const ready = file != null && preview != null && !blocked;
  const busy = reading || restoring;

  function openPicker() {
    fileRef.current?.click();
  }

  function reset() {
    setFile(null);
    setPreview(null);
    setConfirmReset(false);
  }

  async function runPreview(picked: File) {
    setReading(true);
    try {
      const res = await postZip(
        "/api/settings/data/restore/preview",
        picked,
        false,
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        empty?: boolean;
        counts?: Record<string, number>;
        skipped?: string[];
        updated?: string[];
        unmapped?: string[];
      } | null;
      if (!res.ok || !body?.counts) {
        toast.error(localizeError(body?.error ?? t("failed")));
        reset();
        return;
      }
      setPreview({
        empty: body.empty === true,
        counts: body.counts,
        skipped: body.skipped ?? [],
        updated: body.updated ?? [],
        unmapped: body.unmapped ?? [],
      });
    } catch {
      toast.error(t("failed"));
      reset();
    } finally {
      setReading(false);
    }
  }

  function onFileChange(event: ChangeEvent<HTMLInputElement>) {
    const picked = event.target.files?.[0] ?? null;
    // Same file again must fire change next time too.
    event.target.value = "";
    if (!picked) return;
    setFile(picked);
    setPreview(null);
    setConfirmReset(false);
    void runPreview(picked);
  }

  async function onRestore() {
    if (!file || !ready || restoring) return;
    if (needsReset && !confirmReset) return;
    setRestoring(true);
    try {
      const res = await postZip(
        "/api/settings/data/restore",
        file,
        needsReset && confirmReset,
      );
      const body = (await res.json().catch(() => null)) as {
        error?: string;
        ok?: boolean;
      } | null;
      if (!res.ok || body?.ok !== true) {
        toast.error(localizeError(body?.error ?? t("failed")));
        return;
      }
      toast.success(t("restored"));
      setConfirmOpen(false);
      reset();
    } catch {
      toast.error(t("failed"));
    } finally {
      setRestoring(false);
    }
  }

  const numberFormat = new Intl.NumberFormat(numberFormatLocale(formatLocale));
  const summaryParts = preview ? restorePreviewSummaryParts(preview) : [];
  const summary =
    summaryParts.length > 0
      ? summaryParts
          .map(({ section, count }) =>
            t(`sections.${section}`, {
              count,
              value: numberFormat.format(count),
            }),
          )
          .join(" · ")
      : t("summaryEmpty");

  return (
    <div data-testid="data-export-restore">
      <ProfileSettingsRow label={t("label")} description={t("meta")}>
        {ready ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            className={ROW_ACTION_CLASS}
            data-testid="data-export-restore-open"
            aria-describedby={statusId}
            disabled={busy}
            onClick={() => {
              setConfirmReset(false);
              setConfirmOpen(true);
            }}
          >
            {t("restoreAction")}
          </Button>
        ) : (
          <Button
            ref={chooseRef}
            type="button"
            size="sm"
            variant="outline"
            className={ROW_ACTION_CLASS}
            data-testid="data-export-restore-choose"
            aria-controls={inputId}
            aria-busy={reading}
            disabled={busy}
            onClick={openPicker}
          >
            {reading ? t("reading") : t("choose")}
          </Button>
        )}
        <input
          ref={fileRef}
          id={inputId}
          type="file"
          accept=".zip,application/zip"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          data-testid="data-export-restore-file"
          onChange={onFileChange}
        />
      </ProfileSettingsRow>

      <div
        id={statusId}
        aria-live="polite"
        className="px-(--profile-row-px) empty:hidden"
      >
        {file && preview ? (
          <div
            className="captain-type-meta space-y-1.5 pb-(--profile-row-py) leading-snug text-pretty text-muted-foreground"
            data-testid="data-export-restore-summary"
          >
            <p className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1">
              <span className="min-w-0 truncate font-medium text-card-foreground">
                <span className="sr-only">{t("selectedFile")} </span>
                {file.name}
              </span>
              {ready ? (
                <button
                  type="button"
                  className="profile-settings-link captain-focus-ring rounded-sm font-medium underline-offset-2 hover:text-foreground hover:underline disabled:pointer-events-none disabled:opacity-60"
                  disabled={busy}
                  onClick={openPicker}
                >
                  {t("chooseAnother")}
                </button>
              ) : null}
            </p>
            <p className="text-card-foreground">{summary}</p>
            {blocked ? (
              <p data-testid="data-export-restore-unmapped">
                {t("unmappedNote", { count: preview.unmapped.length })}
              </p>
            ) : (
              <p>
                {preview.empty ? t("householdEmpty") : t("householdHasData")}
              </p>
            )}
            {!blocked && preview.updated.length > 0 ? (
              <p>{t("updatedNote")}</p>
            ) : null}
            {!blocked && preview.skipped.length > 0 ? (
              <p>{t("skippedNote")}</p>
            ) : null}
          </div>
        ) : null}
      </div>

      <CaptainConfirmDialog
        open={confirmOpen}
        onOpenChange={(open) => {
          if (restoring) return;
          setConfirmOpen(open);
          if (!open) setConfirmReset(false);
        }}
        title={t("confirmTitle")}
        description={
          <div className="space-y-3">
            <p>{summary}</p>
            {needsReset ? (
              <>
                <p>{t("confirmReplace")}</p>
                <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-muted/70 px-3.5 py-3 text-sm leading-snug text-foreground/90">
                  <input
                    type="checkbox"
                    className="mt-0.5 size-4 shrink-0 rounded border-border accent-(--captain-gold)"
                    checked={confirmReset}
                    data-testid="data-export-restore-confirm-reset"
                    onChange={(event) => setConfirmReset(event.target.checked)}
                  />
                  <span className="text-pretty">{t("confirmReset")}</span>
                </label>
              </>
            ) : (
              <p>{t("confirmEmpty")}</p>
            )}
          </div>
        }
        confirmLabel={restoring ? t("working") : t("restore")}
        variant={needsReset ? "destructive" : "default"}
        loading={restoring}
        confirmDisabled={!ready || (needsReset && !confirmReset)}
        confirmTestId="data-export-restore-confirm"
        finalFocus={() => chooseRef.current ?? true}
        onConfirm={onRestore}
      />
    </div>
  );
}
