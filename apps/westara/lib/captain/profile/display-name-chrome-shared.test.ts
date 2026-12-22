import { readFileSync } from "node:fs";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  clearCaptainDisplayNameChrome,
  displayNameFromSessionUpdate,
  getCaptainDisplayNameChromeSnapshot,
  parseCaptainDisplayNameChromeSnapshot,
  resetCaptainDisplayNameChromeForTests,
  resolveCaptainChromeDisplayName,
  seedCaptainDisplayNameChrome,
  subscribeCaptainDisplayNameChrome,
} from "@/lib/captain/profile/display-name-chrome-shared";

afterEach(() => {
  resetCaptainDisplayNameChromeForTests();
});

describe("resolveCaptainChromeDisplayName", () => {
  it("prefers the overlay for the same captain", () => {
    expect(
      resolveCaptainChromeDisplayName({
        userId: "user-1",
        overlayUserId: "user-1",
        overlayName: "  Ada Lovelace ",
        layoutName: "Mira Huber",
      }),
    ).toBe("Ada Lovelace");
  });

  it("ignores overlay for a different captain", () => {
    expect(
      resolveCaptainChromeDisplayName({
        userId: "user-2",
        overlayUserId: "user-1",
        overlayName: "Ada Lovelace",
        layoutName: "Mira Huber",
      }),
    ).toBe("Mira Huber");
  });

  it("falls back to layout when overlay is empty", () => {
    expect(
      resolveCaptainChromeDisplayName({
        userId: "user-1",
        overlayUserId: "user-1",
        overlayName: "  ",
        layoutName: "  Mira Huber ",
      }),
    ).toBe("Mira Huber");
  });

  it("returns null when neither overlay nor layout has a name", () => {
    expect(
      resolveCaptainChromeDisplayName({
        userId: "user-1",
        overlayUserId: "user-1",
        overlayName: "",
        layoutName: null,
      }),
    ).toBeNull();
  });
});

describe("displayNameFromSessionUpdate", () => {
  it("reads top-level name from session.update({ name })", () => {
    expect(displayNameFromSessionUpdate({ name: "  Ada  " })).toBe("Ada");
  });

  it("reads nested user.name", () => {
    expect(displayNameFromSessionUpdate({ user: { name: "Ada" } })).toBe("Ada");
  });

  it("rejects empty or oversized names", () => {
    expect(displayNameFromSessionUpdate({ name: "   " })).toBeNull();
    expect(displayNameFromSessionUpdate({ name: "a".repeat(81) })).toBeNull();
    expect(displayNameFromSessionUpdate(null)).toBeNull();
  });
});

describe("display-name chrome store", () => {
  it("seeds a snapshot the shell can parse", () => {
    seedCaptainDisplayNameChrome("user-1", "  Ada Lovelace ");
    const overlay = parseCaptainDisplayNameChromeSnapshot(
      getCaptainDisplayNameChromeSnapshot(),
    );
    expect(overlay).toEqual({
      userId: "user-1",
      displayName: "Ada Lovelace",
    });
  });

  it("does not seed blank names", () => {
    seedCaptainDisplayNameChrome("user-1", "   ");
    expect(getCaptainDisplayNameChromeSnapshot()).toBe("");
  });

  it("notifies subscribers on seed and clear", () => {
    let ticks = 0;
    const unsubscribe = subscribeCaptainDisplayNameChrome(() => {
      ticks += 1;
    });
    seedCaptainDisplayNameChrome("user-1", "Ada");
    seedCaptainDisplayNameChrome("user-1", "Ada");
    clearCaptainDisplayNameChrome();
    unsubscribe();
    expect(ticks).toBe(2);
  });
});

describe("getCaptainDisplayIdentity cache", () => {
  it("does not wrap shell identity in unstable_cache", () => {
    const src = readFileSync(
      path.join(process.cwd(), "lib/captain/profile/index.ts"),
      "utf8",
    );
    const start = src.indexOf(
      "export async function getCaptainDisplayIdentity",
    );
    const end = src.indexOf("async function _getCaptainDisplayIdentityImpl");
    expect(start).toBeGreaterThan(-1);
    expect(end).toBeGreaterThan(start);
    expect(src.slice(start, end)).not.toContain("unstable_cache");
  });
});
