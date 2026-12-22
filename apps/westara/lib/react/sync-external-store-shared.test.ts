import { describe, expect, it } from "vitest";

import { createKeyedObjectSnapshotCache } from "./sync-external-store-shared";

describe("createKeyedObjectSnapshotCache", () => {
  it("returns the empty singleton for server and empty client reads", () => {
    const empty = { n: 0 };
    const stored = empty;
    const cache = createKeyedObjectSnapshotCache(
      () => stored,
      (v) => String(v.n),
      empty,
    );

    expect(cache.getServerSnapshot()).toBe(empty);
    expect(cache.getServerSnapshot()).toBe(cache.getServerSnapshot());
    expect(cache.getClientSnapshot()).toBe(empty);
    expect(cache.getClientSnapshot()).toBe(cache.getClientSnapshot());
  });

  it("keeps client snapshot identity until the key changes", () => {
    const empty = { n: 0 };
    let stored = empty;
    const cache = createKeyedObjectSnapshotCache(
      () => stored,
      (v) => String(v.n),
      empty,
    );

    stored = { n: 1 };
    const a = cache.getClientSnapshot();
    const b = cache.getClientSnapshot();
    expect(a).toBe(b);
    expect(a).not.toBe(empty);
    expect(a.n).toBe(1);

    stored = { n: 1 }; // new object, same key
    expect(cache.getClientSnapshot()).toBe(a);

    stored = { n: 2 };
    const c = cache.getClientSnapshot();
    expect(c).not.toBe(a);
    expect(c.n).toBe(2);
  });
});
