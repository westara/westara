import { type RefObject, useLayoutEffect } from "react";

import {
  childStartInScrollContent,
  nextInlineScrollLeftToRevealChild,
  resolveHorizontalScrollOverflowHint,
} from "@/lib/captain/core/scroll-hint-shared";

function readFadePaddingPx(el: HTMLElement): { start: number; end: number } {
  const style = getComputedStyle(el);
  return {
    start: Number.parseFloat(style.scrollPaddingInlineStart) || 0,
    end: Number.parseFloat(style.scrollPaddingInlineEnd) || 0,
  };
}

function paintOverflowHint(el: HTMLElement) {
  const hint = resolveHorizontalScrollOverflowHint({
    scrollLeft: el.scrollLeft,
    scrollWidth: el.scrollWidth,
    clientWidth: el.clientWidth,
  });
  if (hint === "none") {
    delete el.dataset.scrollOverflow;
    return;
  }
  el.dataset.scrollOverflow = hint;
}

function revealPressedChip(el: HTMLElement) {
  const pressed = el.querySelector<HTMLElement>('[aria-pressed="true"]');
  if (!pressed) return;
  const fade = readFadePaddingPx(el);
  const container = el.getBoundingClientRect();
  const child = pressed.getBoundingClientRect();
  const next = nextInlineScrollLeftToRevealChild({
    scrollLeft: el.scrollLeft,
    clientWidth: el.clientWidth,
    scrollWidth: el.scrollWidth,
    childStart: childStartInScrollContent({
      containerLeft: container.left,
      childLeft: child.left,
      scrollLeft: el.scrollLeft,
    }),
    childSize: pressed.offsetWidth,
    paddingStart: fade.start,
    paddingEnd: fade.end,
  });
  if (next !== el.scrollLeft) {
    el.scrollLeft = next;
  }
}

/**
 * Horizontal chip rail: `data-scroll-overflow` for the edge fade, and
 * optional scroll-into-view for the pressed chip (without scrolling the page).
 */
export function useHorizontalScrollHint(
  ref: RefObject<HTMLElement | null>,
  options: {
    revealPressed?: boolean;
    /** Re-reveal when the pressed chip or option set changes. */
    revealToken?: unknown;
  } = {},
): void {
  const revealPressed = options.revealPressed ?? false;
  const revealToken = options.revealToken;

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;

    const sync = () => {
      paintOverflowHint(el);
    };

    if (revealPressed) {
      void revealToken;
      revealPressedChip(el);
    }
    sync();

    el.addEventListener("scroll", sync, { passive: true });
    const ro = new ResizeObserver(sync);
    ro.observe(el);
    for (const child of el.children) {
      if (child instanceof HTMLElement) ro.observe(child);
    }
    return () => {
      el.removeEventListener("scroll", sync);
      ro.disconnect();
    };
  }, [ref, revealPressed, revealToken]);
}
