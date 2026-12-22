"use client";

import { useCallback, useEffect, useRef } from "react";

import {
  type GestureAxis,
  type GestureLockMode,
  type GestureLockState,
  pointerDownWriteOffset,
  resolveAxisLock,
} from "@/lib/captain/core/gesture-lock-shared";
import {
  dragWithRubberband,
  GESTURE_HYSTERESIS_PX,
  type MotionSample,
  pushMotionSample,
  readPresentationTranslate,
  velocityPxPerSec,
} from "@/lib/captain/core/gesture-physics-shared";

const SETTLE_MS = 200;
const SETTLE_EASE = "var(--ease-captain-out, cubic-bezier(0.16, 1, 0.3, 1))";
const CSS_VAR = "--gesture-offset";

export type GestureBounds = {
  min: number;
  max: number;
  dimension: number;
};

export type GestureReleasePlan = {
  to: number;
  after?: () => void;
  /** Skip JS travel — caller owns close (Base UI ending-style). */
  handoff?: boolean;
};

type UsePointerAxisGestureOptions = {
  axis: GestureAxis;
  enabled?: boolean;
  targetRef: React.RefObject<HTMLElement | null>;
  /** Host for `--gesture-offset` (rails). Defaults to target. */
  varHostRef?: React.RefObject<HTMLElement | null>;
  onOffset?: (px: number) => void;
  onDraggingChange?: (dragging: boolean) => void;
  getBounds: (target: HTMLElement) => GestureBounds;
  rubberband?: boolean | "min" | "max";
  lock?: GestureLockMode;
  shouldCapture?: (event: React.PointerEvent<HTMLElement>) => boolean;
  resolveRelease: (
    position: number,
    velocity: number,
    target: HTMLElement,
  ) => GestureReleasePlan;
};

function prefersReducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function readLiveOffset(el: HTMLElement, axis: GestureAxis): number {
  const fromVar = Number.parseFloat(
    getComputedStyle(el).getPropertyValue(CSS_VAR),
  );
  if (Number.isFinite(fromVar) && fromVar !== 0) return fromVar;
  const t = readPresentationTranslate(getComputedStyle(el).transform);
  return axis === "x" ? t.x : t.y;
}

/**
 * One pointer machine for horizontal swipe and vertical sheet dismiss.
 * Capture only; writes transform + `--gesture-offset`; settle via transitionend.
 */
export function usePointerAxisGesture({
  axis,
  enabled = true,
  targetRef,
  varHostRef,
  onOffset,
  onDraggingChange,
  getBounds,
  rubberband = true,
  lock = "both",
  shouldCapture,
  resolveRelease,
}: UsePointerAxisGestureOptions): {
  onPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerMove: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerUp: (event: React.PointerEvent<HTMLElement>) => void;
  onPointerCancel: (event: React.PointerEvent<HTMLElement>) => void;
  onClickCapture: (event: React.MouseEvent<HTMLElement>) => void;
} {
  const positionRef = useRef(0);
  const originMainRef = useRef(0);
  const originCrossRef = useRef(0);
  const originOffsetRef = useRef(0);
  const pointerIdRef = useRef<number | null>(null);
  const lockRef = useRef<GestureLockState>("pending");
  const samplesRef = useRef<MotionSample[]>([]);
  const rubberbandRef = useRef(rubberband);
  const suppressClickRef = useRef(false);
  const draggingRef = useRef(false);
  const settleTimerRef = useRef(0);
  const settleListenerRef = useRef<((event: TransitionEvent) => void) | null>(
    null,
  );
  const settleElRef = useRef<HTMLElement | null>(null);
  const captureElRef = useRef<HTMLElement | null>(null);
  const aliveRef = useRef(true);

  const getBoundsRef = useRef(getBounds);
  const resolveReleaseRef = useRef(resolveRelease);
  const shouldCaptureRef = useRef(shouldCapture);
  const onOffsetRef = useRef(onOffset);
  const onDraggingChangeRef = useRef(onDraggingChange);
  useEffect(() => {
    getBoundsRef.current = getBounds;
    resolveReleaseRef.current = resolveRelease;
    shouldCaptureRef.current = shouldCapture;
    onOffsetRef.current = onOffset;
    onDraggingChangeRef.current = onDraggingChange;
  }, [getBounds, onDraggingChange, onOffset, resolveRelease, shouldCapture]);

  const write = useCallback(
    (px: number) => {
      positionRef.current = px;
      const target = targetRef.current;
      const host = varHostRef?.current ?? target;
      const value = `${px}px`;
      if (target) {
        target.style.transform =
          axis === "x" ? `translateX(${value})` : `translateY(${value})`;
        target.style.setProperty(CSS_VAR, value);
      }
      if (host && host !== target) host.style.setProperty(CSS_VAR, value);
      onOffsetRef.current?.(px);
    },
    [axis, targetRef, varHostRef],
  );

  const setDragging = useCallback(
    (next: boolean) => {
      draggingRef.current = next;
      const target = targetRef.current;
      target?.toggleAttribute("data-sheet-dragging", next);
      if (next && target) target.style.transition = "none";
      onDraggingChangeRef.current?.(next);
    },
    [targetRef],
  );

  const clearInline = useCallback(() => {
    const target = targetRef.current;
    const host = varHostRef?.current ?? null;
    if (target) {
      target.style.transform = "";
      target.style.transition = "";
      target.style.removeProperty(CSS_VAR);
      target.removeAttribute("data-sheet-dragging");
    }
    if (host) host.style.removeProperty(CSS_VAR);
    positionRef.current = 0;
    onOffsetRef.current?.(0);
    onDraggingChangeRef.current?.(false);
  }, [targetRef, varHostRef]);

  const cancelSettle = useCallback(() => {
    const el = settleElRef.current;
    const listener = settleListenerRef.current;
    if (el && listener) el.removeEventListener("transitionend", listener);
    settleListenerRef.current = null;
    settleElRef.current = null;
    window.clearTimeout(settleTimerRef.current);
    settleTimerRef.current = 0;
  }, []);

  const releaseCapture = useCallback(() => {
    const el = captureElRef.current;
    const id = pointerIdRef.current;
    if (el && id != null) {
      try {
        el.releasePointerCapture(id);
      } catch {
        // already released
      }
    }
    captureElRef.current = null;
    pointerIdRef.current = null;
  }, []);

  const abortGesture = useCallback(() => {
    cancelSettle();
    releaseCapture();
    lockRef.current = "pending";
    samplesRef.current = [];
    draggingRef.current = false;
    clearInline();
  }, [cancelSettle, clearInline, releaseCapture]);

  useEffect(() => {
    aliveRef.current = true;
    return () => {
      aliveRef.current = false;
      abortGesture();
    };
  }, [abortGesture]);

  useEffect(() => {
    if (enabled) return;
    abortGesture();
  }, [abortGesture, enabled]);

  const animateTo = useCallback(
    (to: number, then?: () => void) => {
      const el = targetRef.current;
      if (!el) {
        then?.();
        return;
      }
      cancelSettle();
      if (prefersReducedMotion() || Math.abs(positionRef.current - to) < 1) {
        write(to);
        if (to === 0) clearInline();
        then?.();
        return;
      }
      el.style.transition = `transform ${SETTLE_MS}ms ${SETTLE_EASE}`;
      write(to);
      const finish = () => {
        cancelSettle();
        if (!aliveRef.current) return;
        if (to === 0) clearInline();
        then?.();
      };
      const onEnd = (event: TransitionEvent) => {
        if (event.target !== el || event.propertyName !== "transform") return;
        finish();
      };
      settleListenerRef.current = onEnd;
      settleElRef.current = el;
      el.addEventListener("transitionend", onEnd);
      settleTimerRef.current = window.setTimeout(finish, SETTLE_MS + 50);
    },
    [cancelSettle, clearInline, targetRef, write],
  );

  const finishPointer = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== event.pointerId) return;
      const pointerId = pointerIdRef.current;
      pointerIdRef.current = null;
      try {
        event.currentTarget.releasePointerCapture(pointerId);
      } catch {
        // already released
      }

      const target = targetRef.current;
      if (lockRef.current !== "locked" || !target) {
        lockRef.current = "pending";
        samplesRef.current = [];
        setDragging(false);
        if (positionRef.current !== 0) animateTo(0);
        else clearInline();
        return;
      }

      const velocity = velocityPxPerSec(samplesRef.current);
      const plan = resolveReleaseRef.current(
        positionRef.current,
        velocity,
        target,
      );
      samplesRef.current = [];
      lockRef.current = "pending";
      suppressClickRef.current = true;
      setDragging(false);
      if (plan.handoff) {
        clearInline();
        plan.after?.();
        return;
      }
      animateTo(plan.to, plan.after);
    },
    [animateTo, clearInline, setDragging, targetRef],
  );

  const onPointerDown = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (!enabled || event.button !== 0) return;
      if (shouldCaptureRef.current && !shouldCaptureRef.current(event)) return;
      const target = targetRef.current ?? event.currentTarget;
      cancelSettle();
      rubberbandRef.current = prefersReducedMotion() ? false : rubberband;
      const live = draggingRef.current
        ? positionRef.current
        : readLiveOffset(target, axis);
      pointerIdRef.current = event.pointerId;
      originMainRef.current = axis === "x" ? event.clientX : event.clientY;
      originCrossRef.current = axis === "x" ? event.clientY : event.clientX;
      originOffsetRef.current = live;
      lockRef.current = "pending";
      samplesRef.current = [{ t: event.timeStamp, p: live }];
      suppressClickRef.current = live !== 0;
      captureElRef.current = event.currentTarget;
      const preview = pointerDownWriteOffset(live);
      if (preview != null) write(preview);
    },
    [axis, cancelSettle, enabled, rubberband, targetRef, write],
  );

  const onPointerMove = useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      if (pointerIdRef.current !== event.pointerId) return;
      if (lockRef.current === "ignored") return;
      const target = targetRef.current ?? event.currentTarget;
      const main =
        (axis === "x" ? event.clientX : event.clientY) - originMainRef.current;
      const cross =
        (axis === "x" ? event.clientY : event.clientX) - originCrossRef.current;
      const deltaX = axis === "x" ? main : cross;
      const deltaY = axis === "y" ? main : cross;

      if (lockRef.current === "pending") {
        const nextLock = resolveAxisLock({
          deltaX,
          deltaY,
          axis,
          hysteresisPx: GESTURE_HYSTERESIS_PX,
          lock,
        });
        if (nextLock === "pending") return;
        lockRef.current = nextLock;
        if (nextLock === "ignored") {
          abortGesture();
          return;
        }
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
          captureElRef.current = event.currentTarget;
        } catch {
          // capture can fail if the node is not in the tree
        }
        setDragging(true);
      }

      const bounds = getBoundsRef.current(target);
      const raw = originOffsetRef.current + main;
      const mode = rubberbandRef.current;
      const next = dragWithRubberband(
        raw,
        mode === "max" ? Number.NEGATIVE_INFINITY : bounds.min,
        mode === "min" ? Number.POSITIVE_INFINITY : bounds.max,
        bounds.dimension,
        mode === "min" || mode === "max" || mode === true,
      );
      samplesRef.current = pushMotionSample(
        samplesRef.current,
        event.timeStamp,
        next,
      );
      write(next);
    },
    [abortGesture, axis, lock, setDragging, targetRef, write],
  );

  const onClickCapture = useCallback((event: React.MouseEvent<HTMLElement>) => {
    if (!suppressClickRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    suppressClickRef.current = false;
  }, []);

  return {
    onPointerDown,
    onPointerMove,
    onPointerUp: finishPointer,
    onPointerCancel: finishPointer,
    onClickCapture,
  };
}
