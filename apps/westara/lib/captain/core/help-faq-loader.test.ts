import { describe, expect, it } from "vitest";

import {
  buildHelpResources,
  isHelpResourceExternal,
  PRODUCT_HELP_SURFACE,
} from "@/lib/captain/core/help-faq-loader";

describe("product help surface", () => {
  it("omits prospect-only resources", () => {
    const resources = buildHelpResources(
      {
        sections: [],
        resources: [
          {
            label: "Plans",
            href: "/plans",
            description: "p",
            audience: "prospect",
          },
          {
            label: "Import",
            href: "/import",
            description: "i",
          },
        ],
      },
      PRODUCT_HELP_SURFACE,
    );
    expect(resources.map((r) => r.href)).toEqual(["/import"]);
  });
});

describe("isHelpResourceExternal", () => {
  it("treats in-app paths as internal", () => {
    expect(isHelpResourceExternal({ href: "/welcome" })).toBe(false);
    expect(isHelpResourceExternal({ href: "/help?q=import" })).toBe(false);
  });

  it("treats mailto as internal", () => {
    expect(
      isHelpResourceExternal({
        href: "mailto:test@example.com",
      }),
    ).toBe(false);
  });

  it("treats https URLs as external", () => {
    expect(
      isHelpResourceExternal({
        href: "https://github.com/example/repo",
      }),
    ).toBe(true);
  });

  it("respects explicit external flag", () => {
    expect(isHelpResourceExternal({ href: "/welcome", external: true })).toBe(
      true,
    );
    expect(
      isHelpResourceExternal({
        href: "https://example.com",
        external: false,
      }),
    ).toBe(false);
  });
});
