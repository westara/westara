"use client";

import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import {
  CaptainStatusDot,
  CaptainStatusPill,
} from "@/components/captain/status-pill";
import type { CaptainStatusTone } from "@/lib/captain/core/status-pill-shared";
import {
  INTEGRATION_CATEGORIES,
  type IntegrationAccent,
  type IntegrationCategoryId,
  type IntegrationSoonSlot,
} from "@/lib/captain/integrations/integrations-catalog";
import { cn } from "@/lib/utils";

export type IntegrationConnectionStatus =
  | "connected"
  | "setup"
  | "idle"
  | "soon";

function integrationStatusTone(
  status: IntegrationConnectionStatus,
): CaptainStatusTone {
  switch (status) {
    case "connected":
      return "ok";
    case "setup":
      return "warn";
    case "soon":
      return "muted";
    default:
      return "idle";
  }
}

const STATUS_ANCHOR: Record<string, IntegrationCategoryId> = {
  xai: "intelligence",
  "market-data": "market-data",
  brokers: "brokers",
};

export function IntegrationStatusDot({
  status,
  className,
}: {
  status: IntegrationConnectionStatus;
  className?: string;
}) {
  return (
    <CaptainStatusDot
      tone={integrationStatusTone(status)}
      className={className}
    />
  );
}

/**
 * @deprecated Prefer IntegrationStatusDot or CaptainStatusPill with localized labels.
 * Pass `shortLabel` from i18n — never hardcode English status chrome.
 */
export function IntegrationStatusBadge({
  status,
  shortLabel,
  className,
}: {
  status: IntegrationConnectionStatus;
  /** Localized short label; omit or null for connected (dot only). */
  shortLabel?: string | null;
  className?: string;
}) {
  if (shortLabel == null || shortLabel === "") {
    return (
      <span
        className={cn(
          "inline-flex items-center gap-1.5 text-xs text-muted-foreground",
          className,
        )}
      >
        <IntegrationStatusDot status={status} />
      </span>
    );
  }
  return (
    <CaptainStatusPill
      tone={integrationStatusTone(status)}
      label={shortLabel}
      className={className}
    />
  );
}

type IntegrationPanelShellProps = {
  accent?: IntegrationAccent;
  icon: LucideIcon;
  title: string;
  status?: IntegrationConnectionStatus;
  description?: string;
  actions?: ReactNode;
  children: ReactNode;
  className?: string;
};

export function IntegrationPanelShell({
  icon: Icon,
  title,
  status,
  description,
  actions,
  children,
  className,
}: IntegrationPanelShellProps) {
  return (
    <article
      className={cn(
        "profile-section-card scroll-mt-24 space-y-4 border-b border-border/50 pb-8 last:border-b-0 last:pb-0",
        className,
      )}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0 space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <Icon
              className="size-4 shrink-0 text-muted-foreground"
              aria-hidden
            />
            <h3 className="text-base font-semibold tracking-tight text-foreground">
              {title}
            </h3>
            {status ? <IntegrationStatusDot status={status} /> : null}
          </div>
          {description ? (
            <p className="captain-type-meta line-clamp-2 text-muted-foreground text-pretty">
              {description}
            </p>
          ) : null}
        </div>
        {actions ? (
          <div className="flex shrink-0 flex-wrap gap-2 sm:justify-end">
            {actions}
          </div>
        ) : null}
      </div>
      <div className="min-w-0">{children}</div>
    </article>
  );
}

export function IntegrationSection({
  id,
  title,
  children,
}: {
  id: IntegrationCategoryId;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-heading`}
      className="scroll-mt-28 space-y-4"
    >
      <h2
        id={`${id}-heading`}
        className="captain-type-label text-muted-foreground"
      >
        {title}
      </h2>
      {children}
    </section>
  );
}

export function IntegrationSoonList({
  slots,
  soonLabel,
}: {
  slots: IntegrationSoonSlot[];
  /** Localized “Soon” chip — required so DE never falls back to English. */
  soonLabel: string;
}) {
  if (!slots.length) return null;

  return (
    <ul className="divide-y divide-border/40 border-t border-border/40">
      {slots.map((slot) => (
        <li
          key={slot.id}
          className="flex items-center justify-between gap-4 py-3 first:pt-4"
        >
          <div className="min-w-0">
            <p className="text-sm font-medium text-foreground">{slot.name}</p>
            <p className="mt-0.5 captain-type-meta text-muted-foreground">
              {slot.mode}
            </p>
          </div>
          <span className="shrink-0 captain-type-meta text-muted-foreground">
            {soonLabel}
          </span>
        </li>
      ))}
    </ul>
  );
}

/** @deprecated Use IntegrationSoonList */
export function IntegrationSoonGrid({
  slots,
  soonLabel,
}: {
  slots: IntegrationSoonSlot[];
  soonLabel: string;
}) {
  return <IntegrationSoonList slots={slots} soonLabel={soonLabel} />;
}

type IntegrationStatusSummary = {
  id: string;
  label: string;
  status: IntegrationConnectionStatus;
  /** Localized short label; null hides secondary text (e.g. connected). */
  shortLabel?: string | null;
};

export function IntegrationStatusStrip({
  items,
  ariaLabel = "Integration status",
}: {
  items: IntegrationStatusSummary[];
  ariaLabel?: string;
}) {
  return (
    <nav
      aria-label={ariaLabel}
      className="flex flex-wrap justify-start gap-x-4 gap-y-1 border-b border-border/40 pb-5 sm:gap-x-5 sm:gap-y-2"
    >
      {items.map((item) => {
        const href = `#${STATUS_ANCHOR[item.id] ?? item.id}`;
        const short = item.shortLabel ?? null;
        return (
          <a
            key={item.id}
            href={href}
            className="captain-touch group inline-flex min-h-11 items-center gap-2 text-sm transition-colors hover:text-foreground sm:min-h-0"
          >
            <IntegrationStatusDot status={item.status} />
            <span className="min-w-0 font-medium text-foreground">
              {item.label}
            </span>
            {short ? (
              <span className="hidden captain-type-meta text-muted-foreground sm:inline">
                {short}
              </span>
            ) : null}
          </a>
        );
      })}
    </nav>
  );
}

/** @deprecated Use IntegrationStatusStrip */
export function IntegrationStatusBoard({
  items,
}: {
  items: IntegrationStatusSummary[];
}) {
  return <IntegrationStatusStrip items={items} />;
}

const NAV_CATEGORIES = INTEGRATION_CATEGORIES.filter((c) => c.id !== "roadmap");

export function IntegrationCategoryNav({
  activeId,
  onSelect,
  statusByCategory,
}: {
  activeId?: IntegrationCategoryId;
  onSelect?: (id: IntegrationCategoryId) => void;
  statusByCategory?: Partial<
    Record<IntegrationCategoryId, IntegrationConnectionStatus>
  >;
}) {
  return (
    <nav aria-label="Integration categories" className="space-y-0.5">
      {NAV_CATEGORIES.map((category) => {
        const status = statusByCategory?.[category.id];
        return (
          <a
            key={category.id}
            href={`#${category.id}`}
            onClick={() => onSelect?.(category.id)}
            className={cn(
              "captain-touch flex items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
              activeId === category.id
                ? "bg-muted/40 font-medium text-foreground"
                : "text-muted-foreground hover:bg-muted/20 hover:text-foreground",
            )}
          >
            <span className="min-w-0 flex-1">{category.label}</span>
            {status ? <IntegrationStatusDot status={status} /> : null}
          </a>
        );
      })}
    </nav>
  );
}

export function IntegrationInsetPanel({
  children,
  className,
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("space-y-3 border-t border-border/40 pt-4", className)}>
      {children}
    </div>
  );
}
