import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const withServiceDb = vi.hoisted(() => vi.fn());

vi.mock("@/lib/db", () => ({
  withServiceDb: (...args: unknown[]) => withServiceDb(...args),
}));

import { refuseDemoSubscription } from "./refuse-demo-billing";

describe("refuseDemoSubscription", () => {
  beforeEach(() => {
    withServiceDb.mockReset();
  });

  it("throws DEMO_BILLING_BLOCKED for a demo login", async () => {
    withServiceDb.mockResolvedValue([{ email: "demo-solo-paid@example.com" }]);
    await expect(refuseDemoSubscription("user_demo")).rejects.toMatchObject({
      message: "DEMO_BILLING_BLOCKED",
    });
  });

  it("allows a normal captain email", async () => {
    withServiceDb.mockResolvedValue([{ email: "captain@example.test" }]);
    await expect(refuseDemoSubscription("user_1")).resolves.toBeUndefined();
  });

  it("blocks a normal email that belongs to an is_demo household", async () => {
    withServiceDb.mockResolvedValue([
      { email: "captain@example.test", householdIsDemo: true },
    ]);
    await expect(refuseDemoSubscription("user_1")).rejects.toMatchObject({
      message: "DEMO_BILLING_BLOCKED",
    });
  });

  it("allows a normal email when householdIsDemo is absent", async () => {
    withServiceDb.mockResolvedValue([{ email: "captain@example.test" }]);
    await expect(refuseDemoSubscription("user_2")).resolves.toBeUndefined();
  });
});
