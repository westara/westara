"use client";

import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type PreviewCardRow = {
  label: string;
  value: ReactNode;
  emphasize?: boolean;
  /** Stable string for enter animation when the value updates. */
  changeKey?: string;
};

type PreviewCardProps = {
  variant?: "default" | "impact";
  title?: string;
  subtitle?: string;
  headerAction?: ReactNode;
  hero?: ReactNode;
  rows: PreviewCardRow[];
  totalRows?: PreviewCardRow[];
  footer?: ReactNode;
  footerVariant?: "default" | "warning";
  className?: string;
  floating?: boolean;
};

function previewValue(row: PreviewCardRow, animate: boolean) {
  return animate && row.changeKey != null ? (
    <span key={row.changeKey} className="captain-preview-value-enter">
      {row.value}
    </span>
  ) : (
    row.value
  );
}

function PreviewRow({
  row,
  animate,
  totals,
}: {
  row: PreviewCardRow;
  animate: boolean;
  totals?: boolean;
}) {
  return (
    <div className="flex items-baseline justify-between gap-2 text-xs">
      <dt
        className="min-w-0 shrink leading-snug text-pretty text-muted-foreground"
        title={row.label}
      >
        {row.label}
      </dt>
      <dd
        className={cn(
          "min-w-0 text-right font-mono tabular-nums",
          totals || row.emphasize
            ? "text-sm font-semibold text-foreground"
            : "text-foreground/90",
        )}
      >
        {previewValue(row, animate)}
      </dd>
    </div>
  );
}

function PreviewGridRow({
  row,
  animate,
  emphasize,
}: {
  row: PreviewCardRow;
  animate: boolean;
  emphasize?: boolean;
}) {
  const strong = emphasize || row.emphasize;

  return (
    <>
      <dt
        className="captain-preview-grid-label leading-snug text-pretty"
        title={row.label}
      >
        {row.label}
      </dt>
      <dd
        className={cn(
          "captain-preview-grid-value",
          strong && "captain-preview-grid-value--emphasize",
        )}
      >
        {previewValue(row, animate)}
      </dd>
    </>
  );
}

export function PreviewCard({
  variant = "default",
  title = "Preview",
  subtitle,
  headerAction,
  hero,
  rows,
  totalRows,
  footer,
  footerVariant = "default",
  className,
  floating = true,
}: PreviewCardProps) {
  const isImpact = variant === "impact";
  const animate = isImpact;

  return (
    <aside
      className={cn(
        "captain-preview-card",
        isImpact ? "captain-preview-card--impact space-y-3.5" : "space-y-3",
        floating && !isImpact && "shadow-[var(--shadow-elevated)]",
        className,
      )}
      aria-label={title}
    >
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-2">
          <div className="min-w-0 space-y-0.5">
            <p className="captain-type-label min-w-0 break-words text-[var(--captain-gold-dim)]">
              {title}
            </p>
            {subtitle ? (
              <p className="captain-type-meta text-muted-foreground">
                {subtitle}
              </p>
            ) : null}
          </div>
          {headerAction ? (
            <div className="shrink-0 pt-0.5">{headerAction}</div>
          ) : null}
        </div>
        {hero ? (
          <div className="captain-preview-hero" aria-live="polite">
            {hero}
          </div>
        ) : null}
      </div>

      {isImpact && (hero || rows.length > 0) ? (
        <div className="h-px bg-border/30" role="presentation" aria-hidden />
      ) : null}

      {isImpact && (rows.length > 0 || (totalRows?.length ?? 0) > 0) ? (
        <dl className="captain-preview-grid" aria-live="polite">
          {rows.map((row) => (
            <PreviewGridRow key={row.label} row={row} animate={animate} />
          ))}
          {totalRows && totalRows.length > 0 ? (
            <>
              <div
                className="captain-preview-grid-divider"
                role="presentation"
                aria-hidden
              />
              {totalRows.map((row) => (
                <PreviewGridRow
                  key={row.label}
                  row={row}
                  animate={animate}
                  emphasize={row.emphasize ?? true}
                />
              ))}
            </>
          ) : null}
        </dl>
      ) : null}

      {!isImpact && rows.length > 0 ? (
        <dl className="space-y-2.5">
          {rows.map((row) => (
            <PreviewRow key={row.label} row={row} animate={animate} />
          ))}
        </dl>
      ) : null}

      {!isImpact && totalRows && totalRows.length > 0 ? (
        <div className="captain-preview-totals">
          <p className="captain-type-label mb-2.5 text-muted-foreground">
            Totals
          </p>
          <dl className="space-y-2.5">
            {totalRows.map((row) => (
              <PreviewRow key={row.label} row={row} animate={animate} totals />
            ))}
          </dl>
        </div>
      ) : null}

      {footer ? (
        <div
          className={cn(
            "captain-type-meta border-t pt-3",
            footerVariant === "warning"
              ? "captain-preview-footer-warning"
              : "border-border/50 text-muted-foreground",
          )}
        >
          {footer}
        </div>
      ) : null}
    </aside>
  );
}
