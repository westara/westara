import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDb = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  withServiceDb: (...args: unknown[]) => withServiceDb(...args),
}));

import { demoOwnerSkipsVendor } from "@/lib/demo/demo-vendor-guard";

describe("demoOwnerSkipsVendor", () => {
  beforeEach(() => {
    withServiceDb.mockReset();
  });

  it("skips a demo login before any vendor call", async () => {
    withServiceDb.mockResolvedValue([
      { email: "demo-empty@example.com", householdIsDemo: false },
    ]);
    await expect(demoOwnerSkipsVendor("user_demo")).resolves.toBe(true);
  });

  it("skips a real email on an is_demo household", async () => {
    withServiceDb.mockResolvedValue([
      { email: "captain@example.test", householdIsDemo: true },
    ]);
    await expect(demoOwnerSkipsVendor("user_member")).resolves.toBe(true);
  });

  it("does not skip a normal captain", async () => {
    withServiceDb.mockResolvedValue([
      { email: "captain@example.test", householdIsDemo: false },
    ]);
    await expect(demoOwnerSkipsVendor("user_1")).resolves.toBe(false);
  });

  it("fails closed when the lookup throws", async () => {
    withServiceDb.mockRejectedValue(new Error("db down"));
    await expect(demoOwnerSkipsVendor("user_1")).resolves.toBe(true);
  });
});
