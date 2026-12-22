import { describe, expect, it } from "vitest";

import { createSilentRefreshGate } from "@/lib/captain/account-aggregation/finapi-silent-refresh-shared";

describe("createSilentRefreshGate", () => {
  it("replays a finished pull inside the TTL and skips a new attempt", async () => {
    const gate = createSilentRefreshGate(120_000);
    let calls = 0;
    const first = await gate.run("u:bank", 1_000, async () => {
      calls += 1;
      return { result: "updated", cache: true };
    });
    const second = await gate.run("u:bank", 2_000, async () => {
      calls += 1;
      return { result: "unchanged", cache: false };
    });
    expect(first).toBe("updated");
    expect(second).toBe("updated");
    expect(calls).toBe(1);
  });

  it("retries after a timeout or throw that must not start the TTL", async () => {
    const gate = createSilentRefreshGate(120_000);
    let calls = 0;
    const first = await gate.run("u:bank", 1_000, async () => {
      calls += 1;
      return { result: "unchanged", cache: false };
    });
    const second = await gate.run("u:bank", 2_000, async () => {
      calls += 1;
      return { result: "updated", cache: true };
    });
    expect(first).toBe("unchanged");
    expect(second).toBe("updated");
    expect(calls).toBe(2);
  });

  it("lets remotes 2–N wait on the same in-flight pull", async () => {
    const gate = createSilentRefreshGate(120_000);
    let calls = 0;
    let release!: (value: { result: "updated"; cache: true }) => void;
    const blocked = new Promise<{ result: "updated"; cache: true }>(
      (resolve) => {
        release = resolve;
      },
    );
    const first = gate.run("u:bank", 1_000, async () => {
      calls += 1;
      return blocked;
    });
    const second = gate.run("u:bank", 1_000, async () => {
      calls += 1;
      return { result: "unchanged", cache: false };
    });
    release({ result: "updated", cache: true });
    expect(await Promise.all([first, second])).toEqual(["updated", "updated"]);
    expect(calls).toBe(1);
  });
});
