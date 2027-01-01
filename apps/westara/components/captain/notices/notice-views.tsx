"use client";

import {
  ChevronRight,
  CircleAlert,
  CreditCard,
  FileText,
  Info,
  List,
  RefreshCw,
  Users,
  X,
} from "lucide-react";
import type { ComponentType, ReactNode } from "react";

import { Illustration } from "@/components/captain/illustration";
import type { IllustrationName } from "@/lib/captain/brand/illustration-shared";
import type {
  NoticeIcon,
  NoticeKind,
  NoticePlacement,
} from "@/lib/captain/notices/notices-shared";
import { cn } from "@/lib/utils";

const ICONS: Record<
  NoticeIcon,
  ComponentType<{ className?: string; strokeWidth?: number }>
> = {
  refresh: RefreshCw,
  alert: CircleAlert,
  rows: List,
  card: CreditCard,
  info: Info,
  people: Users,
  file: FileText,
};

const ACTION_SHELL =
  "captain-whisper-enter captain-action-card relative overflow-hidden text-foreground";

const HINT_SHELL =
  "captain-whisper-enter relative rounded-[0.875rem] border border-border bg-muted text-foreground";

/**
 * In-page hints (2026-12-21): one quiet line on the normal card surface:
 * icon, title · sentence, link, dismiss. The tall „Hinweis“ cards
 * took the screen for one fact. Action notices keep their own shell.
 */
const HINT_ROW_SHELL =
  "captain-whisper-enter captain-hint-card relative text-foreground";

const PILL =
  "captain-focus-ring captain-touch captain-action-card__pill inline-flex h-10 min-h-10 shrink-0 items-center justify-center rounded-full px-3.5 text-[0.8125rem] font-semibold active:scale-[0.98] disabled:opacity-60 motion-reduce:active:scale-100 sm:h-8 sm:min-h-8";

const LATER =
  "captain-focus-ring captain-touch captain-action-card__later inline-flex h-10 min-h-10 shrink-0 items-center justify-center rounded-full px-2.5 text-[0.8125rem] font-medium active:scale-[0.98] motion-reduce:active:scale-100 sm:h-8 sm:min-h-8";

// The app's text link (insight cards, Auffällig in 90 Tagen): gold, chevron,
// underline only on hover.
const LINK = "overview-insights__link captain-focus-ring min-h-11 sm:min-h-10";

const DISMISS =
  "captain-focus-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full text-foreground sm:size-10";

export type NoticeViewProps = {
  id: string;
  kind: NoticeKind;
  placement: NoticePlacement;
  icon: NoticeIcon;
  /** Decorative leading art. Lucide stays when this notice has no picture. */
  art?: IllustrationName;
  eyebrow: string;
  title: string;
  sentence: string;
  alert: boolean;
  regionLabel: string;
  actionLabel?: string;
  laterLabel?: string;
  laterAria?: string;
  linkLabel?: string;
  dismissAria?: string;
  busy?: boolean;
  onAction?: () => void;
  onLater?: () => void;
  onDismiss?: () => void;
  onLink?: () => void;
};

export function NoticeView({
  id,
  kind,
  placement,
  icon,
  art,
  eyebrow,
  title,
  sentence,
  alert,
  regionLabel,
  actionLabel,
  laterLabel,
  laterAria,
  linkLabel,
  dismissAria,
  busy = false,
  onAction,
  onLater,
  onDismiss,
  onLink,
}: NoticeViewProps) {
  const slot = placement === "slot";
  const toast = placement === "toast";
  const compactHint = kind === "hint" && !slot && !toast;
  const inlineAction = kind === "action" && !slot && !toast;
  const className = cn(
    kind === "action"
      ? ACTION_SHELL
      : compactHint
        ? HINT_ROW_SHELL
        : HINT_SHELL,
    toast &&
      "fixed right-3 bottom-[calc(4.8rem+env(safe-area-inset-bottom))] z-40 w-[min(22rem,calc(100vw-1.5rem))] shadow-lg sm:right-6 sm:bottom-6",
  );
  const HintIcon = ICONS[icon];
  const body = compactHint ? (
    <div className="captain-hint-row" data-hint-row>
      <span aria-hidden className="captain-hint-row__icon">
        <HintIcon className="size-4" strokeWidth={1.75} />
      </span>
      <p className="captain-hint-row__text">
        <span className="sr-only">{eyebrow}: </span>
        <span className="captain-hint-row__title">{title}</span>
        <span aria-hidden className="captain-hint-row__sep">
          {" · "}
        </span>
        <span className="captain-hint-row__sentence">{sentence}</span>
      </p>
      {linkLabel && onLink ? (
        <button
          type="button"
          className={cn(LINK, "captain-hint-row__link")}
          onClick={onLink}
        >
          {linkLabel}
          <ChevronRight aria-hidden />
        </button>
      ) : null}
      {onDismiss && dismissAria ? (
        <button
          type="button"
          className={cn(DISMISS, "captain-hint-row__chrome")}
          aria-label={dismissAria}
          onClick={onDismiss}
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
    </div>
  ) : slot ? (
    <div className="flex items-start gap-2 px-3 py-2 pr-1">
      <NoticeLead icon={icon} art={art} kind={kind} slot />
      <div className="min-w-0 flex-1 pt-1 text-pretty">
        <span className="block text-xs font-semibold leading-snug tracking-[0.12em] uppercase">
          {eyebrow}
        </span>
        <span className="mt-1 block text-[0.9375rem] font-semibold leading-snug">
          {title}
        </span>
        <span className="captain-type-meta mt-0.5 block">{sentence}</span>
        {linkLabel && onLink ? (
          <button type="button" className={cn(LINK, "mt-1")} onClick={onLink}>
            {linkLabel}
            <ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>
      {onDismiss && dismissAria ? (
        <button
          type="button"
          className={DISMISS}
          aria-label={dismissAria}
          onClick={onDismiss}
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
    </div>
  ) : inlineAction ? (
    <div className="captain-action-row" data-action-row>
      <div className="captain-action-row__lead">
        <NoticeLead icon={icon} art={art} kind={kind} compact />
        <p className="captain-action-row__text">
          <span className="sr-only">{eyebrow}: </span>
          <span className="captain-action-row__title">{title}</span>
          <span aria-hidden className="captain-action-row__sep">
            {" · "}
          </span>
          <span className="captain-action-row__sentence">{sentence}</span>
        </p>
      </div>
      {actionLabel && laterLabel ? (
        <div className="captain-action-row__actions">
          <button
            type="button"
            className={PILL}
            onClick={onAction}
            disabled={busy}
            aria-busy={busy}
          >
            {actionLabel}
          </button>
          <button
            type="button"
            className={LATER}
            onClick={onLater}
            aria-label={laterAria}
          >
            {laterLabel}
          </button>
        </div>
      ) : linkLabel && onLink ? (
        <div className="captain-action-row__actions">
          <button type="button" className={LINK} onClick={onLink}>
            {linkLabel}
            <ChevronRight aria-hidden />
          </button>
        </div>
      ) : null}
    </div>
  ) : (
    <div
      className={cn(
        "flex gap-3 p-3 sm:p-4",
        kind === "hint" && "pr-12 sm:pr-12",
      )}
    >
      <NoticeLead icon={icon} art={art} kind={kind} />
      <div className="min-w-0 flex-1">
        <p className="text-xs font-semibold tracking-[0.12em] uppercase">
          {eyebrow}
        </p>
        <p className="mt-1 text-[0.9375rem] font-semibold leading-snug text-balance">
          {title}
        </p>
        <p className="captain-type-meta mt-1 text-pretty">{sentence}</p>
        {kind === "action" && actionLabel && laterLabel ? (
          <div className="mt-3 flex flex-col gap-2 sm:flex-row sm:flex-nowrap sm:items-center">
            <button
              type="button"
              className={PILL}
              onClick={onAction}
              disabled={busy}
              aria-busy={busy}
            >
              {actionLabel}
            </button>
            <button
              type="button"
              className={LATER}
              onClick={onLater}
              aria-label={laterAria}
            >
              {laterLabel}
            </button>
          </div>
        ) : null}
        {linkLabel && onLink ? (
          <button type="button" className={cn(LINK, "mt-2")} onClick={onLink}>
            {linkLabel}
            <ChevronRight aria-hidden />
          </button>
        ) : null}
      </div>
      {kind === "hint" && onDismiss && dismissAria ? (
        <button
          type="button"
          className={cn(DISMISS, "absolute top-2 right-2")}
          aria-label={dismissAria}
          onClick={onDismiss}
        >
          <X className="size-4" strokeWidth={1.75} aria-hidden />
        </button>
      ) : null}
    </div>
  );

  if (alert) {
    return (
      <section
        role="alert"
        data-testid="captain-notice"
        data-notice-kind={kind}
        data-notice-placement={placement}
        data-notice-id={id}
        className={className}
      >
        {body}
      </section>
    );
  }

  return (
    <section
      aria-label={regionLabel}
      data-testid="captain-notice"
      data-notice-kind={kind}
      data-notice-placement={placement}
      data-notice-id={id}
      className={className}
    >
      {body}
    </section>
  );
}

function NoticeLead({
  icon,
  art,
  kind,
  slot = false,
  compact = false,
}: {
  icon: NoticeIcon;
  art?: IllustrationName;
  kind: NoticeKind;
  slot?: boolean;
  compact?: boolean;
}) {
  if (art) {
    return (
      <Illustration
        name={art}
        className={cn(compact ? "size-7 shrink-0" : slot ? "mt-1" : "mt-0.5")}
      />
    );
  }
  const Icon = ICONS[icon];
  return (
    <IconTile kind={kind} slot={slot} compact={compact}>
      <Icon className="size-4" strokeWidth={1.75} aria-hidden />
    </IconTile>
  );
}

function IconTile({
  kind,
  slot = false,
  compact = false,
  children,
}: {
  kind: NoticeKind;
  slot?: boolean;
  compact?: boolean;
  children: ReactNode;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "grid size-8 shrink-0 place-items-center border",
        !compact && "mt-0.5",
        kind === "action"
          ? "captain-action-card__icon rounded-lg"
          : "rounded-full border-current",
        slot && "mt-1",
      )}
    >
      {children}
    </span>
  );
}
