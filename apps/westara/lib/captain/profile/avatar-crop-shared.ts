import { dragWithRubberband } from "@/lib/captain/core/gesture-physics-shared";

/**
 * Pure square-crop geometry for profile photos.
 * Viewport is a fixed square; image is scaled/panned under it.
 */

export type AvatarCropImageSize = {
  width: number;
  height: number;
};

export type AvatarCropPan = {
  /** Left edge of the scaled image in viewport px (≤ 0 when covering). */
  panX: number;
  /** Top edge of the scaled image in viewport px. */
  panY: number;
};

export type AvatarCropState = AvatarCropPan & {
  /** 1 = min side exactly fills the crop square; higher = zoom in. */
  zoom: number;
};

export type AvatarNaturalCropRect = {
  sx: number;
  sy: number;
  side: number;
};

export const AVATAR_CROP_ZOOM_MIN = 1;
export const AVATAR_CROP_ZOOM_MAX = 3;

/** Scale that makes the shorter image edge equal to the viewport. */
export function avatarCoverScale(
  image: AvatarCropImageSize,
  viewport: number,
  zoom: number,
): number {
  const w = Math.max(1, image.width);
  const h = Math.max(1, image.height);
  const z = clamp(zoom, AVATAR_CROP_ZOOM_MIN, AVATAR_CROP_ZOOM_MAX);
  return (viewport / Math.min(w, h)) * z;
}

export function avatarDisplaySize(
  image: AvatarCropImageSize,
  viewport: number,
  zoom: number,
): { width: number; height: number } {
  const scale = avatarCoverScale(image, viewport, zoom);
  return {
    width: image.width * scale,
    height: image.height * scale,
  };
}

/** Clamp pan so the scaled image always covers the square viewport. */
export function clampAvatarPan(
  image: AvatarCropImageSize,
  viewport: number,
  zoom: number,
  pan: AvatarCropPan,
): AvatarCropPan {
  const { width: dw, height: dh } = avatarDisplaySize(image, viewport, zoom);
  const minX = Math.min(0, viewport - dw);
  const minY = Math.min(0, viewport - dh);
  return {
    panX: clamp(pan.panX, minX, 0),
    panY: clamp(pan.panY, minY, 0),
  };
}

/** 1:1 inside the cover bounds; rubber-band past the edge while dragging. */
export function rubberbandAvatarPan(
  image: AvatarCropImageSize,
  viewport: number,
  zoom: number,
  pan: AvatarCropPan,
): AvatarCropPan {
  const { width: dw, height: dh } = avatarDisplaySize(image, viewport, zoom);
  const minX = Math.min(0, viewport - dw);
  const minY = Math.min(0, viewport - dh);
  return {
    panX: dragWithRubberband(pan.panX, minX, 0, viewport, true),
    panY: dragWithRubberband(pan.panY, minY, 0, viewport, true),
  };
}

/** Initial state: cover zoom 1, image centered. */
export function initialAvatarCropState(
  image: AvatarCropImageSize,
  viewport: number,
): AvatarCropState {
  const zoom = AVATAR_CROP_ZOOM_MIN;
  const { width: dw, height: dh } = avatarDisplaySize(image, viewport, zoom);
  const panX = (viewport - dw) / 2;
  const panY = (viewport - dh) / 2;
  const clamped = clampAvatarPan(image, viewport, zoom, { panX, panY });
  return { zoom, ...clamped };
}

/**
 * Map viewport crop (full square) back to natural image pixels.
 */
export function avatarNaturalCropRect(
  image: AvatarCropImageSize,
  viewport: number,
  state: AvatarCropState,
): AvatarNaturalCropRect {
  const scale = avatarCoverScale(image, viewport, state.zoom);
  const clamped = clampAvatarPan(image, viewport, state.zoom, state);
  const sx = -clamped.panX / scale;
  const sy = -clamped.panY / scale;
  const side = viewport / scale;
  // Keep inside image bounds (float safety).
  const maxS = Math.min(image.width, image.height);
  const safeSide = Math.min(side, maxS);
  return {
    sx: clamp(sx, 0, Math.max(0, image.width - safeSide)),
    sy: clamp(sy, 0, Math.max(0, image.height - safeSide)),
    side: safeSide,
  };
}

export function applyAvatarZoomAtCenter(
  image: AvatarCropImageSize,
  viewport: number,
  state: AvatarCropState,
  nextZoom: number,
): AvatarCropState {
  const zoom = clamp(nextZoom, AVATAR_CROP_ZOOM_MIN, AVATAR_CROP_ZOOM_MAX);
  if (zoom === state.zoom) {
    return { ...state, ...clampAvatarPan(image, viewport, zoom, state) };
  }
  // Keep the natural point under the viewport center fixed.
  const oldScale = avatarCoverScale(image, viewport, state.zoom);
  const centerNatX = (viewport / 2 - state.panX) / oldScale;
  const centerNatY = (viewport / 2 - state.panY) / oldScale;
  const newScale = avatarCoverScale(image, viewport, zoom);
  const panX = viewport / 2 - centerNatX * newScale;
  const panY = viewport / 2 - centerNatY * newScale;
  return {
    zoom,
    ...clampAvatarPan(image, viewport, zoom, { panX, panY }),
  };
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}
