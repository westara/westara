import { readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const enabled = vi.fn<() => boolean>();
const withPolicy = vi.fn(async (fn: () => unknown) => fn());

vi.mock("@/lib/captain/ibkr-connect/ibkr-connect-enabled", () => ({
  isIbkrConnectNewConnectsEnabled: () => enabled(),
}));
vi.mock("@/lib/ops/platform-runtime-settings", () => ({
  withPlatformPolicy: (fn: () => unknown) => withPolicy(fn),
}));

import { resolveIbkrConnectOfferedForShell } from "./ibkr-connect-shell";

const LOCALES = [
  "en",
  "de",
  "es",
  "fr",
  "it",
  "pt",
  "nl",
  "da",
  "pl",
  "el",
  "ru",
] as const;

describe("resolveIbkrConnectOfferedForShell", () => {
  beforeEach(() => {
    enabled.mockReset();
    withPolicy.mockClear();
  });

  it("follows the warmed Ops / env IBKR new-connects policy", async () => {
    enabled.mockReturnValue(true);
    await expect(resolveIbkrConnectOfferedForShell()).resolves.toBe(true);
    enabled.mockReturnValue(false);
    await expect(resolveIbkrConnectOfferedForShell()).resolves.toBe(false);
    expect(withPolicy).toHaveBeenCalledTimes(2);
  });

  it("fails closed when the policy read throws", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    withPolicy.mockRejectedValueOnce(new Error("neon blip"));
    await expect(resolveIbkrConnectOfferedForShell()).resolves.toBe(false);
    spy.mockRestore();
  });
});

describe("bar.refreshBookHolenHint copy", () => {
  it.each(LOCALES)("%s: only the IBKR variant names IBKR", (locale) => {
    const raw = readFileSync(
      path.join(process.cwd(), "messages", `${locale}.json`),
      "utf8",
    );
    const bar = (
      JSON.parse(raw) as {
        bridge: { bar: Record<string, string | undefined> };
      }
    ).bridge.bar;
    expect(bar.refreshBookHolenHint).toContain("IBKR");
    expect(bar.refreshBookHolenHintNoIbkr).toBeTruthy();
    expect(bar.refreshBookHolenHintNoIbkr).not.toContain("IBKR");
    expect(bar.refreshBookHolenHintNoIbkr).toContain("eToro");
  });
});
