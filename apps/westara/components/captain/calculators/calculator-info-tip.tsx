"use client";

import { CaptainHelpInfotip } from "@/components/captain/captain-help-infotip";

/** Longer "what is this and how to read it" copy behind an ⓘ. */
export type CalculatorHelp = {
  text: string;
  /** Names the trigger, e.g. "About Loan rate per year". */
  ariaLabel: string;
};

/**
 * Small ⓘ beside a hint or label. The icon stays 20 px; the pseudo-element
 * grows the hit area to 44 px for a thumb without moving the layout.
 */
export function CalculatorInfoTip({ help }: { help: CalculatorHelp }) {
  return (
    <CaptainHelpInfotip
      help={help.text}
      ariaLabel={help.ariaLabel}
      side="bottom"
      align="end"
      iconClassName="size-3.5"
      contentClassName="max-w-[18rem]"
      triggerClassName="relative size-5 after:absolute after:-inset-3 after:content-['']"
    />
  );
}
