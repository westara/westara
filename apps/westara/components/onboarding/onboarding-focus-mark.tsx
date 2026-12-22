import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { cn } from "@/lib/utils";

type OnboardingFocusMarkProps = {
  id: CaptainFocus;
  active?: boolean;
  className?: string;
};

/**
 * Quiet illustrated marks for Ziele — not Lucide-in-a-tile.
 * One-shot CSS draw on enter; reduced-motion stays static.
 */
export function OnboardingFocusMark({
  id,
  active = false,
  className,
}: OnboardingFocusMarkProps) {
  return (
    <span
      className={cn("onboarding-focus-mark", active && "is-active", className)}
      data-mark={id}
      aria-hidden
    >
      {id === "unified" ? (
        <WealthMark />
      ) : id === "household" ? (
        <HouseholdMark />
      ) : (
        <InvestMark />
      )}
    </span>
  );
}

function WealthMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      className="onboarding-focus-mark__svg"
      fill="none"
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <rect
        x="5"
        y="7"
        width="22"
        height="18"
        rx="5"
        className="onboarding-focus-mark__plate"
      />
      <path d="M9 20.5h4.5M9 16.75h7" className="onboarding-focus-mark__rule" />
      <path
        d="M9 21.5 13.2 16.8 17 18.6 23.5 11.5"
        className="onboarding-focus-mark__spark"
      />
      <circle
        cx="23.5"
        cy="11.5"
        r="1.55"
        className="onboarding-focus-mark__spark-dot"
      />
    </svg>
  );
}

function HouseholdMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      className="onboarding-focus-mark__svg"
      fill="none"
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <circle
        cx="12"
        cy="11.25"
        r="3.15"
        className="onboarding-focus-mark__line"
      />
      <path
        d="M6.4 22.4c.35-3.15 2.55-5.15 5.6-5.15 3.05 0 5.25 2 5.6 5.15"
        className="onboarding-focus-mark__line"
      />
      <g className="onboarding-focus-mark__companion">
        <circle
          cx="20.4"
          cy="11.7"
          r="3.15"
          className="onboarding-focus-mark__accent"
        />
        <path
          d="M14.9 22.4c.4-3 2.5-5 5.5-5s5.1 2 5.5 5"
          className="onboarding-focus-mark__accent"
        />
      </g>
    </svg>
  );
}

function InvestMark() {
  return (
    <svg
      viewBox="0 0 32 32"
      className="onboarding-focus-mark__svg"
      fill="none"
      role="presentation"
      focusable="false"
      aria-hidden
    >
      <path
        d="M10 22.5V12.5"
        className="onboarding-focus-mark__wick onboarding-focus-mark__candle-a"
      />
      <rect
        x="8.15"
        y="14.2"
        width="3.7"
        height="6.4"
        rx="0.7"
        className="onboarding-focus-mark__body onboarding-focus-mark__candle-a"
      />
      <path
        d="M16 22.5V10.8"
        className="onboarding-focus-mark__wick onboarding-focus-mark__candle-b"
      />
      <rect
        x="14.15"
        y="13"
        width="3.7"
        height="7.6"
        rx="0.7"
        className="onboarding-focus-mark__body onboarding-focus-mark__candle-b"
      />
      <path
        d="M22 22.5V8.6"
        className="onboarding-focus-mark__wick onboarding-focus-mark__candle-c"
      />
      <rect
        x="20.15"
        y="11.1"
        width="3.7"
        height="9.5"
        rx="0.7"
        className="onboarding-focus-mark__body onboarding-focus-mark__candle-c"
      />
    </svg>
  );
}
