import { describe, expect, it } from "vitest";

import {
  applyStandaloneScreenFloor,
  formatCaptainAppHeightPx,
  IOS_HOME_OVERLAY_MAX_GAP_PX,
  IOS_SAFARI_BOTTOM_CHROME_GAP_PX,
  isCaptainIosPhoneUserAgent,
  isCaptainSoftKeyboardOpen,
  measureCaptainAppHeight,
  resolveCaptainShellHeightVar,
  resolveScreenPortrait,
  STANDALONE_SCREEN_FLOOR_MAX_DELTA_PX,
  STANDALONE_SCREEN_FLOOR_MAX_OVERSIZE_RATIO,
  screenEdgeForOrientation,
  shouldFloorIosTabHomeInset,
  shouldUseStandaloneScreenFloor,
} from "@/hooks/use-captain-app-viewport";

describe("isCaptainIosPhoneUserAgent", () => {
  it("matches iPhone Safari and Simulator", () => {
    expect(
      isCaptainIosPhoneUserAgent(
        "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1",
      ),
    ).toBe(true);
    expect(
      isCaptainIosPhoneUserAgent(
        "Mozilla/5.0 (iPod touch; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15",
      ),
    ).toBe(true);
  });

  it("does not match Mac Safari or Android", () => {
    expect(
      isCaptainIosPhoneUserAgent(
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15",
      ),
    ).toBe(false);
    expect(
      isCaptainIosPhoneUserAgent(
        "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36",
      ),
    ).toBe(false);
    expect(isCaptainIosPhoneUserAgent("")).toBe(false);
    expect(isCaptainIosPhoneUserAgent(null)).toBe(false);
  });
});

describe("shouldFloorIosTabHomeInset", () => {
  const iphone16Pro = {
    isIosPhone: true,
    screenWidth: 402,
    screenHeight: 874,
    isPortrait: true,
  };

  it("is true in an iPhone PWA", () => {
    expect(
      shouldFloorIosTabHomeInset({
        ...iphone16Pro,
        standalone: true,
        innerHeight: 874,
      }),
    ).toBe(true);
  });

  it("is false in iPhone Safari with the bottom toolbar outside the webview", () => {
    expect(
      shouldFloorIosTabHomeInset({
        ...iphone16Pro,
        standalone: false,
        innerHeight: 744,
      }),
    ).toBe(false);
  });

  it("is true on a full-bleed iPhone webview (Simulator / Device Hub)", () => {
    expect(
      shouldFloorIosTabHomeInset({
        ...iphone16Pro,
        standalone: false,
        innerHeight: 874,
      }),
    ).toBe(true);
  });

  it("is true when an iPhone PWA reports visual-viewport height (overlay, not Safari chrome)", () => {
    expect(
      shouldFloorIosTabHomeInset({
        ...iphone16Pro,
        standalone: false,
        innerHeight: 812,
      }),
    ).toBe(true);
  });

  it("does not floor in the 70–90px in-browser Safari chrome band", () => {
    const screen = iphone16Pro.screenHeight;
    for (const gap of [
      IOS_HOME_OVERLAY_MAX_GAP_PX,
      IOS_SAFARI_BOTTOM_CHROME_GAP_PX,
      90,
    ]) {
      expect(
        shouldFloorIosTabHomeInset({
          ...iphone16Pro,
          standalone: false,
          innerHeight: screen - gap,
        }),
      ).toBe(false);
    }
  });

  it("is false on Mac even when standalone", () => {
    expect(
      shouldFloorIosTabHomeInset({
        isIosPhone: false,
        standalone: true,
        innerHeight: 900,
        screenWidth: 1728,
        screenHeight: 1117,
        isPortrait: false,
      }),
    ).toBe(false);
  });
});

describe("screenEdgeForOrientation", () => {
  it("picks the long edge in portrait", () => {
    expect(
      screenEdgeForOrientation({
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(844);
  });

  it("picks the short edge in landscape", () => {
    expect(
      screenEdgeForOrientation({
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: false,
      }),
    ).toBe(390);
  });

  it("returns 0 for invalid screen metrics", () => {
    expect(
      screenEdgeForOrientation({
        screenWidth: 0,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(0);
  });
});

describe("resolveScreenPortrait", () => {
  it("honors an explicit flag", () => {
    expect(
      resolveScreenPortrait({
        isPortrait: false,
        screenWidth: 390,
        screenHeight: 844,
      }),
    ).toBe(false);
  });

  it("infers portrait from screen aspect when flag omitted", () => {
    expect(resolveScreenPortrait({ screenWidth: 390, screenHeight: 844 })).toBe(
      true,
    );
    expect(
      resolveScreenPortrait({ screenWidth: 1728, screenHeight: 1117 }),
    ).toBe(false);
  });

  it("defaults to portrait when metrics are missing", () => {
    expect(resolveScreenPortrait({})).toBe(true);
  });
});

describe("shouldUseStandaloneScreenFloor", () => {
  it("allows modest iPhone cold-start lag", () => {
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 780,
        screenEdge: 844,
      }),
    ).toBe(true);
  });

  it("rejects exact equality — viewport already settled", () => {
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 844,
        screenEdge: 844,
      }),
    ).toBe(false);
  });

  it("rejects a few-px screen overshoot that would sink the tab bar", () => {
    // iPhone 16: layout ~852, screen 874 — lifting ignores fixed bottom.
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 852,
        screenEdge: 874,
      }),
    ).toBe(false);
    // iPhone 14-ish: within 3% of screen
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 830,
        screenEdge: 844,
      }),
    ).toBe(false);
  });

  it("allows the max delta boundary when layout is clearly short", () => {
    const layout = 800;
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: layout,
        screenEdge: layout + STANDALONE_SCREEN_FLOOR_MAX_DELTA_PX,
      }),
    ).toBe(true);
  });

  it("rejects one px past the max delta", () => {
    const layout = 800;
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: layout,
        screenEdge: layout + STANDALONE_SCREEN_FLOOR_MAX_DELTA_PX + 1,
      }),
    ).toBe(false);
  });

  it("rejects past the max oversize ratio even if delta is small enough", () => {
    // 1000 * 1.15 = 1150; edge 1151 exceeds ratio with delta 151 > 100 anyway.
    // Force ratio rejection with a custom large delta budget.
    const layout = 1000;
    const edge =
      Math.floor(layout * (1 + STANDALONE_SCREEN_FLOOR_MAX_OVERSIZE_RATIO)) + 1;
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: layout,
        screenEdge: edge,
        maxDeltaPx: 10_000,
      }),
    ).toBe(false);
  });

  it("rejects desktop PWA windows much shorter than the display", () => {
    // macOS installed PWA: window ~900px, screen ~1117–1800+
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 900,
        screenEdge: 1117,
      }),
    ).toBe(false);
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 800,
        screenEdge: 1440,
      }),
    ).toBe(false);
    // Absolute delta must reject gaps that look modest as a ratio.
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 1000,
        screenEdge: 1120,
      }),
    ).toBe(false);
  });

  it("rejects when screen edge is shorter than layout", () => {
    expect(
      shouldUseStandaloneScreenFloor({
        layoutHeight: 900,
        screenEdge: 800,
      }),
    ).toBe(false);
  });

  it("rejects zero / invalid metrics", () => {
    expect(
      shouldUseStandaloneScreenFloor({ layoutHeight: 0, screenEdge: 844 }),
    ).toBe(false);
    expect(
      shouldUseStandaloneScreenFloor({ layoutHeight: 780, screenEdge: 0 }),
    ).toBe(false);
  });
});

describe("applyStandaloneScreenFloor", () => {
  it("lifts layout to the screen edge on iPhone lag", () => {
    expect(
      applyStandaloneScreenFloor({
        layoutHeight: 780,
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(844);
  });

  it("leaves desktop window heights unchanged", () => {
    expect(
      applyStandaloneScreenFloor({
        layoutHeight: 900,
        screenWidth: 1728,
        screenHeight: 1117,
        isPortrait: false,
      }),
    ).toBe(900);
  });
});

describe("isCaptainSoftKeyboardOpen", () => {
  it("is false for a home-indicator gap", () => {
    expect(
      isCaptainSoftKeyboardOpen({
        innerHeight: 874,
        visualViewport: { height: 812, offsetTop: 0 },
      }),
    ).toBe(false);
  });

  it("is true when the visual viewport collapses", () => {
    expect(
      isCaptainSoftKeyboardOpen({
        innerHeight: 844,
        visualViewport: { height: 400, offsetTop: 0 },
      }),
    ).toBe(true);
    expect(
      isCaptainSoftKeyboardOpen({
        innerHeight: 844,
        visualViewport: { height: 500, offsetTop: 48 },
      }),
    ).toBe(true);
  });
});

describe("resolveCaptainShellHeightVar", () => {
  it("leaves the iPhone shell on inset:0 until the keyboard opens", () => {
    expect(
      resolveCaptainShellHeightVar({
        isIosPhone: true,
        innerHeight: 874,
        visualViewport: { height: 812, offsetTop: 0 },
        measuredHeight: 874,
      }),
    ).toBeNull();
  });

  it("pins the iPhone shell to the visual height while the keyboard is open", () => {
    expect(
      resolveCaptainShellHeightVar({
        isIosPhone: true,
        innerHeight: 844,
        visualViewport: { height: 400, offsetTop: 0 },
        measuredHeight: 400,
      }),
    ).toBe("400px");
  });

  it("keeps a measured floor on desktop", () => {
    expect(
      resolveCaptainShellHeightVar({
        isIosPhone: false,
        innerHeight: 900,
        visualViewport: { height: 900, offsetTop: 0 },
        measuredHeight: 900,
      }),
    ).toBe("900px");
  });
});

describe("formatCaptainAppHeightPx", () => {
  it("floors fractional heights so the shell never overshoots 1–4px", () => {
    expect(formatCaptainAppHeightPx(852.7)).toBe("852px");
    expect(formatCaptainAppHeightPx(844)).toBe("844px");
    expect(formatCaptainAppHeightPx(852.6)).not.toBe("853px");
    expect(formatCaptainAppHeightPx(0)).toBe("0px");
    expect(formatCaptainAppHeightPx(Number.NaN)).toBe("0px");
  });
});

describe("measureCaptainAppHeight", () => {
  it("uses the largest layout measure when visual viewport is short", () => {
    // Classic iPhone gap: visualViewport undersizes vs innerHeight / clientHeight
    expect(
      measureCaptainAppHeight({
        innerHeight: 844,
        clientHeight: 844,
        visualViewport: { height: 780, offsetTop: 0 },
      }),
    ).toBe(844);
  });

  it("prefers visual viewport when the soft keyboard collapses the view", () => {
    expect(
      measureCaptainAppHeight({
        innerHeight: 844,
        clientHeight: 844,
        visualViewport: { height: 400, offsetTop: 0 },
      }),
    ).toBe(400);
  });

  it("accounts for visualViewport.offsetTop when keyboard shifts the view", () => {
    expect(
      measureCaptainAppHeight({
        innerHeight: 844,
        clientHeight: 844,
        visualViewport: { height: 400, offsetTop: 48 },
      }),
    ).toBe(448);
  });

  it("falls back to inner/client when visualViewport is missing", () => {
    expect(
      measureCaptainAppHeight({
        innerHeight: 800,
        clientHeight: 790,
        visualViewport: null,
      }),
    ).toBe(800);
  });

  it("in standalone, does not oversize past a home-indicator-sized visual viewport", () => {
    // iPhone 16 Pro PWA: innerHeight is the full screen; visualViewport is
    // shorter by the overlay. Lifting to inner/screen clips tab titles.
    expect(
      measureCaptainAppHeight({
        innerHeight: 874,
        clientHeight: 874,
        visualViewport: { height: 812, offsetTop: 0 },
        standalone: true,
        screenWidth: 402,
        screenHeight: 874,
        isPortrait: true,
      }),
    ).toBe(812);
  });

  it("in standalone, floors to screen edge when layout metrics lag (iPhone)", () => {
    // iPhone PWA cold start: innerHeight still looks like Safari-with-toolbar
    expect(
      measureCaptainAppHeight({
        innerHeight: 780,
        clientHeight: 780,
        visualViewport: { height: 780, offsetTop: 0 },
        standalone: true,
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(844);
  });

  it("in standalone with no visualViewport, still uses screen edge on iPhone lag", () => {
    expect(
      measureCaptainAppHeight({
        innerHeight: 780,
        clientHeight: 780,
        visualViewport: null,
        standalone: true,
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(844);
  });

  it("does not apply screen floor outside standalone", () => {
    expect(
      measureCaptainAppHeight({
        innerHeight: 780,
        clientHeight: 780,
        visualViewport: { height: 780, offsetTop: 0 },
        standalone: false,
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(780);
  });

  it("does not oversize macOS desktop PWA windows to screen.height", () => {
    // Windowed standalone app: layout is the webview; screen is the display.
    // Previously min(edge, inner*1.2) still grew the shell past the window and
    // clipped sidebar feedback + collapse chrome below the visible edge.
    expect(
      measureCaptainAppHeight({
        innerHeight: 900,
        clientHeight: 900,
        visualViewport: { height: 900, offsetTop: 0 },
        standalone: true,
        screenWidth: 1728,
        screenHeight: 1117,
        isPortrait: false,
      }),
    ).toBe(900);

    expect(
      measureCaptainAppHeight({
        innerHeight: 800,
        clientHeight: 800,
        visualViewport: null,
        standalone: true,
        screenWidth: 1728,
        screenHeight: 1117,
        isPortrait: true,
      }),
    ).toBe(800);
  });

  it("does not soft-cap oversize desktop windows by 20%", () => {
    // Regression: Math.min(edge, inner * 1.2) still pushed chrome off-screen.
    expect(
      measureCaptainAppHeight({
        innerHeight: 1000,
        clientHeight: 1000,
        visualViewport: { height: 1000, offsetTop: 0 },
        standalone: true,
        screenWidth: 1920,
        screenHeight: 1200,
        isPortrait: true,
      }),
    ).toBe(1000);
  });

  it("does not apply the screen floor while the soft keyboard is open", () => {
    // Keyboard path must stay at the collapsed visual viewport even in standalone.
    expect(
      measureCaptainAppHeight({
        innerHeight: 844,
        clientHeight: 844,
        visualViewport: { height: 400, offsetTop: 0 },
        standalone: true,
        screenWidth: 390,
        screenHeight: 844,
        isPortrait: true,
      }),
    ).toBe(400);
  });
});
