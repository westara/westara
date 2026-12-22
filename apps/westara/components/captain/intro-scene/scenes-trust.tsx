"use client";

import { Check, Home, Landmark, Share2 } from "lucide-react";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import {
  SceneAmount,
  SceneArrow,
  SceneCard,
  SceneMark,
} from "@/components/captain/intro-scene/intro-scene-parts";
import type { IntroSceneCopy } from "@/lib/captain/intro-scene/intro-scene-copy";
import { INTRO_SCENE_DEMO } from "@/lib/captain/intro-scene/intro-scene-demo-data";

export function SceneConsent({ copy }: { copy: IntroSceneCopy }) {
  return (
    <SceneCard className="flex flex-col items-center gap-3 py-2">
      <span className="flex w-full items-start justify-between gap-1">
        <SceneMark label={copy.bank}>
          <Landmark className="size-4" aria-hidden />
        </SceneMark>
        <SceneArrow />
        <SceneMark gold>
          <Check className="size-4" strokeWidth={3} aria-hidden />
        </SceneMark>
        <SceneArrow />
        <SceneMark bare label={copy.newBooking}>
          <BudgetCategoryTile category="Groceries" tone="wash" />
        </SceneMark>
      </span>
      <SceneAmount amount={INTRO_SCENE_DEMO.bookings[0].amount} signed />
    </SceneCard>
  );
}

export function SceneReferral({ copy }: { copy: IntroSceneCopy }) {
  return (
    <SceneCard className="flex items-center gap-2 px-2 py-2">
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-foreground/8 text-foreground">
        <Home className="size-4" aria-hidden />
        <span className="sr-only">{copy.house}</span>
      </span>
      <span className="min-w-0 flex-1 truncate font-mono text-xs text-foreground">
        westara.io/r/•••••
      </span>
      <span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-[var(--captain-gold)] text-[var(--captain-on-gold)]">
        <Share2 className="size-4" aria-hidden />
      </span>
    </SceneCard>
  );
}
