import { describe, expect, it, vi } from "vitest";

import { runWebhookIdempotencyFlow } from "@/lib/billing/webhook-idempotency-shared";

describe("runWebhookIdempotencyFlow", () => {
  it("skips when event is already processed", async () => {
    const handle = vi.fn();
    await runWebhookIdempotencyFlow("evt_1", {
      isProcessed: async () => true,
      resolveDeployment: async () => "saas",
      claim: async () => true,
      release: async () => {},
      onUnroutable: vi.fn(),
      handle,
    });
    expect(handle).not.toHaveBeenCalled();
  });

  it("does not claim unroutable events", async () => {
    const claim = vi.fn();
    const onUnroutable = vi.fn();
    await runWebhookIdempotencyFlow("evt_2", {
      isProcessed: async () => false,
      resolveDeployment: async () => null,
      claim,
      release: async () => {},
      onUnroutable,
      handle: vi.fn(),
    });
    expect(onUnroutable).toHaveBeenCalledWith("evt_2");
    expect(claim).not.toHaveBeenCalled();
  });

  it("releases claim when handler throws", async () => {
    const release = vi.fn();
    await expect(
      runWebhookIdempotencyFlow("evt_3", {
        isProcessed: async () => false,
        resolveDeployment: async () => "saas",
        claim: async () => true,
        release,
        onUnroutable: vi.fn(),
        handle: async () => {
          throw new Error("sync failed");
        },
      }),
    ).rejects.toThrow("sync failed");
    expect(release).toHaveBeenCalledWith("evt_3");
  });

  it("runs handler when claim succeeds", async () => {
    const handle = vi.fn();
    await runWebhookIdempotencyFlow("evt_4", {
      isProcessed: async () => false,
      resolveDeployment: async () => "sovereign",
      claim: async () => true,
      release: async () => {},
      onUnroutable: vi.fn(),
      handle,
    });
    expect(handle).toHaveBeenCalledWith("sovereign");
  });
});
