import { cn } from "@/lib/utils";

type ProfileToggleSwitchProps = {
  id?: string;
  checked: boolean;
  disabled?: boolean;
  ariaLabel: string;
  /** Visible label element id; wins over `ariaLabel` for assistive tech. */
  ariaLabelledBy?: string;
  ariaDescribedBy?: string;
  onCheckedChange: (checked: boolean) => void;
};

/**
 * Settings switch — gold on (Westara), not iOS green.
 * Visual track is 28×48; 44px hit is ::after on this button (not a wrapper span).
 */
export function ProfileToggleSwitch({
  id,
  checked,
  disabled,
  ariaLabel,
  ariaLabelledBy,
  ariaDescribedBy,
  onCheckedChange,
}: ProfileToggleSwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      aria-labelledby={ariaLabelledBy}
      aria-describedby={ariaDescribedBy}
      disabled={disabled}
      onClick={() => onCheckedChange(!checked)}
      onKeyDown={(event) => {
        if (event.key === " " || event.key === "Enter") {
          event.preventDefault();
          onCheckedChange(!checked);
        }
      }}
      className={cn(
        "profile-toggle-switch captain-touch captain-focus-ring",
        "relative inline-flex h-6 w-[46px] shrink-0 items-center rounded-full p-0.5",
        "transition-[background-color,box-shadow] duration-[var(--duration-captain-whisper,180ms)]",
        "ease-[var(--ease-captain-calm,ease)] motion-reduce:transition-none",
        disabled && "opacity-60",
      )}
    >
      <span
        className={cn(
          "profile-toggle-switch__thumb pointer-events-none block h-[18px] w-[30px] rounded-full",
          "transition-transform duration-150",
          "ease-out motion-reduce:transition-none",
          checked ? "translate-x-3" : "translate-x-0",
        )}
        aria-hidden
      />
    </button>
  );
}
