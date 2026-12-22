"use client";

import { useCallback, useRef, useState } from "react";
import type { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import type { useFormatLocale } from "@/hooks/use-format-locale";
import type { useLogbookCopy } from "@/hooks/use-logbook-copy";
import { downloadCaptainDataExport } from "@/lib/captain/profile/data-export-client";
import { downloadLogbookExport } from "@/lib/captain/reports/logbook-export-download-shared";
import type {
  LogbookExportFormat,
  LogbookExportScope,
} from "@/lib/captain/reports/logbook-export-shared";
import { fetchLogbookRowsForExport } from "@/lib/captain/reports/logbook-list-client-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { captainResultNotesFromRunOn } from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withBusy } from "@/lib/react/with-busy-shared";

export function useLogbookTableExport({
  logbookCopy,
  debouncedQuery,
  accountFilters,
  yearFilters,
  typeFilters,
  formatLocale,
  baseCurrency,
  localizeError,
}: {
  logbookCopy: ReturnType<typeof useLogbookCopy>;
  debouncedQuery: string;
  accountFilters: string[];
  yearFilters: number[];
  typeFilters: string[];
  formatLocale: ReturnType<typeof useFormatLocale>;
  baseCurrency?: string;
  localizeError: ReturnType<typeof useCaptainErrorToast>["localizeError"];
}) {
  const [exporting, setExporting] = useState(false);
  const exportingRef = useRef(false);

  const exportLogbook = useCallback(
    async (scope: LogbookExportScope, format: LogbookExportFormat) => {
      if (exportingRef.current) return;
      exportingRef.current = true;
      const toastId = toast.loading(logbookCopy.toasts.exporting);
      await withBusy(setExporting, async () => {
        try {
          const filters =
            scope === "all"
              ? {
                  query: "",
                  accountFilters: [] as string[],
                  yearFilters: [] as number[],
                  typeFilters: [] as string[],
                }
              : {
                  query: debouncedQuery,
                  accountFilters,
                  yearFilters,
                  typeFilters,
                };

          const {
            rows,
            totalCount: exportTotal,
            truncated,
          } = await fetchLogbookRowsForExport(filters);
          if (rows.length === 0) {
            toast.error(logbookCopy.toasts.couldNotExport, {
              id: toastId,
              description: logbookCopy.toasts.exportEmpty,
            });
            return;
          }

          downloadLogbookExport({
            rows,
            scope,
            format,
            baseCurrency,
          });

          const description = truncated
            ? logbookCopy.toasts.exportedTruncatedDescription(
                rows.length,
                exportTotal,
                formatLocale,
              )
            : scope === "all"
              ? logbookCopy.toasts.exportedBackupDescription(
                  rows.length,
                  formatLocale,
                )
              : logbookCopy.toasts.exportedDescription(
                  rows.length,
                  formatLocale,
                );

          showCaptainResultToast(
            {
              tone: "success",
              title: logbookCopy.toasts.exported,
              notes: [
                ...captainResultNotesFromRunOn(description),
                format.toUpperCase(),
              ],
              actionLabel:
                scope === "all"
                  ? logbookCopy.toasts.fullDataExportAction
                  : undefined,
            },
            {
              id: String(toastId),
              onAction:
                scope === "all"
                  ? () => {
                      void downloadCaptainDataExport({}, localizeError);
                    }
                  : undefined,
            },
          );
        } catch (err) {
          toast.error(logbookCopy.toasts.couldNotExport, {
            id: toastId,
            description:
              err instanceof Error
                ? localizeError(err.message)
                : logbookCopy.toasts.unknownError,
          });
        }
      });
      exportingRef.current = false;
    },
    [
      debouncedQuery,
      accountFilters,
      yearFilters,
      typeFilters,
      formatLocale,
      logbookCopy,
      baseCurrency,
      localizeError,
    ],
  );

  return { exporting, exportLogbook };
}
