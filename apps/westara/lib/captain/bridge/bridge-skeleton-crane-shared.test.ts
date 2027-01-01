import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  bridgeCraneLightPercent,
  bridgeCraneMotion,
} from "@/lib/captain/bridge/bridge-skeleton-crane-shared";

describe("bridgeCraneMotion", () => {
  it("follows a fine pointer even when motion is reduced", () => {
    expect(bridgeCraneMotion({ reduce: true, finePointer: true })).toBe(
      "follow",
    );
    expect(bridgeCraneMotion({ reduce: true, finePointer: false })).toBe(
      "still",
    );
  });

  it("follows a fine pointer and passes once on a coarse one", () => {
    expect(bridgeCraneMotion({ reduce: false, finePointer: true })).toBe(
      "follow",
    );
    expect(bridgeCraneMotion({ reduce: false, finePointer: false })).toBe(
      "pass",
    );
  });
});

describe("bridgeCraneLightPercent", () => {
  it("maps the pointer onto the crane box", () => {
    expect(bridgeCraneLightPercent(0, 200, 50)).toBe(25);
    expect(bridgeCraneLightPercent(10, 100, 10)).toBe(0);
  });

  it("allows a pointer outside the box", () => {
    expect(bridgeCraneLightPercent(0, 100, -20)).toBe(-20);
    expect(bridgeCraneLightPercent(0, 100, 140)).toBe(140);
  });

  it("falls back when the box has no size", () => {
    expect(bridgeCraneLightPercent(0, 0, 40)).toBe(50);
  });
});

describe("Übersicht loading", () => {
  const read = (rel: string) =>
    readFileSync(path.join(process.cwd(), rel), "utf8");
  const skeleton = read("components/captain/captain-loading-skeletons.tsx");
  const loading = read("app/(captain)/bridge/loading.tsx");

  it("the crane skeleton keeps one figure and the crane, not a second chapter", () => {
    expect(skeleton).toContain("BridgeSkeletonCrane");
    expect(skeleton).toContain("bridge-skeleton__hairline");
    expect(skeleton).not.toContain("bridge-chapter--household");
    expect(skeleton).not.toContain("bridge-allocation");
  });

  it("entering a dashboard paints only that dashboard's skeleton (2026-12-22)", () => {
    // Next wraps every child of bridge/ in this file's boundary and a
    // prefetch stops at it. A loading.tsx inside a dashboard would paint a
    // second skeleton after this one, so neither dashboard has its own.
    for (const dashboard of ["wealth", "household"]) {
      expect(
        existsSync(
          path.join(
            process.cwd(),
            `app/(captain)/bridge/${dashboard}/loading.tsx`,
          ),
        ),
        dashboard,
      ).toBe(false);
    }
    expect(loading).toContain("bridgeLoadingDashboard(");
    // The phone switch only where the page has one (2026-12-25).
    expect(loading).toContain(
      "<BridgeWealthDashboardSkeleton showSwitch={showSwitch} />",
    );
    expect(loading).toContain("phoneLabel={!showSwitch}");
    expect(loading).toContain(
      "<BridgeHouseholdDashboardSkeleton showSwitch={showSwitch} />",
    );
    // Not the old Übersicht skeleton, and sync (an async one bubbles up).
    expect(loading).not.toContain("BridgeContentSkeleton");
    const code = loading.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "");
    expect(code).not.toMatch(/\bawait\b|\basync\b/);
  });
});
