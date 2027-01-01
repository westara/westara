"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useState } from "react";

import { IntroSceneStage } from "@/components/captain/intro-scene/intro-scene-stage";
import {
  CAPTAIN_EMPTY_DESCRIPTION_CLASS,
  CAPTAIN_EMPTY_TITLE_CLASS,
} from "@/lib/captain/core/ui-classes-shared";
import type { IntroSceneCopy } from "@/lib/captain/intro-scene/intro-scene-copy";
import { introSceneFill } from "@/lib/captain/intro-scene/intro-scene-shared";
import { cn } from "@/lib/utils";

export type IntroSceneSlide = {
  id: string;
  node: ReactNode;
  title: string;
  body: string;
};

/**
 * In-context slides. No timer. Dots sit outside the decorative picture.
 */
export function IntroSceneDeck({
  slides,
  copy,
  caption = "pair",
  ...rest
}: {
  slides: readonly IntroSceneSlide[];
  copy: Pick<IntroSceneCopy, "deckPrev" | "deckNext" | "deckDot" | "deckLabel">;
  compact?: boolean;
  /** pair: headline and sentence. line: the sentence only, under the picture. */
  caption?: "pair" | "line" | "none";
  /** Picture only. No circle, swooshes, or dots. */
  plain?: boolean;
}) {
  // Avoid defaulted boolean bindings — Safari Fast Refresh (JAVASCRIPT-NEXTJS-6W).
  const plainStage = rest.plain === true;
  const compact = rest.compact === true;
  const [index, setIndex] = useState(0);
  const total = slides.length;
  const safe = total === 0 ? 0 : ((index % total) + total) % total;
  const slide = slides[safe];

  function go(next: number) {
    setIndex(((next % total) + total) % total);
  }

  return (
    <section
      data-testid="intro-scene-deck"
      aria-label={copy.deckLabel}
      className="w-full"
      onKeyDown={(event) => {
        if (event.key === "ArrowRight") {
          event.preventDefault();
          go(safe + 1);
        } else if (event.key === "ArrowLeft") {
          event.preventDefault();
          go(safe - 1);
        }
      }}
    >
      <IntroSceneStage compact={compact} plain={plainStage} key={slide?.id}>
        {slide?.node}
      </IntroSceneStage>
      {slide && caption !== "none" ? (
        <div className="mt-3" aria-live="polite">
          {caption === "pair" ? (
            <p className={CAPTAIN_EMPTY_TITLE_CLASS}>{slide.title}</p>
          ) : null}
          <p
            className={
              caption === "pair"
                ? CAPTAIN_EMPTY_DESCRIPTION_CLASS
                : "captain-setup-rail__benefit captain-type-meta"
            }
            data-testid="intro-scene-caption"
          >
            {slide.body}
          </p>
        </div>
      ) : null}
      {total > 1 ? (
        <div className="mt-1 flex items-center justify-center gap-1">
          <button
            type="button"
            className="captain-touch inline-flex size-11 items-center justify-center rounded-full text-foreground/80"
            aria-label={copy.deckPrev}
            onClick={() => go(safe - 1)}
          >
            <ChevronLeft className="size-4" aria-hidden />
          </button>
          {slides.map((dotSlide, dot) => {
            const current = dot === safe;
            return (
              <button
                key={dotSlide.id}
                type="button"
                className="captain-touch inline-flex size-11 items-center justify-center"
                aria-label={`${introSceneFill(copy.deckDot, {
                  n: String(dot + 1),
                  total: String(total),
                })}: ${dotSlide.title}`}
                aria-current={current ? "true" : undefined}
                onClick={() => go(dot)}
              >
                <span
                  className={cn(
                    "block size-1.5 rounded-full",
                    current ? "bg-[var(--captain-gold)]" : "bg-foreground/25",
                  )}
                />
              </button>
            );
          })}
          <button
            type="button"
            className="captain-touch inline-flex size-11 items-center justify-center rounded-full text-foreground/80"
            aria-label={copy.deckNext}
            onClick={() => go(safe + 1)}
          >
            <ChevronRight className="size-4" aria-hidden />
          </button>
        </div>
      ) : null}
    </section>
  );
}
