"use client";

import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

type IntegrationsSettingsNavRowProps = {
  title: string;
  subtitle?: string | null;
  status?: string | null;
  attention?: boolean;
  ariaLabel: string;
  onClick: () => void;
};

/** Settings inventory row — title + one subtitle, trailing status, opens a sheet. */
export function IntegrationsSettingsNavRow({
  title,
  subtitle,
  status,
  attention = false,
  ariaLabel,
  onClick,
}: IntegrationsSettingsNavRowProps) {
  const detail = subtitle?.trim() || null;
  const trailing = status?.trim() || null;
  return (
    <button
      type="button"
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        "profile-settings-row captain-touch captain-focus-ring flex w-full min-h-11 items-center justify-between gap-3 text-left sm:min-h-[3.25rem]",
        "transition-transform duration-captain-whisper ease-captain-calm",
        "active:scale-[0.98] motion-reduce:active:scale-100",
      )}
    >
      <span className="min-w-0">
        <span className="block text-[0.9375rem] font-medium leading-snug text-pretty text-card-foreground sm:text-sm">
          {title}
        </span>
        {detail ? (
          <span className="mt-0.5 block captain-type-meta leading-snug text-pretty text-muted-foreground">
            {detail}
          </span>
        ) : null}
      </span>
      <span className="flex shrink-0 items-center gap-1.5">
        {trailing ? (
          <span
            className={cn(
              "captain-type-meta",
              attention
                ? "text-amber-800 dark:text-amber-200"
                : "text-muted-foreground",
            )}
          >
            {trailing}
          </span>
        ) : null}
        <ChevronRight className="size-4 text-muted-foreground" aria-hidden />
      </span>
    </button>
  );
}
