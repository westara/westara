import { describe, expect, it } from "vitest";

import {
  applyAvatarZoomAtCenter,
  avatarDisplaySize,
  avatarNaturalCropRect,
  clampAvatarPan,
  initialAvatarCropState,
  rubberbandAvatarPan,
} from "@/lib/captain/profile/avatar-crop-shared";

const VIEW = 280;
const LANDSCAPE = { width: 800, height: 400 };
const PORTRAIT = { width: 400, height: 800 };
const SQUARE = { width: 500, height: 500 };

describe("avatar-crop-shared", () => {
  it("starts with cover zoom and centered pan", () => {
    const state = initialAvatarCropState(LANDSCAPE, VIEW);
    expect(state.zoom).toBe(1);
    const { width, height } = avatarDisplaySize(LANDSCAPE, VIEW, 1);
    expect(height).toBeCloseTo(VIEW, 5);
    expect(width).toBeGreaterThan(VIEW);
    // Vertically filled; horizontally centered.
    expect(state.panY).toBeCloseTo(0, 5);
    expect(state.panX).toBeCloseTo((VIEW - width) / 2, 5);
  });

  it("rubber-bands past the cover bound while dragging", () => {
    const zoom = 1;
    const { width } = avatarDisplaySize(LANDSCAPE, VIEW, zoom);
    const minX = VIEW - width;
    const past = rubberbandAvatarPan(LANDSCAPE, VIEW, zoom, {
      panX: minX - 80,
      panY: 40,
    });
    expect(past.panX).toBeLessThan(minX);
    expect(past.panX).toBeGreaterThan(minX - 80);
    expect(past.panY).toBeGreaterThan(0);
    expect(past.panY).toBeLessThan(40);
  });

  it("clamps pan so the image always covers the square", () => {
    const zoom = 1;
    const loose = clampAvatarPan(LANDSCAPE, VIEW, zoom, {
      panX: 100,
      panY: 50,
    });
    expect(loose.panX).toBeLessThanOrEqual(0);
    expect(loose.panY).toBeLessThanOrEqual(0);
    const { width, height } = avatarDisplaySize(LANDSCAPE, VIEW, zoom);
    expect(loose.panX + width).toBeGreaterThanOrEqual(VIEW - 0.01);
    expect(loose.panY + height).toBeGreaterThanOrEqual(VIEW - 0.01);
  });

  it("maps viewport crop to a square natural rect inside the image", () => {
    const state = initialAvatarCropState(PORTRAIT, VIEW);
    const rect = avatarNaturalCropRect(PORTRAIT, VIEW, state);
    expect(rect.side).toBeGreaterThan(0);
    expect(rect.sx).toBeGreaterThanOrEqual(0);
    expect(rect.sy).toBeGreaterThanOrEqual(0);
    expect(rect.sx + rect.side).toBeLessThanOrEqual(PORTRAIT.width + 0.5);
    expect(rect.sy + rect.side).toBeLessThanOrEqual(PORTRAIT.height + 0.5);
    // Portrait cover: full width, crop vertically centered.
    expect(rect.sx).toBeCloseTo(0, 0);
    expect(rect.sy).toBeCloseTo((PORTRAIT.height - rect.side) / 2, 0);
  });

  it("maps landscape cover crop with horizontal center", () => {
    const state = initialAvatarCropState(LANDSCAPE, VIEW);
    const rect = avatarNaturalCropRect(LANDSCAPE, VIEW, state);
    expect(rect.sy).toBeCloseTo(0, 0);
    expect(rect.sx).toBeCloseTo((LANDSCAPE.width - rect.side) / 2, 0);
  });

  it("keeps the center point stable when zooming", () => {
    const start = initialAvatarCropState(SQUARE, VIEW);
    const zoomed = applyAvatarZoomAtCenter(SQUARE, VIEW, start, 2);
    expect(zoomed.zoom).toBe(2);
    const before = avatarNaturalCropRect(SQUARE, VIEW, start);
    const after = avatarNaturalCropRect(SQUARE, VIEW, zoomed);
    // Center of crop should stay near image center for a square start.
    const c0x = before.sx + before.side / 2;
    const c0y = before.sy + before.side / 2;
    const c1x = after.sx + after.side / 2;
    const c1y = after.sy + after.side / 2;
    expect(c1x).toBeCloseTo(c0x, 0);
    expect(c1y).toBeCloseTo(c0y, 0);
    expect(after.side).toBeLessThan(before.side);
  });

  it("maps natural rect after max zoom and extreme pan", () => {
    let state = initialAvatarCropState(LANDSCAPE, VIEW);
    state = applyAvatarZoomAtCenter(LANDSCAPE, VIEW, state, 3);
    // Pan fully to the right edge of free travel.
    state = {
      ...state,
      ...clampAvatarPan(LANDSCAPE, VIEW, state.zoom, {
        panX: -1e6,
        panY: 0,
      }),
    };
    const rect = avatarNaturalCropRect(LANDSCAPE, VIEW, state);
    expect(rect.sx).toBeGreaterThan(0);
    expect(rect.sx + rect.side).toBeCloseTo(LANDSCAPE.width, 0);
    expect(rect.sy).toBeGreaterThanOrEqual(0);
    expect(rect.sy + rect.side).toBeLessThanOrEqual(LANDSCAPE.height + 0.5);
  });
});
