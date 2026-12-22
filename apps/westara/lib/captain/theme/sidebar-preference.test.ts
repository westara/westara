import { describe, expect, it } from "vitest";

import { resolveCaptainSidebarCollapsed } from "@/lib/captain/theme/sidebar-preference";

describe("resolveCaptainSidebarCollapsed", () => {
  it("ignores stored preference below the desktop sidebar breakpoint", () => {
    expect(
      resolveCaptainSidebarCollapsed({
        viewportWidth: 767,
        storedPreference: true,
      }),
    ).toBe(false);
  });

  it("uses stored preference on desktop", () => {
    expect(
      resolveCaptainSidebarCollapsed({
        viewportWidth: 1280,
        storedPreference: true,
      }),
    ).toBe(true);
    expect(
      resolveCaptainSidebarCollapsed({
        viewportWidth: 900,
        storedPreference: false,
      }),
    ).toBe(false);
  });

  it("defaults compact md viewports to collapsed when nothing is stored", () => {
    expect(
      resolveCaptainSidebarCollapsed({
        viewportWidth: 900,
        storedPreference: null,
      }),
    ).toBe(true);
    expect(
      resolveCaptainSidebarCollapsed({
        viewportWidth: 1280,
        storedPreference: null,
      }),
    ).toBe(false);
  });
});
