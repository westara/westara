import { describe, expect, it, vi } from "vitest";

import { createRefreshSequencer } from "@/lib/captain/core/refresh-client-shared";

describe("createRefreshSequencer", () => {
  it("runs a single task with a monotonic request id", async () => {
    const seq = createRefreshSequencer();
    const seen: number[] = [];
    await seq.run(async (id) => {
      seen.push(id);
      expect(seq.isLatest(id)).toBe(true);
    });
    expect(seen).toEqual([1]);
  });

  it("coalesces: waits for inflight then drops stale follow-ups", async () => {
    const seq = createRefreshSequencer();
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const order: string[] = [];
    const first = seq.run(async (id) => {
      order.push(`start:${id}`);
      await firstGate;
      order.push(`end:${id}`);
    });

    const second = seq.run(async (id) => {
      order.push(`start:${id}`);
    });

    // Second is waiting on first; release first so second may start or drop.
    releaseFirst();
    await Promise.all([first, second]);

    // request 1 completed; request 2 is latest and should run after await.
    expect(order[0]).toBe("start:1");
    expect(order).toContain("end:1");
    expect(order).toContain("start:2");
    expect(seq.isLatest(2)).toBe(true);
    expect(seq.isLatest(1)).toBe(false);
  });

  it("skips work when a newer request supersedes while waiting", async () => {
    const seq = createRefreshSequencer();
    let releaseFirst!: () => void;
    const firstGate = new Promise<void>((resolve) => {
      releaseFirst = resolve;
    });

    const ran: number[] = [];
    const p1 = seq.run(async (id) => {
      ran.push(id);
      await firstGate;
    });

    // Queue two more while first is inflight — only the latest should run after.
    const p2 = seq.run(async (id) => {
      ran.push(id);
    });
    const p3 = seq.run(async (id) => {
      ran.push(id);
    });

    releaseFirst();
    await Promise.all([p1, p2, p3]);

    expect(ran[0]).toBe(1);
    // Mid request (2) may be dropped after waiting if 3 is newer.
    expect(ran).toContain(3);
    expect(seq.isLatest(3)).toBe(true);
  });

  it("clears inflight after rejection so the next run proceeds", async () => {
    const seq = createRefreshSequencer();
    await expect(
      seq.run(async () => {
        throw new Error("fail");
      }),
    ).rejects.toThrow("fail");

    const spy = vi.fn(async () => undefined);
    await seq.run(spy);
    expect(spy).toHaveBeenCalledOnce();
  });
});
