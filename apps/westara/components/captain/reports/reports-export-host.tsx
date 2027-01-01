"use client";

/**
 * Host for report pages: CaptainPageShell with ⋯ options in header actions.
 * Child panels register CSV (and optional Add / Import) via
 * {@link useRegisterReportsExport} so filtered "export what you see" stays
 * next to table state.
 *
 * Registration uses useLayoutEffect so exportEnabled is correct before paint.
 * Until a panel registers, CSV stays disabled (handlers also no-op).
 */

import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { CaptainPageShell } from "@/components/captain/captain-page-shell";
import { HouseholdPersonFilterChip } from "@/components/captain/household/household-person-filter-chip";
import { ReportsExportMenu } from "@/components/captain/reports/reports-export-menu";
import { ReportsPageClient } from "@/components/captain/reports-page-client";
import { useReportsCopy } from "@/hooks/use-reports-copy";
import type { ReportsNavTabId } from "@/lib/captain/reports/reports-nav-shared";

export type ReportsExportRegistration = {
  testIdPrefix: string;
  /** Aria for the ⋯ menu trigger. */
  menuAria: string;
  /**
   * When false (empty report / no exportable rows), the CSV menu item is
   * disabled. Add / Import stay available when registered.
   */
  exportEnabled?: boolean;
  onExportCsv: () => void;
  /** Optional primary action (year-end “Add year”, etc.). */
  onAdd?: () => void;
  addLabel?: string;
  /** Optional import action (year-end upload history, etc.). */
  onImport?: () => void;
  importLabel?: string;
};

type RegisterFn = (next: ReportsExportRegistration | null) => void;

const ReportsExportRegisterContext = createContext<RegisterFn | null>(null);

export type ReportsExportHostProps = {
  eyebrow: string;
  title: string;
  description?: string;
  /** Longer note beside the title. The subline stays the short line. */
  infoTip?: string;
  /** Tab id for export menu test ids and empty-state defaults. */
  reportId: ReportsNavTabId;
  wide?: boolean;
  compact?: boolean;
  meta?: ReactNode;
  /** False hides the ⋯ menu (a tab with nothing to export). Default true. */
  exportMenu?: boolean;
  children: ReactNode;
};

export function ReportsExportHost({
  eyebrow,
  title,
  description,
  infoTip,
  reportId,
  wide = true,
  compact = true,
  meta,
  exportMenu = true,
  children,
}: ReportsExportHostProps) {
  const copy = useReportsCopy();
  const [registration, setRegistration] =
    useState<ReportsExportRegistration | null>(null);

  const register = useCallback<RegisterFn>((next) => {
    setRegistration(next);
  }, []);

  const hasPrimaryActions = Boolean(
    registration?.addLabel || registration?.importLabel,
  );
  // Until a panel registers, treat export as disabled so empty pages never
  // flash CSV as enabled (registration uses useLayoutEffect before paint).
  const exportEnabled =
    registration != null && registration.exportEnabled !== false;

  const actions = useMemo(
    () => (
      <ReportsExportMenu
        testIdPrefix={registration?.testIdPrefix ?? reportId}
        exportEnabled={exportEnabled}
        onExportCsv={() => {
          registration?.onExportCsv();
        }}
        onAdd={
          registration?.onAdd
            ? () => {
                registration.onAdd?.();
              }
            : undefined
        }
        onImport={
          registration?.onImport
            ? () => {
                registration.onImport?.();
              }
            : undefined
        }
        copy={{
          menuAria: registration?.menuAria ?? copy.common.optionsAria,
          actionsSection: hasPrimaryActions ? copy.common.actions : undefined,
          exportSection: copy.common.export,
          csv: copy.common.csv,
          addLabel: registration?.addLabel,
          importLabel: registration?.importLabel,
        }}
      />
    ),
    [copy.common, exportEnabled, hasPrimaryActions, registration, reportId],
  );

  return (
    <ReportsExportRegisterContext.Provider value={register}>
      <CaptainPageShell
        className="reports-phone-page"
        eyebrow={eyebrow}
        title={title}
        titleBadge={
          <Suspense fallback={null}>
            <HouseholdPersonFilterChip />
          </Suspense>
        }
        description={description}
        infoTip={infoTip}
        wide={wide}
        compact={compact}
        showDescription
        meta={meta}
        actions={exportMenu ? actions : undefined}
      >
        <ReportsPageClient>{children}</ReportsPageClient>
      </CaptainPageShell>
    </ReportsExportRegisterContext.Provider>
  );
}

/**
 * Register header ⋯ handlers from a report panel.
 * Always call (including empty states) so Add/Import stay wired; set
 * `exportEnabled: false` when there is nothing to export.
 */
export function useRegisterReportsExport(
  registration: ReportsExportRegistration,
): void {
  const register = useContext(ReportsExportRegisterContext);
  const regRef = useRef(registration);

  useEffect(() => {
    regRef.current = registration;
  });

  const testIdPrefix = registration.testIdPrefix;
  const menuAria = registration.menuAria;
  const exportEnabled = registration.exportEnabled !== false;
  const addLabel = registration.addLabel;
  const importLabel = registration.importLabel;
  const hasAdd = Boolean(registration.onAdd);
  const hasImport = Boolean(registration.onImport);

  // Layout effect so host sees exportEnabled before first paint (no enabled flash on empty).
  useLayoutEffect(() => {
    if (!register) return;
    register({
      testIdPrefix,
      menuAria,
      exportEnabled,
      addLabel,
      importLabel,
      onExportCsv: () => regRef.current.onExportCsv(),
      onAdd: hasAdd
        ? () => {
            regRef.current.onAdd?.();
          }
        : undefined,
      onImport: hasImport
        ? () => {
            regRef.current.onImport?.();
          }
        : undefined,
    });
    return () => register(null);
  }, [
    register,
    testIdPrefix,
    menuAria,
    exportEnabled,
    addLabel,
    importLabel,
    hasAdd,
    hasImport,
  ]);
}
