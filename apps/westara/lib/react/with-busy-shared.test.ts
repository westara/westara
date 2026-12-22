import { describe, expect, it, vi } from "vitest";

import { withBusy, withBusyKey, withBusySet } from "./with-busy-shared";

describe("withBusy", () => {
  it("sets busy true before work and false after success", async () => {
    const setBusy = vi.fn();
    const order: string[] = [];

    await withBusy(setBusy, async () => {
      order.push("work");
      expect(setBusy).toHaveBeenCalledWith(true);
    });

    expect(order).toEqual(["work"]);
    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("clears busy after work throws", async () => {
    const setBusy = vi.fn();

    await expect(
      withBusy(setBusy, async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("clears busy when work returns early", async () => {
    const setBusy = vi.fn();

    await withBusy(setBusy, async () => {
      return;
    });

    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("skips clear when shouldClear returns false", async () => {
    const setBusy = vi.fn();

    await withBusy(
      setBusy,
      async () => {
        /* stale generation */
      },
      { shouldClear: () => false },
    );

    expect(setBusy.mock.calls).toEqual([[true]]);
  });

  it("clears when shouldClear returns true", async () => {
    const setBusy = vi.fn();

    await withBusy(setBusy, async () => {}, { shouldClear: () => true });

    expect(setBusy.mock.calls).toEqual([[true], [false]]);
  });

  it("returns the work result", async () => {
    const setBusy = vi.fn();
    const value = await withBusy(setBusy, async () => 42);
    expect(value).toBe(42);
  });
});

describe("withBusyKey", () => {
  it("sets the key while work runs and null after", async () => {
    const setBusyKey = vi.fn();

    await withBusyKey(setBusyKey, "conn-1", async () => {
      expect(setBusyKey).toHaveBeenCalledWith("conn-1");
    });

    expect(setBusyKey.mock.calls).toEqual([["conn-1"], [null]]);
  });

  it("clears the key when work throws", async () => {
    const setBusyKey = vi.fn();

    await expect(
      withBusyKey(setBusyKey, "conn-1", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect(setBusyKey.mock.calls).toEqual([["conn-1"], [null]]);
  });
});

describe("withBusySet", () => {
  it("adds and removes only the in-flight key", async () => {
    let keys = new Set<string>(["a"]);
    const setKeys = (update: (prev: ReadonlySet<string>) => Set<string>) => {
      keys = update(keys);
    };

    await withBusySet(setKeys, "b", async () => {
      expect([...keys].sort()).toEqual(["a", "b"]);
    });

    expect([...keys]).toEqual(["a"]);
  });

  it("removes the key when work throws", async () => {
    let keys = new Set<string>();
    const setKeys = (update: (prev: ReadonlySet<string>) => Set<string>) => {
      keys = update(keys);
    };

    await expect(
      withBusySet(setKeys, "a", async () => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    expect([...keys]).toEqual([]);
  });
});
