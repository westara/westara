"use client";

import { useLocale } from "next-intl";
import type { ReactNode } from "react";
import {
  IntroSceneDeck,
  type IntroSceneSlide,
} from "@/components/captain/intro-scene/intro-scene-deck";
import { IntroSceneCurrencyProvider } from "@/components/captain/intro-scene/intro-scene-parts";
import { IntroSceneStage } from "@/components/captain/intro-scene/intro-scene-stage";
import {
  SceneAccounts,
  SceneBookings,
  SceneBudgetSlides,
} from "@/components/captain/intro-scene/scenes-money";
import {
  SceneConsent,
  SceneReferral,
} from "@/components/captain/intro-scene/scenes-trust";
import {
  SceneContractSlides,
  SceneDepotSlides,
  SceneOverview,
} from "@/components/captain/intro-scene/scenes-wealth";
import { ONBOARDING_PICTURE_SHORT_SCREEN_HIDDEN } from "@/components/onboarding/onboarding-picture";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { introSceneCopy } from "@/lib/captain/intro-scene/intro-scene-copy";
import type { IntroSceneId } from "@/lib/captain/intro-scene/intro-scene-shared";
import { cn } from "@/lib/utils";

function namedSlides(
  prefix: string,
  nodes: ReactNode[],
  lines: readonly { title: string; body: string }[],
  limit?: number,
): IntroSceneSlide[] {
  const count = Math.min(limit ?? nodes.length, nodes.length, lines.length);
  return Array.from({ length: count }, (_, index) => {
    const line = lines[index];
    return {
      id: `${prefix}-${index + 1}`,
      node: nodes[index],
      title: line?.title ?? "",
      body: line?.body ?? "",
    };
  });
}

export function useIntroSceneCopy() {
  return introSceneCopy(useLocale());
}

/**
 * Decorative Westara Szene. One gold point, synthetic numbers, no auto-advance.
 * Deck slides carry the headline. The picture itself stays unlabeled.
 */
export function IntroScene({
  id,
  size = "default",
  focus = "unified",
  caption = "pair",
  slideLimit,
  currency,
  className,
  ...rest
}: {
  id: IntroSceneId;
  size?: "default" | "compact";
  focus?: CaptainFocus;
  shortScreenHidden?: boolean;
  /** pair: headline and sentence. line: sentence only. none: picture only. */
  caption?: "pair" | "line" | "none";
  /** Drop later slides. Einrichten budget keeps the first two. */
  slideLimit?: number;
  /** Currency code for example amounts (defaults to EUR). */
  currency?: string;
  /** Picture only. No circle, swooshes, or dots. */
  plain?: boolean;
  /** Names the picture as an example: its figures could pass for real ones. */
  example?: boolean;
  className?: string;
}) {
  // Avoid defaulted boolean bindings — Safari Fast Refresh (JAVASCRIPT-NEXTJS-6W).
  const plainStage = rest.plain === true;
  const shortScreenHidden = rest.shortScreenHidden === true;
  const example = rest.example === true;
  const copy = useIntroSceneCopy();
  const compact = size === "compact" || id === "s8";
  const deck = id === "s2" || id === "s4" || id === "s5";

  let picture = null;
  if (id === "s2") {
    picture = (
      <IntroSceneDeck
        slides={namedSlides(
          "s2",
          SceneBudgetSlides({ copy }),
          copy.decks.s2,
          slideLimit,
        )}
        copy={copy}
        caption={caption}
        plain={plainStage}
      />
    );
  } else if (id === "s4") {
    picture = (
      <IntroSceneDeck
        slides={namedSlides(
          "s4",
          SceneDepotSlides({ copy }),
          copy.decks.s4,
          slideLimit,
        )}
        copy={copy}
        caption={caption}
        plain={plainStage}
      />
    );
  } else if (id === "s5") {
    picture = (
      <IntroSceneDeck
        slides={namedSlides(
          "s5",
          SceneContractSlides({ copy }),
          copy.decks.s5,
          slideLimit,
        )}
        copy={copy}
        caption={caption}
        plain={plainStage}
      />
    );
  } else {
    const card =
      id === "s1" ? (
        <SceneBookings copy={copy} />
      ) : id === "s3" ? (
        <SceneAccounts copy={copy} />
      ) : id === "s6" ? (
        <SceneOverview copy={copy} focus={focus} />
      ) : id === "s7" ? (
        <SceneConsent copy={copy} />
      ) : (
        <SceneReferral copy={copy} />
      );
    picture = (
      <IntroSceneStage compact={compact} plain={plainStage}>
        {card}
      </IntroSceneStage>
    );
  }

  return (
    <IntroSceneCurrencyProvider currency={currency}>
      <div
        data-testid="intro-scene"
        data-scene={id}
        className={cn(
          deck ? "w-full" : "mx-auto w-full max-w-[16rem]",
          shortScreenHidden && ONBOARDING_PICTURE_SHORT_SCREEN_HIDDEN,
          className,
        )}
      >
        {picture}
        {example ? <p className="intro-scene-example">{copy.example}</p> : null}
      </div>
    </IntroSceneCurrencyProvider>
  );
}
