"use client";

import {
  FileSpreadsheet,
  Loader2,
  type LucideIcon,
  Upload,
} from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Primary CTA on import drop surfaces — always `variant="gold"`. */
const DROPZONE_PRIMARY_BTN =
  "captain-focus-ring captain-touch h-11 min-h-11 w-full gap-2 px-4 font-cta sm:h-10 sm:min-h-10";

export type CaptainImportDropzoneProps = {
  /** Visible H2-level title inside the drop surface. */
  title: string;
  /** One calm subtitle under the title (no format list). */
  subtitle: string;
  /** Single format / limit line under the primary action. */
  formatLine: string;
  chooseLabel: string;
  busyLabel?: string;
  busy?: boolean;
  dragOver?: boolean;
  /** Region / dropzone accessible name. */
  "aria-label": string;
  /** Optional id of the subtitle for aria-describedby. */
  subtitleId?: string;
  icon?: LucideIcon;
  /** Secondary control under the gold CTA (paste, quiet link). */
  secondaryAction?: ReactNode;
  /** Content below the drop surface (last import, format guide links). */
  footer?: ReactNode;
  onChooseFile: () => void;
  onDragOver: (event: React.DragEvent) => void;
  onDragLeave: () => void;
  onDrop: (event: React.DragEvent) => void;
  className?: string;
};

/**
 * Shared calm import drop surface for portfolio + bank statement flows.
 * Hierarchy: icon → title → subtitle → gold CTA → optional secondary → one format line.
 */
export function CaptainImportDropzone({
  title,
  subtitle,
  formatLine,
  chooseLabel,
  busyLabel,
  busy = false,
  dragOver = false,
  "aria-label": ariaLabel,
  subtitleId,
  icon: Icon = FileSpreadsheet,
  secondaryAction,
  footer,
  onChooseFile,
  onDragOver,
  onDragLeave,
  onDrop,
  className,
}: CaptainImportDropzoneProps) {
  return (
    <div className={cn("space-y-3", className)}>
      <section
        aria-label={ariaLabel}
        aria-describedby={subtitleId}
        aria-busy={busy || undefined}
        className={cn(
          "rounded-xl border border-dashed border-border/60 bg-card/25 px-4 py-8 text-center transition-[border-color,background-color] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)] sm:px-6 sm:py-10",
          dragOver &&
            "border-[var(--captain-gold)]/50 bg-[var(--captain-gold)]/[0.06]",
          busy && "pointer-events-none opacity-80",
        )}
        onDragOver={(event) => {
          event.preventDefault();
          onDragOver(event);
        }}
        onDragLeave={onDragLeave}
        onDrop={(event) => {
          event.preventDefault();
          onDrop(event);
        }}
      >
        <div
          className={cn(
            "mx-auto mb-4 flex size-12 items-center justify-center rounded-2xl border transition-colors duration-[var(--duration-captain-whisper)]",
            dragOver || busy
              ? "border-[var(--captain-gold)]/40 bg-[var(--captain-gold)]/10 text-[var(--captain-gold-dim)]"
              : "border-border/50 bg-muted/20 text-muted-foreground",
          )}
          aria-hidden
        >
          {busy ? (
            <Loader2
              className="size-5 animate-spin text-[var(--captain-gold)] motion-reduce:animate-none"
              aria-hidden
            />
          ) : (
            <Icon className="size-5" strokeWidth={1.5} />
          )}
        </div>

        <h2 className="text-base font-semibold tracking-tight text-foreground text-pretty sm:text-lg">
          {busy && busyLabel ? busyLabel : title}
        </h2>
        <p
          id={subtitleId}
          className="mx-auto mt-1.5 max-w-sm captain-type-meta text-muted-foreground text-pretty"
        >
          {subtitle}
        </p>

        <div className="mx-auto mt-5 flex w-full max-w-xs flex-col items-stretch gap-3">
          <Button
            type="button"
            variant="gold"
            className={cn(DROPZONE_PRIMARY_BTN)}
            onClick={onChooseFile}
            disabled={busy}
            aria-busy={busy}
          >
            <Upload className="size-4" aria-hidden />
            {busy && busyLabel ? busyLabel : chooseLabel}
          </Button>
          {secondaryAction}
        </div>

        <p className="mt-4 captain-type-meta text-muted-foreground/90">
          {formatLine}
        </p>
      </section>

      {footer}
    </div>
  );
}
