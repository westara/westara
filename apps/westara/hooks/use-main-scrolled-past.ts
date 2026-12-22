"use client";

import { useEffect, useState } from "react";

/** The app scrolls inside `<main id="main-content">`, not the window. */
const CAPTAIN_MAIN_SCROLL_ID = "main-content";

/**
 * True once the captain main scroller is past `threshold` px. A route change
 * resets `scrollTop`, which fires `scroll`, so the value follows navigation.
 */
export function useMainScrolledPast(threshold: number): boolean {
  const [past, setPast] = useState(false);

  useEffect(() => {
    const main = document.getElementById(CAPTAIN_MAIN_SCROLL_ID);
    if (!main) return;
    let frame = 0;
    const read = () => {
      frame = 0;
      setPast(main.scrollTop > threshold);
    };
    const onScroll = () => {
      if (frame === 0) frame = requestAnimationFrame(read);
    };
    frame = requestAnimationFrame(read);
    main.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      main.removeEventListener("scroll", onScroll);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [threshold]);

  return past;
}
