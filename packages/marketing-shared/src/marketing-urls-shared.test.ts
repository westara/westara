import { describe, expect, it } from "vitest";

import {
  marketingHelpUrl,
  marketingHomeUrl,
  marketingPageUrl,
  marketingPlansUrl,
  marketingPressKitUrl,
} from "./marketing-urls-shared";

describe("marketing URL builders", () => {
  const origin = "https://www.westara.io";

  it("builds page URLs with optional query", () => {
    expect(marketingPageUrl(origin, "privacy")).toBe(
      "https://www.westara.io/privacy",
    );
    expect(marketingPlansUrl(origin)).toBe("https://www.westara.io/plans");
    expect(marketingHomeUrl(origin)).toBe("https://www.westara.io/");
    expect(marketingPressKitUrl(origin)).toBe("https://www.westara.io/press");
    expect(marketingPageUrl(origin, "news")).toBe(
      "https://www.westara.io/news",
    );
    expect(marketingPageUrl(origin, "changelog")).toBe(
      "https://www.westara.io/changelog",
    );
  });

  it("adds help search params when set", () => {
    expect(marketingHelpUrl(origin, { q: "budget", item: "reconcile" })).toBe(
      "https://www.westara.io/help?q=budget&item=reconcile",
    );
    expect(marketingHelpUrl(origin)).toBe("https://www.westara.io/help");
  });
});
