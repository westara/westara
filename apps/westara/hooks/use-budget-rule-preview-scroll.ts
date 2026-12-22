"use client";

import { type RefObject, useLayoutEffect, useRef } from "react";

import {
  type BudgetRulePreviewPin,
  budgetRulePreviewCloseScrollDelta,
  budgetRulePreviewOpenScrollDelta,
} from "@/lib/captain/budget/budget-rules-preview-scroll-shared";

const RULES_PAGE_SCROLLER_ID = "main-content";

type PreviewScrollIntent = {
  ruleId: string;
  action: "open" | "close";
  clickTop: number | null;
};

type PreviewScrollMemory = {
  phase: "closed" | "settling" | "ready";
  clickTop: number | null;
  pin: BudgetRulePreviewPin | null;
};

/**
 * One rules page, one scroller. The preview whose height is changing owns
 * scroll-anchor suppression so a neighbour collapsing does not release it.
 */
let scrollAnchorOwner: string | null = null;
let previewScrollIntent: PreviewScrollIntent | null = null;

function rulesPageScroller(): HTMLElement | null {
  const node = document.getElementById(RULES_PAGE_SCROLLER_ID);
  return node instanceof HTMLElement ? node : null;
}

function claimRulesPageScrollAnchor(ruleId: string) {
  scrollAnchorOwner = ruleId;
  const scroller = rulesPageScroller();
  if (scroller) scroller.style.overflowAnchor = "none";
}

function releaseRulesPageScrollAnchor(ruleId: string) {
  if (scrollAnchorOwner !== ruleId) return;
  scrollAnchorOwner = null;
  const scroller = rulesPageScroller();
  if (scroller) scroller.style.removeProperty("overflow-anchor");
}

function readPin(
  row: HTMLElement,
  scroller: HTMLElement,
): BudgetRulePreviewPin {
  const rowBox = row.getBoundingClientRect();
  const scrollerBox = scroller.getBoundingClientRect();
  return {
    beforeTop: rowBox.top,
    scrollerTop: scrollerBox.top,
    scrollerBottom: scrollerBox.bottom,
  };
}

/**
 * Keeps the rule row still while Letzte Treffer opens and closes.
 * Call `preparePreviewToggle` from the history button before the preview state changes.
 */
export function useBudgetRulePreviewScroll(input: {
  ruleId: string;
  isPreviewOpen: boolean;
  testing: boolean;
  rowRef: RefObject<HTMLLIElement | null>;
}): (opening: boolean) => void {
  const { ruleId, isPreviewOpen, testing, rowRef } = input;
  const memoryRef = useRef<PreviewScrollMemory>({
    phase: "closed",
    clickTop: null,
    pin: null,
  });

  useLayoutEffect(() => {
    return () => releaseRulesPageScrollAnchor(ruleId);
  }, [ruleId]);

  useLayoutEffect(() => {
    const row = rowRef.current;
    const scroller = rulesPageScroller();
    const memory = memoryRef.current;

    if (!row || !scroller) {
      if (!isPreviewOpen) {
        memory.phase = "closed";
        memory.pin = null;
        memory.clickTop = null;
      }
      return;
    }

    if (!isPreviewOpen) {
      const switchingAway =
        previewScrollIntent?.action === "open" &&
        previewScrollIntent.ruleId !== ruleId;
      if (!switchingAway && memory.pin && memory.phase !== "closed") {
        const afterTop = row.getBoundingClientRect().top;
        const delta = budgetRulePreviewCloseScrollDelta({
          beforeTop: memory.pin.beforeTop,
          afterTop,
          scrollerTop: memory.pin.scrollerTop,
          scrollerBottom: memory.pin.scrollerBottom,
        });
        if (delta !== 0) scroller.scrollTop += delta;
      }
      if (previewScrollIntent?.ruleId === ruleId) previewScrollIntent = null;
      memory.phase = "closed";
      memory.pin = null;
      memory.clickTop = null;
      releaseRulesPageScrollAnchor(ruleId);
      return;
    }

    if (memory.phase === "closed") {
      memory.phase = "settling";
      if (
        previewScrollIntent?.ruleId === ruleId &&
        previewScrollIntent.action === "open"
      ) {
        memory.clickTop = previewScrollIntent.clickTop;
        previewScrollIntent = null;
      } else {
        memory.clickTop = null;
      }
    } else if (testing && memory.phase === "ready") {
      // A reload is about to change the list height. Freeze anchoring first.
      memory.phase = "settling";
      memory.clickTop = null;
    }

    if (memory.phase === "settling") {
      claimRulesPageScrollAnchor(ruleId);
      const rowBox = row.getBoundingClientRect();
      const scrollerBox = scroller.getBoundingClientRect();
      const delta = budgetRulePreviewOpenScrollDelta({
        beforeTop: memory.clickTop,
        rowTop: rowBox.top,
        rowBottom: rowBox.bottom,
        scrollerTop: scrollerBox.top,
        scrollerBottom: scrollerBox.bottom,
      });
      if (delta !== 0) scroller.scrollTop += delta;
      if (!testing) {
        memory.phase = "ready";
        memory.clickTop = null;
        releaseRulesPageScrollAnchor(ruleId);
      }
    }

    memory.pin = readPin(row, scroller);

    const onScroll = () => {
      const liveRow = rowRef.current;
      if (!liveRow) return;
      memory.pin = readPin(liveRow, scroller);
    };
    scroller.addEventListener("scroll", onScroll, { passive: true });
    return () => scroller.removeEventListener("scroll", onScroll);
  }, [isPreviewOpen, rowRef, ruleId, testing]);

  return (opening: boolean) => {
    const row = rowRef.current;
    claimRulesPageScrollAnchor(ruleId);
    previewScrollIntent = {
      ruleId,
      action: opening ? "open" : "close",
      clickTop: opening && row ? row.getBoundingClientRect().top : null,
    };
  };
}
