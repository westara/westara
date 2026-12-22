import { describe, expect, it } from "vitest";

import { measureMobileFormSheetKeyboardLayout } from "./sheet-keyboard-layout-shared";

describe("measureMobileFormSheetKeyboardLayout", () => {
  it("leaves CSS in charge when the keyboard is closed", () => {
    expect(
      measureMobileFormSheetKeyboardLayout({
        innerHeight: 800,
        visualViewport: { height: 800, offsetTop: 0 },
      }),
    ).toEqual({ bottomPx: 0, maxHeightPx: null });
  });

  it("lifts a bottom sheet above a keyboard that covers the layout bottom", () => {
    expect(
      measureMobileFormSheetKeyboardLayout({
        innerHeight: 800,
        visualViewport: { height: 400, offsetTop: 0 },
      }),
    ).toEqual({ bottomPx: 400, maxHeightPx: 400 });
  });

  it("caps height when iOS pans the visual viewport (overlap already zero)", () => {
    expect(
      measureMobileFormSheetKeyboardLayout({
        innerHeight: 800,
        visualViewport: { height: 400, offsetTop: 400 },
      }),
    ).toEqual({ bottomPx: 0, maxHeightPx: 400 });
  });

  it("ignores small URL-bar jitter", () => {
    expect(
      measureMobileFormSheetKeyboardLayout({
        innerHeight: 800,
        visualViewport: { height: 790, offsetTop: 0 },
      }),
    ).toEqual({ bottomPx: 0, maxHeightPx: null });
  });

  it("returns closed when visualViewport is missing", () => {
    expect(
      measureMobileFormSheetKeyboardLayout({
        innerHeight: 800,
        visualViewport: null,
      }),
    ).toEqual({ bottomPx: 0, maxHeightPx: null });
  });
});
