"use client";

/**
 * Shared reports overflow control — shell header / upper-right.
 * Icon-only ⋯ menu: optional Add / Import, then CSV | PDF report.
 * When `exportEnabled` is false (empty page / no rows), CSV + PDF are disabled.
 */

import { FileText, Loader2, type LucideIcon, Plus } from "lucide-react";

import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import {
  CaptainExportIcon,
  CaptainImportIcon,
} from "@/lib/captain/core/transfer-icons-shared";
import { cn } from "@/lib/utils";

export type ReportsExportMenuExtraItem = {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  testId?: string;
  icon?: LucideIcon;
  /** Visible only below `sm` (replaces header pills that hide on phones). */
  mobileOnly?: boolean;
};

export type ReportsExportMenuCopy = {
  /** Aria for the ⋯ options trigger. */
  menuAria: string;
  /** Optional section label for primary actions (add / import). */
  actionsSection?: string;
  /** Optional section label for export items. */
  exportSection?: string;
  /** Optional section label for extra items (bank follow-ups). */
  extraSection?: string;
  csv: string;
  pdfReport: string;
  pdfPreparing: string;
  /** Add-year (or similar) when onAdd is set. */
  addLabel?: string;
  /** Import action label when onImport is set. */
  importLabel?: string;
  /** Hover / aria while ⋯ is spinning (fetch or PDF). Idle stays menuAria. */
  busyTooltip?: string;
};

type ReportsExportMenuProps = {
  copy: ReportsExportMenuCopy;
  /** Prefix for data-testid: `${prefix}-export-menu` / `${prefix}-export-pdf`. */
  testIdPrefix: string;
  exportingPdf?: boolean;
  /** False when the report has no rows to export (empty state or empty filter). */
  exportEnabled?: boolean;
  onExportPdf: () => void;
  onExportCsv: () => void;
  /** Optional primary action (e.g. year-end “Add year”). */
  onAdd?: () => void;
  /** Optional import action (e.g. year-end upload history). */
  onImport?: () => void;
  /** Quiet page actions after Add / Import (e.g. list vs by owner). */
  actionItems?: readonly ReportsExportMenuExtraItem[];
  /** Quiet follow-ups (sync / connect another bank) — never a second gold CTA. */
  extraItems?: readonly ReportsExportMenuExtraItem[];
  /**
   * In-flight work that is not PDF export (Open Banking fetch).
   * Spins the ⋯ trigger; does not flip the PDF row to “Preparing…”.
   */
  busy?: boolean;
  className?: string;
  triggerClassName?: string;
};

export function ReportsExportMenu({
  copy,
  testIdPrefix,
  exportingPdf = false,
  exportEnabled = true,
  onExportPdf,
  onExportCsv,
  onAdd,
  onImport,
  actionItems,
  extraItems,
  busy = false,
  className,
  triggerClassName,
}: ReportsExportMenuProps) {
  const triggerBusy = exportingPdf || busy;
  const canExport = exportEnabled && !triggerBusy;
  const hasAdd = Boolean(onAdd && copy.addLabel);
  const hasImport = Boolean(onImport && copy.importLabel);
  const actions = actionItems?.filter((item) => item.label.trim()) ?? [];
  const hasPrimary = hasAdd || hasImport || actions.length > 0;
  const extras = extraItems?.filter((item) => item.label.trim()) ?? [];
  const hasExtras = extras.length > 0;
  const extrasMobileOnly =
    hasExtras && extras.every((item) => item.mobileOnly === true);
  const busyTooltip = copy.busyTooltip?.trim() || null;
  const triggerAria = triggerBusy && busyTooltip ? busyTooltip : copy.menuAria;

  const trigger = (
    <DropdownMenuTrigger
      type="button"
      aria-label={triggerAria}
      aria-busy={triggerBusy}
      data-testid={`${testIdPrefix}-export-menu`}
      disabled={triggerBusy}
      render={
        <CaptainGhostOverflowButton
          busy={triggerBusy}
          className={triggerClassName}
        />
      }
    />
  );

  return (
    <div className={cn("flex shrink-0 items-center", className)}>
      <DropdownMenu>
        {triggerBusy && busyTooltip ? (
          <Tooltip>
            <TooltipTrigger render={<span className="inline-flex" />}>
              {trigger}
            </TooltipTrigger>
            <TooltipContent side="bottom" align="end" hideArrow>
              {busyTooltip}
            </TooltipContent>
          </Tooltip>
        ) : (
          trigger
        )}
        <DropdownMenuContent
          align="end"
          className="min-w-[12.5rem] max-w-[min(18rem,calc(100vw-1.5rem))]"
        >
          {hasPrimary ? (
            <>
              <DropdownMenuGroup>
                {copy.actionsSection ? (
                  <DropdownMenuLabel>{copy.actionsSection}</DropdownMenuLabel>
                ) : null}
                {hasAdd ? (
                  <DropdownMenuItem
                    disabled={triggerBusy}
                    onClick={onAdd}
                    data-testid={`${testIdPrefix}-add`}
                    className="items-start gap-2 py-2"
                  >
                    <Plus
                      className="mt-0.5 size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                      {copy.addLabel}
                    </span>
                  </DropdownMenuItem>
                ) : null}
                {hasImport ? (
                  <DropdownMenuItem
                    disabled={triggerBusy}
                    onClick={onImport}
                    data-testid={`${testIdPrefix}-import`}
                    className="items-start gap-2 py-2"
                  >
                    <CaptainImportIcon
                      className="mt-0.5 size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                    <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                      {copy.importLabel}
                    </span>
                  </DropdownMenuItem>
                ) : null}
                {actions.map((item) => (
                  <ReportsExportMenuRow
                    key={item.testId ?? item.label}
                    item={item}
                    disabled={triggerBusy || item.disabled}
                  />
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator />
            </>
          ) : null}
          {hasExtras ? (
            <>
              <DropdownMenuGroup
                className={extrasMobileOnly ? "sm:hidden" : undefined}
              >
                {copy.extraSection ? (
                  <DropdownMenuLabel>{copy.extraSection}</DropdownMenuLabel>
                ) : null}
                {extras.map((item) => (
                  <ReportsExportMenuRow
                    key={item.testId ?? item.label}
                    item={item}
                    disabled={triggerBusy || item.disabled}
                  />
                ))}
              </DropdownMenuGroup>
              <DropdownMenuSeparator
                className={extrasMobileOnly ? "sm:hidden" : undefined}
              />
            </>
          ) : null}
          <DropdownMenuGroup>
            {copy.exportSection ? (
              <DropdownMenuLabel>{copy.exportSection}</DropdownMenuLabel>
            ) : null}
            <DropdownMenuItem
              disabled={!canExport}
              onClick={onExportCsv}
              data-testid={`${testIdPrefix}-export-csv`}
              className="items-start gap-2 py-2"
            >
              <CaptainExportIcon
                className="mt-0.5 size-3.5 shrink-0 opacity-70"
                aria-hidden
              />
              <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                {copy.csv}
              </span>
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!canExport}
              onClick={onExportPdf}
              data-testid={`${testIdPrefix}-export-pdf`}
              className="items-start gap-2 py-2"
            >
              {exportingPdf ? (
                <Loader2
                  className="mt-0.5 size-3.5 shrink-0 animate-spin"
                  aria-hidden
                />
              ) : (
                <FileText
                  className="mt-0.5 size-3.5 shrink-0 opacity-70"
                  aria-hidden
                />
              )}
              <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                {exportingPdf ? copy.pdfPreparing : copy.pdfReport}
              </span>
            </DropdownMenuItem>
          </DropdownMenuGroup>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

function ReportsExportMenuRow({
  item,
  disabled,
}: {
  item: ReportsExportMenuExtraItem;
  disabled?: boolean;
}) {
  const Icon = item.icon;
  return (
    <DropdownMenuItem
      disabled={disabled}
      onClick={item.onClick}
      data-testid={item.testId}
      className={cn("items-start gap-2 py-2", item.mobileOnly && "sm:hidden")}
    >
      {Icon ? (
        <Icon className="mt-0.5 size-3.5 shrink-0 opacity-70" aria-hidden />
      ) : null}
      <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
        {item.label}
      </span>
    </DropdownMenuItem>
  );
}
