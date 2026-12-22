import { describe, expect, it } from "vitest";

import {
  childStartInScrollContent,
  nextInlineScrollLeftToRevealChild,
  resolveHorizontalScrollOverflowHint,
} from "@/lib/captain/core/scroll-hint-shared";

describe("resolveHorizontalScrollOverflowHint", () => {
  it("returns none when content fits", () => {
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 0,
        scrollWidth: 200,
        clientWidth: 200,
      }),
    ).toBe("none");
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 0,
        scrollWidth: 200,
        clientWidth: 201,
      }),
    ).toBe("none");
  });

  it("fades the end when overflowing at the start", () => {
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 0,
        scrollWidth: 400,
        clientWidth: 200,
      }),
    ).toBe("end");
  });

  it("fades the start when scrolled to the end", () => {
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 200,
        scrollWidth: 400,
        clientWidth: 200,
      }),
    ).toBe("start");
  });

  it("fades both edges in the middle", () => {
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 80,
        scrollWidth: 400,
        clientWidth: 200,
      }),
    ).toBe("both");
  });

  it("treats sub-pixel rest as flush", () => {
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 0.4,
        scrollWidth: 400,
        clientWidth: 200,
      }),
    ).toBe("end");
    expect(
      resolveHorizontalScrollOverflowHint({
        scrollLeft: 199.6,
        scrollWidth: 400,
        clientWidth: 200,
      }),
    ).toBe("start");
  });
});

describe("childStartInScrollContent", () => {
  it("adds scrollLeft to the viewport delta", () => {
    expect(
      childStartInScrollContent({
        containerLeft: 16,
        childLeft: 80,
        scrollLeft: 40,
      }),
    ).toBe(104);
  });
});

describe("nextInlineScrollLeftToRevealChild", () => {
  const frame = {
    clientWidth: 200,
    scrollWidth: 400,
  };

  it("is a no-op when the child is already inside the padded view", () => {
    expect(
      nextInlineScrollLeftToRevealChild({
        ...frame,
        scrollLeft: 0,
        childStart: 20,
        childSize: 50,
        paddingEnd: 28,
      }),
    ).toBe(0);
  });

  it("scrolls right so the child clears the end fade", () => {
    expect(
      nextInlineScrollLeftToRevealChild({
        ...frame,
        scrollLeft: 0,
        childStart: 180,
        childSize: 50,
        paddingEnd: 28,
      }),
    ).toBe(58);
  });

  it("scrolls left so a clipped child clears the start fade", () => {
    expect(
      nextInlineScrollLeftToRevealChild({
        ...frame,
        scrollLeft: 80,
        childStart: 10,
        childSize: 50,
        paddingStart: 28,
      }),
    ).toBe(0);
  });

  it("clamps to the scroll range", () => {
    expect(
      nextInlineScrollLeftToRevealChild({
        ...frame,
        scrollLeft: 0,
        childStart: 360,
        childSize: 50,
        paddingEnd: 28,
      }),
    ).toBe(200);
  });
});
