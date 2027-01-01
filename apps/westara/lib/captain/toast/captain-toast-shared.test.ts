import { describe, expect, it } from "vitest";

import {
  CAPTAIN_TOAST_DURATION_MS,
  CAPTAIN_TOAST_GAP_PX,
  CAPTAIN_TOAST_ID,
  CAPTAIN_TOAST_OFFSET_PX,
  CAPTAIN_TOAST_PERSIST,
  CAPTAIN_TOAST_TOP_OFFSET,
  CAPTAIN_TOAST_VISIBLE,
  CAPTAIN_TOASTER_LIST_SELECTOR,
  captainToastCloseButton,
  captainToastCloseButtonForType,
  captainToastListFromEventTarget,
  captainToastShouldSwallowLeave,
} from "@/lib/captain/toast/captain-toast-shared";

describe("captain-toast-shared", () => {
  it("gives quiet toasts a mobile reading budget and persists errors", () => {
    expect(CAPTAIN_TOAST_DURATION_MS.success).toBe(5_000);
    expect(CAPTAIN_TOAST_DURATION_MS.message).toBe(6_500);
    expect(CAPTAIN_TOAST_DURATION_MS.info).toBe(6_500);
    expect(CAPTAIN_TOAST_DURATION_MS.bridgeAck).toBe(7_000);
    expect(CAPTAIN_TOAST_DURATION_MS.warning).toBe(10_000);
    expect(CAPTAIN_TOAST_DURATION_MS.undo).toBe(12_000);
    expect(CAPTAIN_TOAST_DURATION_MS.alert).toBe(12_000);
    expect(CAPTAIN_TOAST_DURATION_MS.error).toBe(CAPTAIN_TOAST_PERSIST);
    expect(CAPTAIN_TOAST_DURATION_MS.success).toBeLessThan(
      CAPTAIN_TOAST_DURATION_MS.warning,
    );
    expect(CAPTAIN_TOAST_DURATION_MS.warning).toBeLessThan(
      CAPTAIN_TOAST_DURATION_MS.error,
    );
  });

  it("shows close on anything the user must read or tap", () => {
    expect(captainToastCloseButtonForType("success")).toBe(false);
    expect(captainToastCloseButtonForType("loading")).toBe(false);
    expect(captainToastCloseButtonForType("message")).toBe(true);
    expect(captainToastCloseButtonForType("info")).toBe(true);
    expect(captainToastCloseButtonForType("warning")).toBe(true);
    expect(captainToastCloseButtonForType("error")).toBe(true);
    expect(captainToastCloseButtonForType("undo")).toBe(true);
    expect(captainToastCloseButton({ type: "success", hasAction: true })).toBe(
      true,
    );
  });

  it("exports stable stack policy and the top offset below the header", () => {
    expect(CAPTAIN_TOAST_VISIBLE).toBe(2);
    expect(CAPTAIN_TOAST_GAP_PX).toBe(10);
    expect(CAPTAIN_TOAST_OFFSET_PX).toBe(16);
    expect(CAPTAIN_TOAST_TOP_OFFSET).toBe(
      "calc(var(--captain-shell-header-height, 4rem) + var(--captain-toast-banner-height, 0px) + env(safe-area-inset-top, 0px) + var(--captain-ios-header-feather, 0px) + 0.75rem)",
    );
    expect(CAPTAIN_TOAST_ID.undo).toBe("captain-undo");
  });

  it("resolves the toaster list from an element or a text node", () => {
    const list = {
      closest: (sel: string) =>
        sel === CAPTAIN_TOASTER_LIST_SELECTOR
          ? (list as unknown as HTMLElement)
          : null,
    };
    const text = { nodeType: 3, parentElement: list };
    expect(
      captainToastListFromEventTarget(list as unknown as EventTarget),
    ).toBe(list);
    expect(
      captainToastListFromEventTarget(text as unknown as EventTarget),
    ).toBe(list);
    expect(captainToastListFromEventTarget(null)).toBeNull();
  });

  it("swallows leave only while the hold is inside the toaster", () => {
    const inside = { nodeType: 1 };
    const outside = { nodeType: 1 };
    const list = {
      contains: (node: Node) => node === (inside as unknown as Node),
    };
    expect(
      captainToastShouldSwallowLeave({
        held: true,
        list,
        target: inside as unknown as EventTarget,
      }),
    ).toBe(true);
    expect(
      captainToastShouldSwallowLeave({
        held: true,
        list,
        target: outside as unknown as EventTarget,
      }),
    ).toBe(false);
    expect(
      captainToastShouldSwallowLeave({
        held: false,
        list,
        target: inside as unknown as EventTarget,
      }),
    ).toBe(false);
  });
});
