"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

export function ApplyScopeOption({
  name,
  checked,
  onSelect,
  children,
}: {
  name: string;
  checked: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <label className="budget-form-apply__option">
      <input
        type="radio"
        name={name}
        checked={checked}
        onChange={onSelect}
        className="sr-only"
      />
      <span
        aria-hidden
        className={cn(
          "flex size-4 shrink-0 items-center justify-center rounded-full border",
          checked ? "border-[var(--captain-gold)]" : "border-border",
        )}
      >
        {checked ? (
          <span className="size-2 rounded-full bg-[var(--captain-gold)]" />
        ) : null}
      </span>
      <span className={cn(checked && "font-medium text-foreground")}>
        {children}
      </span>
    </label>
  );
}
