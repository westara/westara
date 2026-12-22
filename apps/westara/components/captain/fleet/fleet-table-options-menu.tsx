"use client";

import { Columns3, Loader2, Plus } from "lucide-react";
import { CaptainGhostOverflowButton } from "@/components/captain/captain-ghost-overflow-button";
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useFleetCopy } from "@/hooks/use-fleet-copy";
import {
  useFleetColumnPreset,
  usePnlVisualBarsEnabled,
} from "@/hooks/use-session-preferences";
import { CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS } from "@/lib/captain/core/toolbar-ui-shared";
import { CaptainExportIcon } from "@/lib/captain/core/transfer-icons-shared";
import { FLEET_COLUMN_PRESET_KEYS } from "@/lib/captain/fleet/fleet-table-shared";
import { cn } from "@/lib/utils";

type FleetColumnPresetMenuProps = {
  className?: string;
};

/** Visible column preset control — separate from overflow actions. */
export function FleetColumnPresetMenu({
  className,
}: FleetColumnPresetMenuProps) {
  const fleetCopy = useFleetCopy();
  const [columnPreset, setColumnPreset] = useFleetColumnPreset();

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        className={cn(CAPTAIN_TOOLBAR_ICON_TRIGGER_CLASS, className)}
        aria-label={fleetCopy.toolbar.columnPresetAria}
        title={fleetCopy.presetLabel(columnPreset)}
      >
        <Columns3 className="size-4" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="min-w-[11rem]">
        <DropdownMenuGroup>
          <DropdownMenuLabel>{fleetCopy.toolbar.columnsMenu}</DropdownMenuLabel>
          {FLEET_COLUMN_PRESET_KEYS.map((preset) => (
            <DropdownMenuItem
              key={preset}
              onClick={() => setColumnPreset(preset)}
              className={cn(
                columnPreset === preset && "bg-[var(--captain-gold)]/10",
              )}
            >
              {fleetCopy.presetLabel(preset)}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

type FleetTableOverflowMenuProps = {
  onExportCsv?: () => void;
  onExportPdf?: () => void;
  /** Rare path — navigate to logbook create (import remains primary). */
  onLogTradeManually?: () => void;
  exportingPdf?: boolean;
  className?: string;
};

/** Display prefs + CSV/PDF export + subtle manual log (page header stays Insights-only). */
export function FleetTableOverflowMenu({
  onExportCsv,
  onExportPdf,
  onLogTradeManually,
  exportingPdf = false,
  className,
}: FleetTableOverflowMenuProps) {
  const fleetCopy = useFleetCopy();
  const [pnlBarsEnabled, setPnlBarsEnabled] = usePnlVisualBarsEnabled();
  const hasExport = Boolean(onExportCsv || onExportPdf);
  const busy = exportingPdf;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        className={className}
        aria-label={fleetCopy.toolbar.tableOptionsAria}
        data-testid="fleet-table-options-menu"
        disabled={busy}
        render={<CaptainGhostOverflowButton busy={busy} />}
      />
      <DropdownMenuContent
        align="end"
        className="min-w-[12.5rem] max-w-[min(18rem,calc(100vw-1.5rem))]"
      >
        <DropdownMenuGroup>
          <DropdownMenuLabel>{fleetCopy.toolbar.displayMenu}</DropdownMenuLabel>
          <DropdownMenuCheckboxItem
            checked={pnlBarsEnabled}
            onCheckedChange={(checked) => setPnlBarsEnabled(checked === true)}
            disabled={busy}
          >
            {fleetCopy.toolbar.pnlVisualBars}
          </DropdownMenuCheckboxItem>
        </DropdownMenuGroup>
        {onLogTradeManually ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                {fleetCopy.toolbar.enterMenu}
              </DropdownMenuLabel>
              <DropdownMenuItem
                disabled={busy}
                onClick={onLogTradeManually}
                data-testid="fleet-log-trade-manually"
                className="items-start gap-2 py-2"
              >
                <Plus
                  className="mt-0.5 size-3.5 shrink-0 opacity-70"
                  aria-hidden
                />
                <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                  {fleetCopy.toolbar.logTradeManually}
                </span>
              </DropdownMenuItem>
            </DropdownMenuGroup>
          </>
        ) : null}
        {hasExport ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuGroup>
              <DropdownMenuLabel>
                {fleetCopy.toolbar.downloadMenu}
              </DropdownMenuLabel>
              {onExportCsv ? (
                <DropdownMenuItem
                  disabled={busy}
                  onClick={onExportCsv}
                  data-testid="fleet-export-csv"
                  className="items-start gap-2 py-2"
                >
                  <CaptainExportIcon
                    className="mt-0.5 size-3.5 shrink-0 opacity-70"
                    aria-hidden
                  />
                  <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                    {fleetCopy.export.csv}
                  </span>
                </DropdownMenuItem>
              ) : null}
              {onExportPdf ? (
                <DropdownMenuItem
                  disabled={busy}
                  onClick={onExportPdf}
                  data-testid="fleet-export-pdf"
                  className="items-start gap-2 py-2"
                >
                  {busy ? (
                    <Loader2
                      className="mt-0.5 size-3.5 shrink-0 animate-spin"
                      aria-hidden
                    />
                  ) : (
                    <CaptainExportIcon
                      className="mt-0.5 size-3.5 shrink-0 opacity-70"
                      aria-hidden
                    />
                  )}
                  <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
                    {busy
                      ? fleetCopy.export.pdfPreparing
                      : fleetCopy.export.pdfReport}
                  </span>
                </DropdownMenuItem>
              ) : null}
            </DropdownMenuGroup>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

/** @deprecated Use FleetColumnPresetMenu + FleetTableOverflowMenu */
export function FleetTableOptionsMenu({
  className,
  onExportCsv,
  onExportPdf,
  exportingPdf,
}: FleetTableOverflowMenuProps) {
  return (
    <>
      <FleetColumnPresetMenu className={className} />
      <FleetTableOverflowMenu
        onExportCsv={onExportCsv}
        onExportPdf={onExportPdf}
        exportingPdf={exportingPdf}
      />
    </>
  );
}
