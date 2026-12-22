/**
 * Pointer-gesture physics — rubber-band, exponential momentum projection,
 * and commit decisions. Pure; no DOM. Used by Actuals swipe and mobile
 * bottom-sheet dismiss (no bounce / overshoot).
 */

/** ~10 px move before locking a direction (Apple hysteresis). */
export const GESTURE_HYSTERESIS_PX = 10;

/** Apple *Designing Fluid Interfaces* scroll-feel deceleration. */
export const GESTURE_DECELERATION = 0.998;

/** Progressive resistance past a bound (iOS rubber-band constant). */
export const GESTURE_RUBBERBAND_CONSTANT = 0.55;

/** Flick that should commit even if the finger has not travelled far. */
export const GESTURE_FLICK_PX_PER_SEC = 550;

export type MotionSample = {
  t: number;
  p: number;
};

export type DirectionalCommit = "positive" | "negative" | "rest";

/** Progressive resistance: the further past the bound, the less it follows. */
export function rubberband(
  overshoot: number,
  dimension: number,
  constant = GESTURE_RUBBERBAND_CONSTANT,
): number {
  if (dimension <= 0 || overshoot === 0) return 0;
  const abs = Math.abs(overshoot);
  return (overshoot * dimension * constant) / (dimension + constant * abs);
}

/**
 * Extra travel after release, Apple exponential-decay form:
 * `(v / 1000) * d / (1 - d)` — not the textbook `v² / (2a)`.
 */
export function projectMomentum(
  velocityPxPerSec: number,
  decelerationRate = GESTURE_DECELERATION,
): number {
  if (decelerationRate <= 0 || decelerationRate >= 1) return 0;
  return (
    ((velocityPxPerSec / 1000) * decelerationRate) / (1 - decelerationRate)
  );
}

/** 1:1 inside [min, max]; rubber-band (or clamp) outside. */
export function dragWithRubberband(
  raw: number,
  min: number,
  max: number,
  dimension: number,
  enableRubberband: boolean,
): number {
  if (raw < min) {
    if (!enableRubberband) return min;
    return min - rubberband(min - raw, dimension);
  }
  if (raw > max) {
    if (!enableRubberband) return max;
    return max + rubberband(raw - max, dimension);
  }
  return raw;
}

/** Keep the last few pointer samples for release velocity. */
export function pushMotionSample(
  samples: readonly MotionSample[],
  t: number,
  p: number,
  max = 5,
): MotionSample[] {
  const next =
    samples.length >= max
      ? samples.slice(samples.length - max + 1)
      : samples.slice();
  next.push({ t, p });
  return next;
}

/** px/s from the oldest-to-newest sample in the recent window. */
export function velocityPxPerSec(samples: readonly MotionSample[]): number {
  if (samples.length < 2) return 0;
  const first = samples[0];
  const last = samples[samples.length - 1];
  if (!first || !last) return 0;
  const dt = last.t - first.t;
  if (dt <= 0) return 0;
  return ((last.p - first.p) / dt) * 1000;
}

/**
 * Horizontal swipe commit. Velocity *sign* can reverse a near-threshold
 * drag; a flick in the travel direction commits even if short of threshold.
 */
export function resolveDirectionalCommit(args: {
  position: number;
  velocity: number;
  threshold: number;
  flickVelocity?: number;
}): DirectionalCommit {
  const flick = args.flickVelocity ?? GESTURE_FLICK_PX_PER_SEC;
  const { position, velocity, threshold } = args;
  if (threshold <= 0) return "rest";

  if (Math.abs(velocity) >= flick) {
    if (velocity > 0 && position > 0) return "positive";
    if (velocity < 0 && position < 0) return "negative";
    return "rest";
  }

  const projected = position + projectMomentum(velocity);
  if (projected >= threshold) return "positive";
  if (projected <= -threshold) return "negative";
  return "rest";
}

/**
 * Sheet dismiss. Bottom: travel down (positive Y). Top: travel up (negative Y).
 * Prefer velocity sign; otherwise project vs a fraction of height.
 */
export function resolveSheetDismiss(args: {
  positionY: number;
  velocityY: number;
  sheetHeight: number;
  dismissRatio?: number;
  flickVelocity?: number;
  /** Bottom sheet default; top sheets swipe off-screen upward. */
  edge?: "positive" | "negative";
}): boolean {
  const flick = args.flickVelocity ?? GESTURE_FLICK_PX_PER_SEC;
  const ratio = args.dismissRatio ?? 0.3;
  const height = Math.max(1, args.sheetHeight);
  const edge = args.edge ?? "positive";

  if (edge === "negative") {
    if (args.velocityY <= -flick) return true;
    if (args.velocityY >= flick) return false;
    const projected = args.positionY + projectMomentum(args.velocityY);
    return projected < -height * ratio;
  }

  if (args.velocityY >= flick) return true;
  if (args.velocityY <= -flick) return false;

  const projected = args.positionY + projectMomentum(args.velocityY);
  return projected > height * ratio;
}

/** Parse a CSS transform’s translate (px). Node-safe — no DOMMatrix. */
export function readPresentationTranslate(transform: string): {
  x: number;
  y: number;
} {
  const value = transform.trim();
  if (!value || value === "none") return { x: 0, y: 0 };

  const translateXY =
    /translate\(\s*(-?[\d.]+)px\s*,\s*(-?[\d.]+)px\s*\)/i.exec(value);
  if (translateXY) {
    return { x: Number(translateXY[1]), y: Number(translateXY[2]) };
  }

  const translateX = /translateX\(\s*(-?[\d.]+)px\s*\)/i.exec(value);
  const translateY = /translateY\(\s*(-?[\d.]+)px\s*\)/i.exec(value);
  if (translateX || translateY) {
    return {
      x: translateX ? Number(translateX[1]) : 0,
      y: translateY ? Number(translateY[1]) : 0,
    };
  }

  const matrix3d = /matrix3d\(\s*([^)]+)\)/i.exec(value);
  if (matrix3d?.[1]) {
    const parts = matrix3d[1].split(",").map((part) => Number(part.trim()));
    const x = parts[12];
    const y = parts[13];
    return {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
    };
  }

  const matrix = /matrix\(\s*([^)]+)\)/i.exec(value);
  if (matrix?.[1]) {
    const parts = matrix[1].split(",").map((part) => Number(part.trim()));
    const x = parts[4];
    const y = parts[5];
    return {
      x: Number.isFinite(x) ? x : 0,
      y: Number.isFinite(y) ? y : 0,
    };
  }

  return { x: 0, y: 0 };
}

export function readPresentationTranslateX(transform: string): number {
  return readPresentationTranslate(transform).x;
}

export function readPresentationTranslateY(transform: string): number {
  return readPresentationTranslate(transform).y;
}

export function overlayOpacityForSheetDrag(
  positionY: number,
  sheetHeight: number,
): number {
  const height = Math.max(1, sheetHeight);
  return Math.max(0, Math.min(1, 1 - Math.abs(positionY) / height));
}
