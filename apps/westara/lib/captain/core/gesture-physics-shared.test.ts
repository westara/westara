import { describe, expect, it } from "vitest";

import {
  dragWithRubberband,
  overlayOpacityForSheetDrag,
  projectMomentum,
  pushMotionSample,
  readPresentationTranslateX,
  readPresentationTranslateY,
  resolveDirectionalCommit,
  resolveSheetDismiss,
  rubberband,
  velocityPxPerSec,
} from "./gesture-physics-shared";

describe("rubberband", () => {
  it("is zero at the bound and grows slower than the overshoot", () => {
    expect(rubberband(0, 200)).toBe(0);
    const small = rubberband(20, 200);
    const large = rubberband(200, 200);
    expect(small).toBeGreaterThan(0);
    expect(small).toBeLessThan(20);
    expect(large).toBeGreaterThan(small);
    expect(large).toBeLessThan(200);
  });
});

describe("projectMomentum", () => {
  it("uses Apple exponential decay (not v²/2a)", () => {
    // 500 px/s, d=0.998 → 0.5 * 0.998 / 0.002 = 249.5
    expect(projectMomentum(500)).toBeCloseTo(249.5, 5);
    expect(projectMomentum(0)).toBe(0);
    expect(projectMomentum(500, 1)).toBe(0);
  });
});

describe("dragWithRubberband", () => {
  it("tracks 1:1 inside the range", () => {
    expect(dragWithRubberband(40, -112, 112, 112, true)).toBe(40);
  });

  it("rubber-bands past max and clamps when disabled", () => {
    const past = dragWithRubberband(200, -112, 112, 112, true);
    expect(past).toBeGreaterThan(112);
    expect(past).toBeLessThan(200);
    expect(dragWithRubberband(200, -112, 112, 112, false)).toBe(112);
  });
});

describe("velocityPxPerSec", () => {
  it("reads px/s from the sample window", () => {
    expect(velocityPxPerSec([])).toBe(0);
    expect(
      velocityPxPerSec([
        { t: 0, p: 0 },
        { t: 100, p: 50 },
      ]),
    ).toBe(500);
  });

  it("caps the sample window", () => {
    let samples: { t: number; p: number }[] = [];
    for (let i = 0; i < 8; i++) {
      samples = pushMotionSample(samples, i * 10, i, 5);
    }
    expect(samples).toHaveLength(5);
    expect(samples[0]?.t).toBe(30);
  });
});

describe("resolveDirectionalCommit", () => {
  it("commits from projected rest past threshold", () => {
    expect(
      resolveDirectionalCommit({
        position: 80,
        velocity: 0,
        threshold: 72,
      }),
    ).toBe("positive");
    expect(
      resolveDirectionalCommit({
        position: -80,
        velocity: 0,
        threshold: 72,
      }),
    ).toBe("negative");
  });

  it("lets a short flick commit in the travel direction", () => {
    expect(
      resolveDirectionalCommit({
        position: 30,
        velocity: 600,
        threshold: 72,
      }),
    ).toBe("positive");
  });

  it("uses velocity sign to reverse a near-threshold drag", () => {
    expect(
      resolveDirectionalCommit({
        position: 80,
        velocity: -600,
        threshold: 72,
      }),
    ).toBe("rest");
  });

  it("stays at rest when projection is short", () => {
    expect(
      resolveDirectionalCommit({
        position: 20,
        velocity: 0,
        threshold: 72,
      }),
    ).toBe("rest");
  });
});

describe("resolveSheetDismiss", () => {
  it("dismisses on a downward flick even from a small drag", () => {
    expect(
      resolveSheetDismiss({
        positionY: 40,
        velocityY: 700,
        sheetHeight: 500,
      }),
    ).toBe(true);
  });

  it("cancels on an upward flick", () => {
    expect(
      resolveSheetDismiss({
        positionY: 200,
        velocityY: -700,
        sheetHeight: 500,
      }),
    ).toBe(false);
  });

  it("dismisses a top sheet on an upward flick", () => {
    expect(
      resolveSheetDismiss({
        positionY: -40,
        velocityY: -700,
        sheetHeight: 500,
        edge: "negative",
      }),
    ).toBe(true);
    expect(
      resolveSheetDismiss({
        positionY: -200,
        velocityY: 700,
        sheetHeight: 500,
        edge: "negative",
      }),
    ).toBe(false);
  });

  it("uses projected rest vs 30% of height when velocity is quiet", () => {
    expect(
      resolveSheetDismiss({
        positionY: 200,
        velocityY: 0,
        sheetHeight: 500,
      }),
    ).toBe(true);
    expect(
      resolveSheetDismiss({
        positionY: 80,
        velocityY: 0,
        sheetHeight: 500,
      }),
    ).toBe(false);
  });
});

describe("readPresentationTranslate", () => {
  it("parses matrix / translate / none on both axes", () => {
    expect(readPresentationTranslateY("none")).toBe(0);
    expect(readPresentationTranslateX("none")).toBe(0);
    expect(readPresentationTranslateY("translateY(24px)")).toBe(24);
    expect(readPresentationTranslateX("translateX(-40px)")).toBe(-40);
    expect(readPresentationTranslateX("matrix(1, 0, 0, 1, -18, 18)")).toBe(-18);
    expect(readPresentationTranslateY("matrix(1, 0, 0, 1, -18, 18)")).toBe(18);
    expect(
      readPresentationTranslateY(
        "matrix3d(1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 42, 0, 1)",
      ),
    ).toBe(42);
  });
});

describe("overlayOpacityForSheetDrag", () => {
  it("fades 1 → 0 across the sheet height", () => {
    expect(overlayOpacityForSheetDrag(0, 400)).toBe(1);
    expect(overlayOpacityForSheetDrag(200, 400)).toBe(0.5);
    expect(overlayOpacityForSheetDrag(-200, 400)).toBe(0.5);
    expect(overlayOpacityForSheetDrag(400, 400)).toBe(0);
    expect(overlayOpacityForSheetDrag(800, 400)).toBe(0);
  });
});
