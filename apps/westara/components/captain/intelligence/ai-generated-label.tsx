"use client";

import { useTranslations } from "next-intl";
import { Fragment, useCallback, useMemo, useState } from "react";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  AI_TAG_INITIAL_STATE,
  type AiTagOpenEvent,
  aiTagEventFromOpenChange,
  reduceAiTagOpen,
} from "@/lib/captain/ai/ai-generated-label-shared";
import { cn } from "@/lib/utils";

/**
 * AI Act Art. 50 labels (Legal review 08.10.2026, C8 + T1–T4).
 *
 * - `AiGeneratedTag`: always-visible "KI"/"AI" chip. A real button: tap, click
 *   or keyboard focus opens the short line in a popover; `aria-label` is the
 *   short line. Never hide it behind hover, truncation or overflow (T1/T2).
 * - `AiGeneratedNote`: the short line for model text, once per block (T3).
 * - `AiComputedNote`: the short line for deterministic output (no KI chip,
 *   no `data-ai-generated`).
 * - `AiCompactNote`: Legal L-41 compact form for one panel (Ask composer):
 *   „KI-generiert, kann Fehler enthalten · keine Beratung · Mehr erfahren“;
 *   the button opens the full short line verbatim.
 *
 * Short lines live only here (i18n `aiShared.*`). Feature code renders these
 * components instead of copying the sentences.
 */

export function useAiSharedLabels() {
  const t = useTranslations("aiShared");
  return useMemo(
    () => ({
      aiTag: t("aiTag"),
      aiTagAria: t("aiTagAria"),
      aiShortLine: t("aiShortLine"),
      computedShortLine: t("computedShortLine"),
      copySuffix: t("copySuffix"),
      compactLine: t("compactLine"),
      compactLearnMore: t("compactLearnMore"),
    }),
    [t],
  );
}

export type AiSharedLabels = ReturnType<typeof useAiSharedLabels>;

/** Quiet grey chip (badge tokens, no gold). Shrinks never; wraps never. */
export const AI_GENERATED_TAG_CLASS =
  "ai-generated-tag inline-flex h-6 min-h-6 flex-none cursor-pointer items-center rounded-full border border-[color-mix(in_srgb,var(--muted-foreground)_45%,transparent)] px-2 text-[0.6875rem] leading-none font-semibold tracking-[0.08em] whitespace-nowrap text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";

const NOTE_CLASS = "captain-type-meta text-pretty text-muted-foreground";

type AiGeneratedTagProps = {
  className?: string;
  /** Popover side; defaults to bottom. */
  side?: "top" | "bottom" | "left" | "right";
  align?: "start" | "center" | "end";
};

export function AiGeneratedTag({
  className,
  side = "bottom",
  align = "start",
}: AiGeneratedTagProps) {
  const labels = useAiSharedLabels();
  const [state, setState] = useState(AI_TAG_INITIAL_STATE);
  const dispatch = useCallback((event: AiTagOpenEvent) => {
    setState((prev) => reduceAiTagOpen(prev, event, Date.now()));
  }, []);

  return (
    <Popover
      open={state.open}
      onOpenChange={(open, details) =>
        dispatch(aiTagEventFromOpenChange(open, details?.reason))
      }
    >
      <PopoverTrigger
        type="button"
        className={cn(AI_GENERATED_TAG_CLASS, className)}
        aria-label={labels.aiTagAria}
        data-slot="ai-generated-tag"
        onFocus={() => dispatch({ type: "focus" })}
      >
        <span aria-hidden>{labels.aiTag}</span>
      </PopoverTrigger>
      <PopoverContent
        side={side}
        align={align}
        sideOffset={6}
        initialFocus={false}
        finalFocus={false}
        data-slot="ai-generated-tag-popover"
        className="w-auto max-w-[18rem] px-3 py-2 text-left text-xs leading-relaxed text-popover-foreground"
      >
        {labels.aiShortLine}
      </PopoverContent>
    </Popover>
  );
}

type NoteProps = {
  className?: string;
  /** Only "short" today; kept so a long variant can follow without churn. */
  variant?: "short";
};

export function AiGeneratedNote({ className }: NoteProps) {
  const labels = useAiSharedLabels();
  return (
    <p className={cn(NOTE_CLASS, className)} data-slot="ai-generated-note">
      {labels.aiShortLine}
    </p>
  );
}

export function AiComputedNote({ className }: { className?: string }) {
  const labels = useAiSharedLabels();
  return (
    <p className={cn(NOTE_CLASS, className)} data-slot="ai-computed-note">
      {labels.computedShortLine}
    </p>
  );
}

/** Short line for a block: AI note for model text, computed note otherwise. */
export function AiSourceNote({
  aiGenerated,
  className,
}: {
  aiGenerated: boolean;
  className?: string;
}) {
  return aiGenerated ? (
    <AiGeneratedNote className={className} />
  ) : (
    <AiComputedNote className={className} />
  );
}

/** Segments of the compact line; each stays on one line (nowrap). */
export function aiCompactLineSegments(line: string): string[] {
  return line
    .split(" · ")
    .map((segment) => segment.trim())
    .filter(Boolean);
}

/**
 * Legal L-41 compact disclaimer: one per panel, directly under the composer.
 * Lines break only at „ · “; never truncated. „Mehr erfahren“ is a real
 * button (Tab, Enter/Space) whose popover shows `aiShortLine` verbatim and
 * closes on Esc or outside press, returning focus to the button.
 */
export function AiCompactNote({ className }: { className?: string }) {
  const labels = useAiSharedLabels();
  const [state, setState] = useState(AI_TAG_INITIAL_STATE);
  const dispatch = useCallback((event: AiTagOpenEvent) => {
    setState((prev) => reduceAiTagOpen(prev, event, Date.now()));
  }, []);
  const segments = aiCompactLineSegments(labels.compactLine);

  return (
    <p className={cn("ai-compact-note", className)} data-slot="ai-compact-note">
      {segments.map((segment) => (
        <Fragment key={segment}>
          <span className="ai-compact-note__seg">{`${segment} ·`}</span>{" "}
        </Fragment>
      ))}
      <Popover
        open={state.open}
        onOpenChange={(open, details) =>
          dispatch(aiTagEventFromOpenChange(open, details?.reason))
        }
      >
        <PopoverTrigger
          type="button"
          className="ai-compact-note__more"
          aria-haspopup="dialog"
          data-slot="ai-compact-note-more"
        >
          {labels.compactLearnMore}
        </PopoverTrigger>
        <PopoverContent
          side="top"
          align="center"
          sideOffset={8}
          data-slot="ai-compact-note-popover"
          aria-label={labels.compactLearnMore}
          className="w-auto max-w-[19rem] px-3 py-2.5 text-left text-[0.8125rem] leading-[1.45] text-popover-foreground"
        >
          {labels.aiShortLine}
        </PopoverContent>
      </Popover>
    </p>
  );
}
