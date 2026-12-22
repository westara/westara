import { describe, expect, it } from "vitest";

import {
  OPS_AUTH_ENABLE_APPLE_STEPS,
  OPS_AUTH_ENABLE_GOOGLE_STEPS,
  OPS_AUTH_KILL_LINES,
} from "@/lib/ops/ops-auth-enable-runbook-shared";

describe("ops-auth-enable-runbook-shared", () => {
  it("keeps unique Google and Apple step ids", () => {
    const ids = [
      ...OPS_AUTH_ENABLE_GOOGLE_STEPS,
      ...OPS_AUTH_ENABLE_APPLE_STEPS,
    ].map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(OPS_AUTH_ENABLE_GOOGLE_STEPS.length).toBeGreaterThanOrEqual(4);
    expect(OPS_AUTH_ENABLE_APPLE_STEPS.length).toBeGreaterThanOrEqual(3);
    expect(OPS_AUTH_KILL_LINES.length).toBeGreaterThanOrEqual(3);
    expect(OPS_AUTH_ENABLE_GOOGLE_STEPS.some((s) => s.id === "google-on")).toBe(
      true,
    );
    expect(OPS_AUTH_ENABLE_APPLE_STEPS.some((s) => s.id === "apple-on")).toBe(
      true,
    );
  });

  it("does not tell operators to store secrets in Ops", () => {
    const blob = [
      ...OPS_AUTH_ENABLE_GOOGLE_STEPS,
      ...OPS_AUTH_ENABLE_APPLE_STEPS,
    ]
      .map((step) => `${step.title} ${step.detail}`)
      .join("\n");
    expect(blob.toLowerCase()).toMatch(/vercel/);
    expect(blob.toLowerCase()).not.toMatch(/paste the secret into ops/);
  });
});
