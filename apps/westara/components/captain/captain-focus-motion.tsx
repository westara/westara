"use client";

import { type ElementType, type ReactNode, useEffect, useState } from "react";

import { cn } from "@/lib/utils";

type CaptainFocusStaggerProps = {
  /** Remount/replay when this changes (e.g. captain focus). */
  motionKey: string;
  children: ReactNode;
  className?: string;
  /** Wrapper element — `ol` for checklists, `div` for sidebar groups. */
  as?: "div" | "ol";
  /** Forwarded to the wrapper (e.g. aria-label on lists). */
  "aria-label"?: string;
};

/**
 * Quiet re-stagger when app focus changes.
 *
 * Bare CSS-on-insert is easy to miss (fleet-stagger starts ~0.88 opacity).
 * This uses prep → double-rAF → play so the enter is actually painted.
 * Total feel ~0.5–1s so the menu/steps adaptation is easy to follow.
 *
 * `motionKey` remounts the inner tree so play starts false without a
 * synchronous setState-in-effect (react-hooks/set-state-in-effect).
 */
export function CaptainFocusStagger({
  motionKey,
  children,
  className,
  as: Tag = "div",
  "aria-label": ariaLabel,
}: CaptainFocusStaggerProps) {
  return (
    <CaptainFocusStaggerInner
      key={motionKey}
      className={className}
      as={Tag}
      aria-label={ariaLabel}
    >
      {children}
    </CaptainFocusStaggerInner>
  );
}

function CaptainFocusStaggerInner({
  children,
  className,
  as: Tag = "div",
  "aria-label": ariaLabel,
}: Omit<CaptainFocusStaggerProps, "motionKey">) {
  const [play, setPlay] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      // Instant show — schedule so we never sync-set in the effect body.
      queueMicrotask(() => {
        if (!cancelled) setPlay(true);
      });
      return () => {
        cancelled = true;
      };
    }
    // Double rAF so the browser paints prep (opacity 0) before play.
    const id = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!cancelled) setPlay(true);
      });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
    };
  }, []);

  const Comp = Tag as ElementType;

  return (
    <Comp
      className={cn(
        "captain-focus-stagger",
        play && "captain-focus-stagger--play",
        className,
      )}
      data-focus-motion={play ? "play" : "prep"}
      aria-label={ariaLabel}
    >
      {children}
    </Comp>
  );
}

type CaptainFocusEnterProps = {
  motionKey: string;
  children: ReactNode;
  className?: string;
};

/** Single block enter (focus description box). */
export function CaptainFocusEnter({
  motionKey,
  children,
  className,
}: CaptainFocusEnterProps) {
  return (
    <CaptainFocusEnterInner key={motionKey} className={className}>
      {children}
    </CaptainFocusEnterInner>
  );
}

function CaptainFocusEnterInner({
  children,
  className,
}: Omit<CaptainFocusEnterProps, "motionKey">) {
  const [play, setPlay] = useState(false);

  useEffect(() => {
    let cancelled = false;
    if (typeof window === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      queueMicrotask(() => {
        if (!cancelled) setPlay(true);
      });
      return () => {
        cancelled = true;
      };
    }
    const id = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(() => {
        if (!cancelled) setPlay(true);
      });
    });
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(id);
    };
  }, []);

  return (
    <div
      className={cn(
        "captain-focus-enter",
        play && "captain-focus-enter--play",
        className,
      )}
      data-focus-enter={play ? "play" : "prep"}
    >
      {children}
    </div>
  );
}
