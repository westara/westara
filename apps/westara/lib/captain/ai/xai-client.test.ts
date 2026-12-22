/**
 * Wire-level guard: every model from `createCaptainXaiProvider` hits the xAI
 * Responses API with `store: false` in the JSON body (no xAI call is made —
 * `fetch` is stubbed and answers 400).
 */
import { generateText, streamText } from "ai";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { createCaptainXaiProvider } from "@/lib/captain/ai/xai-client";

type Captured = { url: string; body: Record<string, unknown> };
let captured: Captured[] = [];

beforeEach(() => {
  captured = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      captured.push({
        url: String(input),
        body: JSON.parse(String(init?.body ?? "{}")),
      });
      return new Response(
        JSON.stringify({ error: { message: "stubbed", code: "stub" } }),
        { status: 400, headers: { "content-type": "application/json" } },
      );
    }),
  );
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const model = () =>
  createCaptainXaiProvider("xai-test-key-not-real-000000")("grok-4.3");

describe("createCaptainXaiProvider", () => {
  it("generateText → /v1/responses with store:false", async () => {
    await expect(
      generateText({ model: model(), prompt: "hi", maxRetries: 0 }),
    ).rejects.toThrow();
    expect(captured).toHaveLength(1);
    expect(captured[0]?.url).toMatch(/\/v1\/responses$/);
    expect(captured[0]?.body.store).toBe(false);
  });

  it("streamText → /v1/responses with store:false", async () => {
    const errors: unknown[] = [];
    const result = streamText({
      model: model(),
      prompt: "hi",
      maxRetries: 0,
      onError: ({ error }) => {
        errors.push(error);
      },
    });
    await result.consumeStream();
    expect(errors.length).toBeGreaterThan(0);
    expect(captured).toHaveLength(1);
    expect(captured[0]?.url).toMatch(/\/v1\/responses$/);
    expect(captured[0]?.body.store).toBe(false);
  });

  it("overrides a per-call store:true and keeps other xAI options", async () => {
    await expect(
      generateText({
        model: model(),
        prompt: "hi",
        maxRetries: 0,
        providerOptions: { xai: { store: true, reasoningEffort: "low" } },
      }),
    ).rejects.toThrow();
    expect(captured[0]?.body.store).toBe(false);
    expect(captured[0]?.body.reasoning).toMatchObject({ effort: "low" });
  });

  it("sends store:false even without any per-call providerOptions", async () => {
    await expect(
      generateText({ model: model(), prompt: "hi", maxRetries: 0 }),
    ).rejects.toThrow();
    expect(captured[0]?.body).toHaveProperty("store", false);
    expect(captured[0]?.body).not.toHaveProperty("previous_response_id");
  });
});
