import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  getOverviewInboxNowSnapshot,
  subscribeOverviewInboxNow,
} from "@/hooks/use-overview-inbox-now-ms";

describe("subscribeOverviewInboxNow", () => {
  beforeEach(() => {
    vi.stubGlobal("window", {
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      setInterval: vi.fn(() => 1),
      clearInterval: vi.fn(),
    });
    vi.stubGlobal("document", {
      visibilityState: "visible",
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("ticks on focus, visibility when visible, and on an interval", () => {
    const onChange = vi.fn();
    const cleanup = subscribeOverviewInboxNow(onChange);
    expect(window.addEventListener).toHaveBeenCalledWith(
      "focus",
      expect.any(Function),
    );
    expect(document.addEventListener).toHaveBeenCalledWith(
      "visibilitychange",
      expect.any(Function),
    );
    expect(window.setInterval).toHaveBeenCalledWith(
      expect.any(Function),
      60_000,
    );

    const focusHandler = vi
      .mocked(window.addEventListener)
      .mock.calls.find((call) => call[0] === "focus")?.[1] as () => void;
    focusHandler();
    expect(onChange).toHaveBeenCalledTimes(1);

    const visHandler = vi
      .mocked(document.addEventListener)
      .mock.calls.find(
        (call) => call[0] === "visibilitychange",
      )?.[1] as () => void;
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "hidden",
    });
    visHandler();
    expect(onChange).toHaveBeenCalledTimes(1);
    Object.defineProperty(document, "visibilityState", {
      configurable: true,
      value: "visible",
    });
    visHandler();
    expect(onChange).toHaveBeenCalledTimes(2);

    cleanup();
    expect(window.removeEventListener).toHaveBeenCalled();
    expect(document.removeEventListener).toHaveBeenCalled();
    expect(window.clearInterval).toHaveBeenCalledWith(1);
  });

  it("keeps a stable snapshot between ticks so React does not loop", () => {
    const nowSpy = vi.spyOn(Date, "now");
    nowSpy.mockReturnValue(1_000);
    const first = getOverviewInboxNowSnapshot();
    nowSpy.mockReturnValue(2_000);
    expect(getOverviewInboxNowSnapshot()).toBe(first);
    const onChange = vi.fn();
    subscribeOverviewInboxNow(onChange);
    const focusTick = vi
      .mocked(window.addEventListener)
      .mock.calls.find(([type]) => type === "focus")?.[1] as () => void;
    nowSpy.mockReturnValue(3_000);
    focusTick();
    expect(onChange).toHaveBeenCalled();
    expect(getOverviewInboxNowSnapshot()).toBe(3_000);
    nowSpy.mockRestore();
  });
});
