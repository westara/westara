"use client";

import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  MinusCircle,
} from "lucide-react";
import { useMemo, useState } from "react";

import { Badge } from "@/components/ui/badge";
import { useImportCopy } from "@/hooks/use-import-copy";
import type { ImportSheetInfo, ImportSheetKey } from "@/lib/captain/core/types";
import {
  hasAdvancedImportContent,
  isAccountsSheetLocked,
  isLogbookOnlyImport,
  isSheetSelectable,
  LOGBOOK_ADVANCED_SHEET_KEYS,
  LOGBOOK_PRIMARY_SHEET_KEYS,
} from "@/lib/captain/import/import-preview-shared";
import { cn } from "@/lib/utils";

type ImportSheetMapProps = {
  sheets: ImportSheetInfo[];
  selectedSheets: ImportSheetKey[];
  onSelectionChange: (selected: ImportSheetKey[]) => void;
};

type SheetRowProps = {
  sheet: ImportSheetInfo;
  selectedSheets: ImportSheetKey[];
  accountsLocked: boolean;
  onToggle: (sheet: ImportSheetInfo) => void;
};

function SheetRow({
  sheet,
  selectedSheets,
  accountsLocked,
  onToggle,
}: SheetRowProps) {
  const copy = useImportCopy();
  const key = sheet.key as ImportSheetKey;

  const statusMeta = (status: ImportSheetInfo["status"]) => {
    switch (status) {
      case "found":
        return {
          icon: CheckCircle2,
          label: copy.sheetStatus.found,
          className: "text-emerald-600 dark:text-emerald-400",
        };
      case "empty":
        return {
          icon: MinusCircle,
          label: copy.sheetStatus.empty,
          className: "text-[var(--captain-gold)]",
        };
      default:
        return {
          icon: AlertCircle,
          label: copy.sheetStatus.missing,
          className: "text-muted-foreground",
        };
    }
  };

  const sheetBadge = () => {
    if (key === "transactions") {
      return (
        <Badge variant="outline" className="captain-type-label">
          {copy.sheetBadges.primary}
        </Badge>
      );
    }
    if (key === "holdings") {
      return (
        <Badge variant="outline" className="captain-type-label">
          {copy.sheetBadges.openingBalances}
        </Badge>
      );
    }
    if (key === "budget") {
      return (
        <Badge variant="outline" className="captain-type-label">
          {copy.sheetBadges.forecastPlan}
        </Badge>
      );
    }
    return null;
  };

  const meta = statusMeta(sheet.status);
  const Icon = meta.icon;
  const selectable = isSheetSelectable(sheet);
  const checked = selectedSheets.includes(key);
  const locked = key === "accounts" && accountsLocked && checked;
  const inputId = `import-sheet-${sheet.key}`;
  const sheetLabel = copy.sheetLabel(key);

  return (
    <div
      className={cn(
        "fleet-kpi flex items-start gap-3 rounded-xl px-3.5 py-3 transition-colors",
        checked && "ring-1 ring-[var(--captain-gold)]/25",
        !selectable && "opacity-60",
      )}
    >
      <input
        id={inputId}
        type="checkbox"
        checked={checked}
        disabled={!selectable || locked}
        onChange={() => onToggle(sheet)}
        className="mt-1 size-4 shrink-0 rounded border-border accent-[var(--captain-gold)] disabled:opacity-50"
        aria-label={copy.sheetMap.importSheetAria(sheetLabel)}
      />
      <label
        htmlFor={inputId}
        className={cn(
          "min-w-0 flex-1",
          selectable && !locked && "cursor-pointer",
        )}
      >
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-base font-medium sm:text-sm">{sheetLabel}</p>
          {sheetBadge()}
          {locked ? (
            <Badge variant="secondary" className="captain-type-label">
              {copy.sheetBadges.required}
            </Badge>
          ) : null}
        </div>
        <p className="mt-0.5 truncate captain-type-meta text-muted-foreground">
          {sheet.tabName
            ? copy.sheetMap.tabDetected(sheet.tabName)
            : copy.sheetMap.tabNotDetected}
        </p>
      </label>
      <div className="flex shrink-0 flex-col items-end gap-1">
        <span
          className={cn(
            "inline-flex items-center gap-1 captain-type-meta font-medium",
            meta.className,
          )}
        >
          <Icon className="size-3.5" aria-hidden />
          {meta.label}
        </span>
        <span className="font-mono captain-type-meta tabular-nums text-muted-foreground">
          {copy.sheetMap.rows(sheet.rowCount)}
        </span>
      </div>
    </div>
  );
}

export function ImportSheetMap({
  sheets,
  selectedSheets,
  onSelectionChange,
}: ImportSheetMapProps) {
  const copy = useImportCopy();
  const accountsLocked = isAccountsSheetLocked(selectedSheets);
  const fileHasAdvanced = hasAdvancedImportContent(sheets);
  const advancedSelectedCount = useMemo(
    () =>
      selectedSheets.filter((key) => LOGBOOK_ADVANCED_SHEET_KEYS.includes(key))
        .length,
    [selectedSheets],
  );

  // null = follow content (auto-open when extras exist); user click sets boolean.
  const [advancedOpenOverride, setAdvancedOpenOverride] = useState<
    boolean | null
  >(null);
  const advancedOpen =
    advancedOpenOverride ?? (fileHasAdvanced || advancedSelectedCount > 0);

  const { primarySheets, advancedSheets } = useMemo(() => {
    const primary = LOGBOOK_PRIMARY_SHEET_KEYS.map((key) =>
      sheets.find((sheet) => sheet.key === key),
    ).filter((sheet): sheet is ImportSheetInfo => sheet != null);
    const advanced = LOGBOOK_ADVANCED_SHEET_KEYS.map((key) =>
      sheets.find((sheet) => sheet.key === key),
    ).filter((sheet): sheet is ImportSheetInfo => sheet != null);
    return { primarySheets: primary, advancedSheets: advanced };
  }, [sheets]);

  const showAdvancedSection = advancedSheets.some(
    (sheet) => sheet.status !== "missing" || advancedSelectedCount > 0,
  );

  const notice =
    advancedSelectedCount > 0 || !isLogbookOnlyImport(selectedSheets)
      ? copy.notices.logbookPrimary
      : copy.notices.contentDriven;

  const toggleSheet = (sheet: ImportSheetInfo) => {
    const key = sheet.key as ImportSheetKey;
    if (!isSheetSelectable(sheet)) return;
    if (key === "accounts" && accountsLocked) return;

    const selected = new Set(selectedSheets);
    if (selected.has(key)) {
      selected.delete(key);
    } else {
      selected.add(key);
    }
    onSelectionChange([...selected]);
  };

  return (
    <div className="space-y-4">
      <p className="captain-type-meta text-muted-foreground text-pretty">
        {notice}
      </p>

      <div className="space-y-2">
        <p className="captain-type-label text-muted-foreground">
          {copy.sheetMap.logbookImport}
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          {primarySheets.map((sheet) => (
            <SheetRow
              key={sheet.key}
              sheet={sheet}
              selectedSheets={selectedSheets}
              accountsLocked={accountsLocked}
              onToggle={toggleSheet}
            />
          ))}
        </div>
      </div>

      {showAdvancedSection ? (
        <div className="space-y-2">
          <button
            type="button"
            className="captain-touch captain-focus-ring flex w-full items-center justify-between rounded-lg border border-border/55 bg-card/20 px-3 py-2.5 text-left transition-colors duration-[var(--duration-captain-whisper)] hover:bg-card/40"
            aria-expanded={advancedOpen}
            onClick={() => setAdvancedOpenOverride(!advancedOpen)}
          >
            <span>
              <span className="font-medium">{copy.sheetMap.advancedTabs}</span>
              <span className="ml-2 captain-type-meta text-muted-foreground">
                {copy.sheetMap.advancedTabsHint}
              </span>
            </span>
            <span className="flex items-center gap-2 captain-type-meta text-muted-foreground">
              {advancedSelectedCount > 0 ? (
                <Badge variant="secondary" className="font-mono tabular-nums">
                  {copy.sheetMap.selectedCount(advancedSelectedCount)}
                </Badge>
              ) : null}
              <ChevronDown
                className={cn(
                  "size-4 shrink-0 transition-transform",
                  advancedOpen && "rotate-180",
                )}
                aria-hidden
              />
            </span>
          </button>

          {advancedOpen ? (
            <div className="grid gap-2 sm:grid-cols-2">
              {advancedSheets.map((sheet) => (
                <SheetRow
                  key={sheet.key}
                  sheet={sheet}
                  selectedSheets={selectedSheets}
                  accountsLocked={accountsLocked}
                  onToggle={toggleSheet}
                />
              ))}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
