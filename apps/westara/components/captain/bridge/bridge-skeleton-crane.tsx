"use client";

import type { CSSProperties } from "react";
import { useEffect, useRef } from "react";

import { WESTARA_BRAND_ASSETS } from "@/lib/captain/brand/captain-mark-tokens";
import {
  bridgeCraneLightPercent,
  bridgeCraneMotion,
} from "@/lib/captain/bridge/bridge-skeleton-crane-shared";

const CRANE_MASK = `url("${WESTARA_BRAND_ASSETS.markFull}")`;

/**
 * Faint crane in the Übersicht loading wash.
 * The metal tile stays a whisper. A narrow gloss follows the pointer.
 * A phone runs that gloss across once, then follows a finger.
 */
export function BridgeSkeletonCrane() {
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const root = rootRef.current;
    const mark = root?.querySelector(".bridge-skeleton-crane__mark");
    const light = root?.querySelector(".bridge-skeleton-crane__light");
    if (
      !root ||
      !(mark instanceof HTMLElement) ||
      !(light instanceof HTMLElement)
    ) {
      return;
    }

    const motion = bridgeCraneMotion({
      reduce: window.matchMedia("(prefers-reduced-motion: reduce)").matches,
      finePointer: window.matchMedia("(hover: hover) and (pointer: fine)")
        .matches,
    });
    if (motion === "pass") root.dataset.pass = "once";

    const place = (event: PointerEvent) => {
      const rect = mark.getBoundingClientRect();
      light.style.setProperty(
        "--bridge-crane-x",
        `${bridgeCraneLightPercent(rect.left, rect.width, event.clientX)}%`,
      );
      light.style.setProperty(
        "--bridge-crane-y",
        `${bridgeCraneLightPercent(rect.top, rect.height, event.clientY)}%`,
      );
      if (root.dataset.pass === "once") root.dataset.pass = "done";
      root.dataset.lit = "true";
    };
    const dim = () => {
      root.dataset.lit = "false";
    };

    window.addEventListener("pointermove", place);
    document.documentElement.addEventListener("pointerleave", dim);
    return () => {
      window.removeEventListener("pointermove", place);
      document.documentElement.removeEventListener("pointerleave", dim);
      dim();
    };
  }, []);

  return (
    <div
      ref={rootRef}
      className="bridge-skeleton-crane"
      style={{ "--bridge-crane-mask": CRANE_MASK } as CSSProperties}
      aria-hidden
    >
      <span className="bridge-skeleton-crane__mark" />
      <span className="bridge-skeleton-crane__sheen" aria-hidden />
      <span className="bridge-skeleton-crane__light" />
    </div>
  );
}
