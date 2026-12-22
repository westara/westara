"use client";

import { type ReactNode, useEffect, useState } from "react";

import { cn } from "@/lib/utils";

type CaptainMotionStaggerProps = {
  children: ReactNode;
  className?: string;
  /**
   * When true, also stagger nested `.captain-kpi-scroll` tiles
   * (hero KPI rows). Default on for overview pages.
   */
  staggerKpis?: boolean;
};

/**
 * Page enter after client mount so RSC stream does not eat the animation.
 *
 * Important: do **not** blank content to opacity 0 first (prep flash) — that
 * stacked with skeleton→content and felt like a second loading flicker.
 * Soft rise only (slight opacity dip + translate), reduced-motion skips.
 */
export function CaptainMotionStagger({
  children,
  className,
  staggerKpis = true,
}: CaptainMotionStaggerProps) {
  const [play, setPlay] = useState(false);

  useEffect(() => {
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }

    const id = window.requestAnimationFrame(() => {
      setPlay(true);
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  return (
    <div
      className={cn(
        "fleet-stagger",
        staggerKpis && "fleet-stagger--kpis",
        play && "fleet-stagger--play",
        className,
      )}
      data-captain-motion={play ? "play" : "idle"}
    >
      {children}
    </div>
  );
}
