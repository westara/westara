"use client";

import { cn } from "@/lib/utils";

/**
 * View switch on top of a table (List · By owner · By category).
 * Quiet hairline underline tabs on desktop; neutral 44px pill on phones.
 */
export function CaptainViewTabs<T extends string>({
  value,
  onChange,
  options,
  ariaLabel,
  testId,
  className,
}: {
  value: T;
  onChange: (view: T) => void;
  options: readonly {
    value: T;
    label: string;
    /** Small count beside the label, with the words a screen reader says. */
    badge?: { text: string; label: string } | null;
  }[];
  ariaLabel: string;
  /** Each tab gets `{testId}-{value}`, the group `{testId}-toggle`. */
  testId: string;
  className?: string;
}) {
  return (
    <fieldset
      aria-label={ariaLabel}
      className={cn("m-0 w-full min-w-0 border-0 p-0 md:w-auto", className)}
      data-testid={`${testId}-toggle`}
    >
      <legend className="sr-only">{ariaLabel}</legend>
      {/* Border on the inner track. A bordered fieldset draws a square
          legend line through the radius on iOS. */}
      <div className="accounts-view-toggle__track flex w-full min-w-0 items-center gap-1 rounded-full p-1 md:inline-flex md:w-auto md:gap-5 md:rounded-none md:p-0">
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            aria-pressed={value === option.value}
            data-testid={`${testId}-${option.value}`}
            onClick={() => onChange(option.value)}
            className={cn(
              "accounts-view-toggle__btn captain-touch captain-focus-ring min-h-11 min-w-0 flex-1 truncate rounded-full px-2 text-[0.8125rem] font-medium sm:px-3 sm:text-sm",
              "md:h-9 md:min-h-9 md:flex-none md:rounded-none md:px-0.5 md:pb-2 md:pt-1 md:text-[0.8125rem]",
            )}
          >
            {option.label}
            {option.badge ? (
              <>
                <span className="captain-view-tab-badge" aria-hidden>
                  {option.badge.text}
                </span>
                <span className="sr-only">, {option.badge.label}</span>
              </>
            ) : null}
          </button>
        ))}
      </div>
    </fieldset>
  );
}
