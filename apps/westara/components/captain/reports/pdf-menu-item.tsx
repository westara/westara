"use client";

import { FileDown, Loader2 } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { type ReactNode, useEffect, useRef, useState } from "react";

import { ReportsPlanNote } from "@/components/captain/reports/reports-plan-note";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { useReportsAccess } from "@/providers/captain-reports-access";

/**
 * The kebab trigger is disabled while a PDF is prepared, which drops focus to
 * `body`. Attach the returned ref to the trigger: when `busy` ends and focus
 * was lost, it goes back to the trigger.
 */
export function useRestoreFocusAfterBusy<T extends HTMLElement>(busy: boolean) {
  const triggerRef = useRef<T | null>(null);
  const wasBusy = useRef(false);

  useEffect(() => {
    if (busy) {
      wasBusy.current = true;
      return;
    }
    if (!wasBusy.current) return;
    wasBusy.current = false;
    const active = document.activeElement;
    if (!active || active === document.body) triggerRef.current?.focus();
  }, [busy]);

  return triggerRef;
}

type PdfMenuEntryProps = {
  onExport: () => void;
  busy?: boolean;
  disabled?: boolean;
  /** Idle label, for example "Download PDF". */
  label: string;
  /** Shown while the PDF is prepared. Defaults to the shared hub label. */
  busyLabel?: string;
  testId: string;
  className?: string;
};

function PdfPlanNoteBlock({
  testId,
  inMenu = false,
}: {
  testId: string;
  /** Inside a role="menu": the upgrade link must be a real menu item. */
  inMenu?: boolean;
}) {
  return (
    <div
      className="mt-1 border-t border-border/60 px-2 py-2"
      data-testid={`${testId}-plan-note`}
    >
      <ReportsPlanNote
        cta={
          inMenu
            ? ({ href, label }) => (
                <DropdownMenuItem
                  render={<Link href={href} />}
                  className="captain-touch min-h-10 justify-center border border-border/60 px-4 font-medium"
                  data-testid="reports-plan-note-cta"
                >
                  {label}
                </DropdownMenuItem>
              )
            : undefined
        }
      />
    </div>
  );
}

/**
 * PDF row of a page kebab (dropdown). Without reports in the plan it does not
 * export: it opens the plan note inline and keeps the menu open.
 */
export function PdfMenuItem({
  onExport,
  busy = false,
  disabled = false,
  label,
  busyLabel,
  testId,
  className,
  icon,
}: PdfMenuEntryProps & { icon?: ReactNode }) {
  const t = useTranslations("reports.hub");
  const allowed = useReportsAccess();
  const [noteOpen, setNoteOpen] = useState(false);
  const shownLabel = busy ? (busyLabel ?? t("preparing")) : label;
  const face =
    icon ??
    (busy ? (
      <Loader2
        className="size-3.5 shrink-0 animate-spin opacity-70 motion-reduce:animate-none"
        aria-hidden
      />
    ) : (
      <FileDown className="size-3.5 shrink-0 opacity-70" aria-hidden />
    ));

  return (
    <>
      <DropdownMenuItem
        disabled={(allowed && disabled) || busy}
        closeOnClick={allowed}
        onClick={allowed ? onExport : () => setNoteOpen((open) => !open)}
        data-testid={testId}
        aria-busy={busy || undefined}
        aria-expanded={allowed ? undefined : noteOpen}
        className={cn("gap-2", className)}
      >
        {face}
        <span className="min-w-0 flex-1 whitespace-normal text-left leading-snug">
          {shownLabel}
        </span>
      </DropdownMenuItem>
      {!allowed && noteOpen ? (
        <PdfPlanNoteBlock testId={testId} inMenu />
      ) : null}
    </>
  );
}

/**
 * PDF row of a popover menu (button rows). Same plan gating as
 * `PdfMenuItem`: Free sees the plan note inline instead of an export.
 */
export function PdfPopoverRow({
  onExport,
  busy = false,
  disabled = false,
  label,
  busyLabel,
  testId,
  className,
  onDone,
}: PdfMenuEntryProps & { onDone?: () => void }) {
  const t = useTranslations("reports.hub");
  const allowed = useReportsAccess();
  const [noteOpen, setNoteOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        disabled={(allowed && disabled) || busy}
        data-testid={testId}
        aria-busy={busy || undefined}
        aria-expanded={allowed ? undefined : noteOpen}
        className={className}
        onClick={() => {
          if (allowed) {
            onExport();
            onDone?.();
          } else {
            setNoteOpen((open) => !open);
          }
        }}
      >
        {busy ? (
          <Loader2
            className="size-4 shrink-0 animate-spin opacity-70 motion-reduce:animate-none"
            aria-hidden
          />
        ) : (
          <FileDown className="size-4 shrink-0 opacity-70" aria-hidden />
        )}
        <span>{busy ? (busyLabel ?? t("preparing")) : label}</span>
      </button>
      {!allowed && noteOpen ? <PdfPlanNoteBlock testId={testId} /> : null}
    </>
  );
}
