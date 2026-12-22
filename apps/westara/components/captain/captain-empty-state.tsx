import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import {
  CAPTAIN_EMPTY_ACTIONS_CLASS,
  CAPTAIN_EMPTY_DESCRIPTION_CLASS,
  CAPTAIN_EMPTY_ICON_CLASS,
  CAPTAIN_EMPTY_PANEL_CLASS,
  CAPTAIN_EMPTY_TITLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import { cn } from "@/lib/utils";

type CaptainEmptyStateProps = {
  /** Optional — portfolio/report empties are title-first without a glyph. */
  icon?: LucideIcon;
  /** Regeln-style picture. Replaces the gold icon well. */
  picture?: ReactNode;
  /** Omitted when the picture carries its own headline, as a scene deck does. */
  title?: string;
  description?: string;
  children?: ReactNode;
  className?: string;
  /**
   * `panel` — gold dashed card (default; Positionen / Verlauf / Haushalt).
   * `calm` — hairline in-list empty (filtered lists, compact strips).
   */
  variant?: "panel" | "calm";
};

export function CaptainEmptyState({
  icon: Icon,
  picture,
  title,
  description,
  children,
  className,
  variant = "panel",
}: CaptainEmptyStateProps) {
  const mark = picture ? (
    <div className="w-full">{picture}</div>
  ) : Icon ? (
    <div className={CAPTAIN_EMPTY_ICON_CLASS}>
      <Icon className="size-5 text-[var(--captain-gold)]" aria-hidden />
    </div>
  ) : null;

  return (
    <div
      className={cn(
        variant === "panel"
          ? CAPTAIN_EMPTY_PANEL_CLASS
          : "captain-empty-calm text-center",
        className,
      )}
      role="status"
    >
      {mark}
      {title ? (
        <p className={cn(CAPTAIN_EMPTY_TITLE_CLASS, mark && "mt-3")}>{title}</p>
      ) : null}
      {description ? (
        <p className={CAPTAIN_EMPTY_DESCRIPTION_CLASS}>{description}</p>
      ) : null}
      {children ? (
        <div className={CAPTAIN_EMPTY_ACTIONS_CLASS}>{children}</div>
      ) : null}
    </div>
  );
}
