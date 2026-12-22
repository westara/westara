import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import { CaptainInfoTip } from "@/components/captain/captain-info-tip";
import { cn } from "@/lib/utils";

/**
 * Settings group — calm bordered panel with divided rows (Linear / Stripe density).
 * Title above panel; optional dirty footer. Motion/glow: `.profile-settings-panel`.
 */
export function ProfileSettingsGroup({
  id,
  title,
  hint,
  hintAria,
  children,
  className,
  footer,
}: {
  id?: string;
  title: string;
  hint?: string;
  hintAria?: string;
  children: ReactNode;
  className?: string;
  /** Optional footer inside the panel (e.g. dirty Save row). */
  footer?: ReactNode;
}) {
  const hintText = hint?.trim() ?? "";
  const aria = hintAria?.trim() || hintText;
  const showHint = hintText.length > 0 && aria.length > 0;

  return (
    <section id={id} className={cn("profile-settings-group", className)}>
      <div className="profile-settings-group__title-row">
        <h2 className="profile-settings-group__title">{title}</h2>
        {showHint ? <CaptainInfoTip text={hintText} ariaLabel={aria} /> : null}
      </div>
      <div className="profile-settings-panel">
        <div className="divide-y divide-border/45">{children}</div>
        {footer ? (
          <div className="profile-settings-panel__footer">{footer}</div>
        ) : null}
      </div>
    </section>
  );
}

/**
 * Dense settings row — iOS Settings grouped list.
 *
 * - `inline`: fixed label column, control fills the rest (field text left).
 * - `stack`: label above, control full width (choice cards).
 * - `stackOnMobile`: stacked under `sm`, inline on desktop (long identity).
 * Rows with a `description` put the CTA on the title line and the subtitle
 * full-width below — never beside a wrapping paragraph (mobile overlap).
 */
export function ProfileSettingsRow({
  label,
  description,
  htmlFor,
  tip,
  tipAria,
  children,
  className,
  align = "center",
  layout = "inline",
  tone = "default",
  id,
}: {
  label: string;
  description?: string;
  htmlFor?: string;
  tip?: string;
  tipAria?: string;
  children: ReactNode;
  className?: string;
  /** `start` for multi-line copy (title + description vs a short CTA). */
  align?: "center" | "start";
  /**
   * `inline` — label left, control right (default).
   * `stack` — label above, control full width.
   * `stackOnMobile` — stack under `sm`; inline from `sm` up.
   */
  layout?: "inline" | "stack" | "stackOnMobile";
  /** `danger` — quiet destructive title for irreversible actions. */
  tone?: "default" | "danger";
  id?: string;
}) {
  const tipText = tip?.trim() ?? "";
  const tipLabel = tipAria?.trim() || tipText;
  const showTip = tipText.length > 0 && tipLabel.length > 0;
  const descriptionText = description?.trim() ?? "";
  const hasDescription = descriptionText.length > 0;
  // card-foreground: reliable contrast inside elevated settings panels
  const labelClass = cn(
    "text-[0.9375rem] font-medium leading-snug sm:text-sm",
    tone === "danger" ? "text-destructive" : "text-card-foreground",
  );
  const isStack = layout === "stack";
  const stackOnMobile = layout === "stackOnMobile";
  const isBlock = hasDescription && !isStack;
  const crossAlign = align === "center" ? "items-center" : "items-start";

  const title = (
    <div className="flex min-w-0 items-center gap-1">
      {htmlFor ? (
        <label htmlFor={htmlFor} className={labelClass}>
          {label}
        </label>
      ) : (
        <p className={labelClass}>{label}</p>
      )}
      {showTip ? <CaptainInfoTip text={tipText} ariaLabel={tipLabel} /> : null}
    </div>
  );

  const detail = hasDescription ? (
    <p className="captain-type-meta leading-snug text-pretty text-muted-foreground">
      {descriptionText}
    </p>
  ) : null;

  const control = (
    <div
      className={cn(
        "flex min-w-0",
        isStack
          ? "w-full shrink-0 items-stretch justify-start"
          : isBlock
            ? "shrink-0 items-center justify-end"
            : stackOnMobile
              ? "w-full items-center justify-start sm:w-auto sm:flex-1 sm:justify-end sm:max-w-[min(100%,18rem)]"
              : "min-w-0 flex-1 items-center justify-end sm:flex-none sm:max-w-[min(100%,18rem)]",
        !isStack && align === "start" && "pt-0.5",
      )}
    >
      {children}
    </div>
  );

  return (
    <div
      id={id}
      className={cn(
        "profile-settings-row flex",
        isStack
          ? "flex-col gap-2.5"
          : isBlock
            ? "flex-col gap-1"
            : stackOnMobile
              ? cn(
                  "flex-col gap-1.5 sm:flex-row sm:justify-between sm:gap-6",
                  align === "center" ? "sm:items-center" : "sm:items-start",
                )
              : cn("flex-row justify-between gap-3 sm:gap-6", crossAlign),
        className,
      )}
    >
      {isBlock ? (
        <>
          <div
            className={cn(
              "flex min-w-0 justify-between gap-3 sm:gap-6",
              crossAlign,
            )}
          >
            <div className="min-w-0 flex-1 pr-2">{title}</div>
            {control}
          </div>
          {detail}
        </>
      ) : (
        <>
          <div
            className={cn(
              "min-w-0",
              isStack
                ? "space-y-0.5"
                : stackOnMobile
                  ? "sm:min-w-[7.5rem] sm:flex-1 sm:pr-2"
                  : "w-[11rem] shrink-0 pr-3 sm:w-auto sm:min-w-[7.5rem] sm:flex-1 sm:pr-2",
            )}
          >
            {title}
            {isStack ? detail : null}
          </div>
          {control}
        </>
      )}
    </div>
  );
}

/**
 * Backward-compatible section wrapper — maps to ProfileSettingsGroup.
 * @deprecated Prefer ProfileSettingsGroup + ProfileSettingsRow.
 */
export function ProfileSectionCard({
  id,
  icon: _icon,
  title,
  description,
  titleHint,
  titleHintAria,
  children,
  className,
  dirty: _dirty,
  unsavedLabel: _unsaved,
}: {
  id?: string;
  icon?: LucideIcon;
  accent?: "gold" | "sky" | "emerald" | "rose";
  title: string;
  description?: string;
  titleHint?: string;
  titleHintAria?: string;
  children: ReactNode;
  className?: string;
  dirty?: boolean;
  unsavedLabel?: string;
}) {
  void _icon;
  void _dirty;
  void _unsaved;
  const hint = titleHint?.trim() || description?.trim() || undefined;
  const hintAria = titleHintAria?.trim() || hint;

  return (
    <ProfileSettingsGroup
      id={id}
      title={title}
      hint={hint}
      hintAria={hintAria}
      className={className}
    >
      <div className="space-y-4 px-4 py-4 sm:px-[var(--profile-row-px,1.125rem)]">
        {children}
      </div>
    </ProfileSettingsGroup>
  );
}

export function ProfileSubsectionLabel({
  children,
  id,
  className,
}: {
  children: ReactNode;
  id?: string;
  className?: string;
}) {
  return (
    <p
      id={id}
      className={cn("captain-type-label text-muted-foreground", className)}
    >
      {children}
    </p>
  );
}
