"use client";

import { useRef } from "react";

import {
  ASK_FOLLOWUP_CHIP_CLASS,
  ASK_FOLLOWUP_CHIP_LABEL_CLASS,
  ASK_FOLLOWUP_RAIL_CLASS,
} from "@/components/captain/intelligence/ask-followup-chips-shared";
import { useHorizontalScrollHint } from "@/hooks/use-horizontal-scroll-hint";
import { cn } from "@/lib/utils";

type AskFollowupChipsProps = {
  items: string[];
  ariaLabel: string;
  onSelect: (text: string) => void;
};

function AskSparkle() {
  return (
    <svg
      className="ask-spark"
      viewBox="0 0 24 24"
      role="presentation"
      focusable="false"
    >
      <path
        d="M12 2.5c.5 4.6 2.9 7 7.5 7.5v.1c-4.6.5-7 2.9-7.5 7.5h-.1c-.5-4.6-2.9-7-7.5-7.5V10c4.6-.5 7-2.9 7.5-7.5z"
        fill="currentColor"
      />
    </svg>
  );
}

export function AskFollowupChips({
  items,
  ariaLabel,
  onSelect,
}: AskFollowupChipsProps) {
  const railRef = useRef<HTMLFieldSetElement>(null);
  useHorizontalScrollHint(railRef, { revealToken: items.join("\0") });

  if (items.length === 0) return null;

  return (
    <fieldset ref={railRef} className={ASK_FOLLOWUP_RAIL_CLASS}>
      <legend className="sr-only">{ariaLabel}</legend>
      {items.map((item) => (
        <button
          key={item}
          type="button"
          className={ASK_FOLLOWUP_CHIP_CLASS}
          title={item}
          aria-label={item}
          onClick={() => onSelect(item)}
        >
          <AskSparkle />
          <span className={cn(ASK_FOLLOWUP_CHIP_LABEL_CLASS)}>{item}</span>
        </button>
      ))}
    </fieldset>
  );
}
