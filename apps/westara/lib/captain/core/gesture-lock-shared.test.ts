import { describe, expect, it } from "vitest";

import {
  pointerDownWriteOffset,
  resolveAxisLock,
  shouldCaptureSheetDrag,
} from "./gesture-lock-shared";

describe("resolveAxisLock", () => {
  it("stays pending inside hysteresis", () => {
    expect(resolveAxisLock({ deltaX: 4, deltaY: 3, axis: "x" })).toBe(
      "pending",
    );
  });

  it("locks to the dominant axis", () => {
    expect(resolveAxisLock({ deltaX: 20, deltaY: 4, axis: "x" })).toBe(
      "locked",
    );
    expect(resolveAxisLock({ deltaX: 20, deltaY: 4, axis: "y" })).toBe(
      "ignored",
    );
  });

  it("negative lock ignores the opposite sign", () => {
    expect(
      resolveAxisLock({
        deltaX: 2,
        deltaY: 24,
        axis: "y",
        lock: "negative",
      }),
    ).toBe("ignored");
    expect(
      resolveAxisLock({
        deltaX: 2,
        deltaY: -24,
        axis: "y",
        lock: "negative",
      }),
    ).toBe("locked");
  });

  it("positive lock ignores the opposite sign", () => {
    expect(
      resolveAxisLock({
        deltaX: 2,
        deltaY: -24,
        axis: "y",
        lock: "positive",
      }),
    ).toBe("ignored");
    expect(
      resolveAxisLock({
        deltaX: 2,
        deltaY: 24,
        axis: "y",
        lock: "positive",
      }),
    ).toBe("locked");
  });
});

describe("pointerDownWriteOffset", () => {
  it("skips identity transform so an ignored lock cannot leave inline styles", () => {
    expect(pointerDownWriteOffset(0)).toBeNull();
  });

  it("re-grabs a live settle", () => {
    expect(pointerDownWriteOffset(24)).toBe(24);
    expect(pointerDownWriteOffset(-18)).toBe(-18);
  });
});

describe("shouldCaptureSheetDrag", () => {
  it("always captures from the handle", () => {
    expect(shouldCaptureSheetDrag({ fromHandle: true, scrollTop: null })).toBe(
      true,
    );
    expect(shouldCaptureSheetDrag({ fromHandle: true, scrollTop: 80 })).toBe(
      true,
    );
  });

  it("does not capture non-scroll chrome (composer, footer)", () => {
    expect(shouldCaptureSheetDrag({ fromHandle: false, scrollTop: null })).toBe(
      false,
    );
  });

  it("captures body only at rest; yields to native scroll when scrolled", () => {
    expect(shouldCaptureSheetDrag({ fromHandle: false, scrollTop: 0 })).toBe(
      true,
    );
    expect(shouldCaptureSheetDrag({ fromHandle: false, scrollTop: 12 })).toBe(
      false,
    );
  });
});
