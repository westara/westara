import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  CAPTAIN_SAVE_SUCCESS_EVENT,
  captainCelebrateSave,
} from "@/lib/captain/core/success-feedback-shared";

describe("captainCelebrateSave", () => {
  const listeners = new Map<string, Set<EventListener>>();

  beforeEach(() => {
    listeners.clear();
    vi.stubGlobal("window", {
      dispatchEvent: (event: Event) => {
        for (const fn of listeners.get(event.type) ?? []) {
          fn(event);
        }
        return true;
      },
      addEventListener: (type: string, fn: EventListener) => {
        const set = listeners.get(type) ?? new Set<EventListener>();
        set.add(fn);
        listeners.set(type, set);
      },
      removeEventListener: (type: string, fn: EventListener) => {
        listeners.get(type)?.delete(fn);
      },
    });
    vi.stubGlobal("navigator", { vibrate: vi.fn() });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("dispatches save-success event", () => {
    const handler = vi.fn();
    window.addEventListener(CAPTAIN_SAVE_SUCCESS_EVENT, handler);
    captainCelebrateSave({ haptic: false });
    expect(handler).toHaveBeenCalledTimes(1);
  });

  it("includes pulse target in event detail when set", () => {
    const handler = vi.fn();
    window.addEventListener(CAPTAIN_SAVE_SUCCESS_EVENT, handler);
    captainCelebrateSave({ haptic: false, pulseTarget: "import-fab" });
    const event = handler.mock.calls[0]?.[0] as CustomEvent<{
      pulseTarget?: string;
    }>;
    expect(event.detail?.pulseTarget).toBe("import-fab");
  });
});
