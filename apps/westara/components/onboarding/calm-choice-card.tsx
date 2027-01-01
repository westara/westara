"use client";

import { Check } from "lucide-react";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

type CalmChoiceCardProps = {
  /** Radio or checkbox group: one or multiple answers per question. */
  name: string;
  value: string;
  checked: boolean;
  /** Allow selecting multiple cards in the group. */
  multiple?: boolean;
  /** Non-interactive preview card (e.g. Coming soon / Cloud-only). */
  disabled?: boolean;
  title: string;
  hint?: string;
  /** Optional quiet pill (e.g. "Recommended", "Coming soon"). */
  badge?: string;
  badgeTone?: "gold" | "muted";
  /** Icon or logo, decorative: the title says it. */
  mark: ReactNode;
  onSelect: () => void;
};

/**
 * One large answer. Uses a real radio or checkbox input underneath so keyboard
 * navigation and Enter submission work as in any native form.
 */
export function CalmChoiceCard({
  name,
  value,
  checked,
  multiple = false,
  disabled = false,
  title,
  hint,
  badge,
  badgeTone = "gold",
  mark,
  onSelect,
}: CalmChoiceCardProps) {
  return (
    <label
      className={cn("calm-choice", disabled && "calm-choice--disabled")}
      aria-disabled={disabled || undefined}
    >
      <input
        type={multiple ? "checkbox" : "radio"}
        className="sr-only"
        name={name}
        value={value}
        checked={checked}
        disabled={disabled}
        onChange={disabled ? undefined : onSelect}
      />
      {badge ? (
        <span
          className={cn(
            "calm-choice__badge",
            badgeTone === "muted" && "calm-choice__badge--muted",
          )}
        >
          {badge}
        </span>
      ) : null}
      <span className="calm-choice__mark" aria-hidden>
        {mark}
      </span>
      <span className="calm-choice__text">
        <span className="calm-choice__title">{title}</span>
        {hint ? <span className="calm-choice__hint">{hint}</span> : null}
      </span>
      {disabled ? null : (
        <span className="calm-choice__tick" aria-hidden>
          <Check strokeWidth={3} />
        </span>
      )}
    </label>
  );
}
