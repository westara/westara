import { describe, expect, it, vi } from "vitest";

import {
  runWebhookIdempotencyFlow,
  WebhookClaimInFlightError,
} from "./webhook-idempotency-shared";

describe("runWebhookIdempotencyFlow", () => {
  it("no-ops when already processed", async () => {
    const handle = vi.fn();
    const claim = vi.fn();
    await runWebhookIdempotencyFlow("evt_1", {
      isProcessed: async () => true,
      resolveDeployment: async () => ({ id: "d1" }),
      claim,
      release: vi.fn(),
      onUnroutable: vi.fn(),
      handle,
    });
    expect(claim).not.toHaveBeenCalled();
    expect(handle).not.toHaveBeenCalled();
  });

  it("does not claim unroutable events", async () => {
    const onUnroutable = vi.fn();
    const claim = vi.fn();
    await runWebhookIdempotencyFlow("evt_2", {
      isProcessed: async () => false,
      resolveDeployment: async () => null,
      claim,
      release: vi.fn(),
      onUnroutable,
      handle: vi.fn(),
    });
    expect(onUnroutable).toHaveBeenCalledWith("evt_2");
    expect(claim).not.toHaveBeenCalled();
  });

  it("claims, handles, and keeps claim on success", async () => {
    const release = vi.fn();
    const handle = vi.fn(async () => undefined);
    await runWebhookIdempotencyFlow("evt_3", {
      isProcessed: async () => false,
      resolveDeployment: async () => ({ id: "saas" }),
      claim: async () => true,
      release,
      onUnroutable: vi.fn(),
      handle,
    });
    expect(handle).toHaveBeenCalledWith({ id: "saas" });
    expect(release).not.toHaveBeenCalled();
  });

  it("releases claim when handle throws so Stripe can retry", async () => {
    const release = vi.fn();
    await expect(
      runWebhookIdempotencyFlow("evt_4", {
        isProcessed: async () => false,
        resolveDeployment: async () => ({ id: "saas" }),
        claim: async () => true,
        release,
        onUnroutable: vi.fn(),
        handle: async () => {
          throw new Error("boom");
        },
      }),
    ).rejects.toThrow("boom");
    expect(release).toHaveBeenCalledWith("evt_4");
  });

  it("skips handle when claim loses the race", async () => {
    const handle = vi.fn();
    await runWebhookIdempotencyFlow("evt_5", {
      isProcessed: async () => false,
      resolveDeployment: async () => ({ id: "saas" }),
      claim: async () => false,
      release: vi.fn(),
      onUnroutable: vi.fn(),
      handle,
    });
    expect(handle).not.toHaveBeenCalled();
  });

  it("marks processed only after a successful handle", async () => {
    const markProcessed = vi.fn(async () => undefined);
    await runWebhookIdempotencyFlow("evt_6", {
      isProcessed: async () => false,
      resolveDeployment: async () => "saas",
      claim: async () => true,
      release: vi.fn(),
      markProcessed,
      onUnroutable: vi.fn(),
      handle: async () => undefined,
    });
    expect(markProcessed).toHaveBeenCalledWith("evt_6");

    markProcessed.mockClear();
    await expect(
      runWebhookIdempotencyFlow("evt_7", {
        isProcessed: async () => false,
        resolveDeployment: async () => "saas",
        claim: async () => true,
        release: vi.fn(),
        markProcessed,
        onUnroutable: vi.fn(),
        handle: async () => {
          throw new Error("boom");
        },
      }),
    ).rejects.toThrow("boom");
    expect(markProcessed).not.toHaveBeenCalled();
  });

  it("throws instead of acking when another worker holds a fresh claim", async () => {
    const handle = vi.fn();
    await expect(
      runWebhookIdempotencyFlow("evt_8", {
        isProcessed: async () => false,
        resolveDeployment: async () => "saas",
        claim: async () => "in_flight",
        release: vi.fn(),
        onUnroutable: vi.fn(),
        handle,
      }),
    ).rejects.toBeInstanceOf(WebhookClaimInFlightError);
    expect(handle).not.toHaveBeenCalled();
  });
});
