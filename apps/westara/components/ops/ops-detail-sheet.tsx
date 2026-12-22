"use client";

import { Loader2 } from "lucide-react";
import { type KeyboardEvent, type ReactNode, useCallback, useRef } from "react";

import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import { useIsMobile } from "@/hooks/use-mobile";
import { resolveOpsTabKeyboardIndex } from "@/lib/ops/ops-detail-tabs-shared";
import { cn } from "@/lib/utils";

type OpsSheetSize = "md" | "lg" | "xl";

type OpsDetailSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  tabs?: ReactNode;
  footer?: ReactNode;
  className?: string;
  contentClassName?: string;
  size?: OpsSheetSize;
  loading?: boolean;
  /** Phone: the sheet fills the viewport. Desktop stays a right rail. */
  mobileFullBleed?: boolean;
};

/** Ops-styled sheet — bottom on mobile, right rail on desktop, scroll-contained body. */
export function OpsDetailSheet({
  open,
  onOpenChange,
  title,
  description,
  children,
  tabs,
  footer,
  className,
  contentClassName,
  size = "lg",
  loading,
  mobileFullBleed = false,
}: OpsDetailSheetProps) {
  const isMobile = useIsMobile();
  const fullBleed = isMobile && mobileFullBleed;
  const shouldCapHeight = isMobile && !fullBleed; // desktop right panels reach full browser bottom; mobile uses the limited bottom sheet treatment

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isMobile ? "bottom" : "right"}
        dismiss={isMobile ? "drag" : "overlay"}
        overlayClassName="ops-sheet-overlay"
        data-ops-size={size}
        className={cn(
          "ops-sheet captain-sheet flex flex-col gap-0 overflow-hidden p-0",
          shouldCapHeight && "max-h-[min(92dvh,720px)]",
          fullBleed && "h-[100dvh] max-h-[100dvh] rounded-none",
          className,
        )}
      >
        <SheetHeader className="ops-sheet-header shrink-0 space-y-1 border-b border-[var(--ops-border)] px-5 py-4 pr-12">
          <SheetTitle className="text-base">{title}</SheetTitle>
          {description ? (
            <SheetDescription className="text-sm">
              {description}
            </SheetDescription>
          ) : null}
        </SheetHeader>

        {tabs ? (
          <div className="ops-sheet-tabs shrink-0 border-b border-[var(--ops-border)] px-5">
            {tabs}
          </div>
        ) : null}

        <div
          className={cn(
            "ops-sheet-body min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-4",
            contentClassName,
          )}
        >
          {loading ? <OpsSheetLoading /> : children}
        </div>

        {footer ? (
          <div className="ops-sheet-footer shrink-0 border-t border-[var(--ops-border)] px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))]">
            {footer}
          </div>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}

export function OpsSheetLoading() {
  return (
    <div
      className="space-y-4"
      role="status"
      aria-busy="true"
      aria-label="Loading"
    >
      <div className="space-y-2">
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-4 w-full max-w-xs" />
      </div>
      <div className="space-y-2 border-t border-[var(--ops-border)] pt-4">
        <Skeleton className="h-3 w-16" />
        <Skeleton className="h-4 w-2/3" />
      </div>
      <div className="space-y-2 border-t border-[var(--ops-border)] pt-4">
        <Skeleton className="h-3 w-24" />
        <Skeleton className="h-4 w-1/2" />
      </div>
    </div>
  );
}

export function OpsSheetError({ message }: { message: string }) {
  return (
    <p className="rounded-md border border-[var(--ops-destructive)]/30 bg-[var(--ops-destructive)]/10 px-3 py-2 text-sm text-[var(--ops-destructive)]">
      {message}
    </p>
  );
}

export function OpsSheetEmpty({ message }: { message: string }) {
  return <OpsEmptyState message={message} compact />;
}

export function OpsSheetSummary({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)] p-4 text-sm",
        className,
      )}
    >
      {children}
    </div>
  );
}

export function OpsSheetMetaList({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <dl className={cn("ops-sheet-meta space-y-0", className)}>{children}</dl>
  );
}

export function OpsSheetMetaItem({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  return (
    <div className="py-3 first:pt-0 last:pb-0">
      <dt className="text-sm text-[var(--ops-muted)]">{label}</dt>
      <dd className="mt-1 text-sm text-[var(--ops-fg)]">{children}</dd>
      {hint ? (
        <p className="mt-1 text-sm leading-relaxed text-[var(--ops-muted)]">
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function OpsSheetCodeBlock({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <pre
      className={cn(
        "max-h-[min(40vh,320px)] overflow-auto rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] p-3 font-mono text-[11px] leading-relaxed text-[var(--ops-fg)]",
        className,
      )}
    >
      {children}
    </pre>
  );
}

export function OpsSheetActions({
  cancelLabel = "Cancel",
  onCancel,
  confirmLabel,
  onConfirm,
  confirmVariant = "default",
  confirmDisabled,
  busy,
}: {
  cancelLabel?: string;
  onCancel: () => void;
  confirmLabel: string;
  onConfirm: () => void;
  confirmVariant?: "default" | "destructive";
  confirmDisabled?: boolean;
  busy?: boolean;
}) {
  return (
    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
      <Button
        type="button"
        variant="outline"
        className="ops-sheet-btn-outline min-h-10"
        disabled={busy}
        onClick={onCancel}
      >
        {cancelLabel}
      </Button>
      <Button
        type="button"
        className={cn(
          "min-h-10 gap-1.5",
          confirmVariant === "destructive"
            ? "ops-sheet-btn-destructive"
            : "ops-sheet-btn-primary",
        )}
        disabled={busy || confirmDisabled}
        aria-busy={busy}
        onClick={onConfirm}
      >
        {busy ? <Loader2 className="size-4 ops-spin" aria-hidden /> : null}
        {confirmLabel}
      </Button>
    </div>
  );
}

type OpsConfirmSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  summary: ReactNode;
  confirmLabel: string;
  onConfirm: () => void;
  confirmVariant?: "default" | "destructive";
  confirmDisabled?: boolean;
  busy?: boolean;
  size?: OpsSheetSize;
};

export function OpsConfirmSheet({
  open,
  onOpenChange,
  title,
  description,
  summary,
  confirmLabel,
  onConfirm,
  confirmVariant = "destructive",
  confirmDisabled,
  busy,
  size = "md",
}: OpsConfirmSheetProps) {
  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      size={size}
      footer={
        <OpsSheetActions
          onCancel={() => onOpenChange(false)}
          confirmLabel={confirmLabel}
          onConfirm={onConfirm}
          confirmVariant={confirmVariant}
          confirmDisabled={confirmDisabled}
          busy={busy}
        />
      }
    >
      {summary}
    </OpsDetailSheet>
  );
}

type OpsDetailTab = {
  id: string;
  label: string;
};

type OpsDetailTabsProps = {
  tabs: readonly OpsDetailTab[];
  activeTab: string;
  onTabChange: (id: string) => void;
  "aria-label": string;
};

/**
 * Page sections. Same underline as the household file.
 * Unknown ids are ignored so callers can keep a typed setter.
 */
export function OpsPageTabs<T extends string>({
  tabs,
  activeTab,
  onTabChange,
  "aria-label": ariaLabel,
}: {
  tabs: readonly { id: T; label: string }[];
  activeTab: T;
  onTabChange: (id: T) => void;
  "aria-label": string;
}) {
  return (
    <OpsDetailTabs
      tabs={tabs}
      activeTab={activeTab}
      onTabChange={(id) => {
        const match = tabs.find((tab) => tab.id === id);
        if (match) onTabChange(match.id);
      }}
      aria-label={ariaLabel}
    />
  );
}

export function OpsDetailTabs({
  tabs,
  activeTab,
  onTabChange,
  "aria-label": ariaLabel,
}: OpsDetailTabsProps) {
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([]);

  const focusTab = useCallback(
    (index: number) => {
      const tab = tabs[index];
      if (!tab) return;
      tabRefs.current[index]?.focus();
      onTabChange(tab.id);
    },
    [tabs, onTabChange],
  );

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const currentIndex = tabs.findIndex((tab) => tab.id === activeTab);
    const nextIndex = resolveOpsTabKeyboardIndex(
      event.key,
      currentIndex,
      tabs.length,
    );
    if (nextIndex === null) return;

    event.preventDefault();
    focusTab(nextIndex);
  }

  return (
    <div
      role="tablist"
      aria-label={ariaLabel}
      className="flex touch-pan-x gap-0 overflow-x-auto overscroll-x-contain py-0 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      onKeyDown={handleKeyDown}
    >
      {tabs.map((tab, index) => {
        const active = activeTab === tab.id;
        return (
          <button
            key={tab.id}
            ref={(node) => {
              tabRefs.current[index] = node;
            }}
            id={`tab-${tab.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls={`${tab.id}-tabpanel`}
            tabIndex={active ? 0 : -1}
            className={cn(
              "captain-focus-ring relative min-h-11 shrink-0 px-3 text-sm font-medium transition-colors duration-captain-whisper ease-captain-calm",
              active
                ? "text-[var(--ops-fg)] after:absolute after:inset-x-2 after:bottom-0 after:h-0.5 after:rounded-full after:bg-[var(--ops-accent)]"
                : "text-[var(--ops-muted)] hover:text-[var(--ops-fg)]",
            )}
            onClick={() => onTabChange(tab.id)}
          >
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}

export function OpsDetailTabPanel({
  id,
  labelledBy,
  children,
  className,
  active = true,
}: {
  id: string;
  labelledBy: string;
  children: ReactNode;
  className?: string;
  active?: boolean;
}) {
  return (
    <div
      role="tabpanel"
      id={`${id}-tabpanel`}
      aria-labelledby={labelledBy}
      hidden={!active}
      className={className}
    >
      {children}
    </div>
  );
}
