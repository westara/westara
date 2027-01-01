import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  buildHelpFaqSections,
  type HelpContentPayload,
  PRODUCT_HELP_SURFACE,
} from "@/lib/captain/core/help-faq-loader";
import {
  HELP_STARTER_GUIDE_IDS,
  pickHelpStarterGuides,
} from "@/lib/captain/help/help-starter-guides-shared";

const payload = JSON.parse(
  readFileSync(
    join(process.cwd(), "../../packages/marketing-shared/content/help-en.json"),
    "utf8",
  ),
) as HelpContentPayload;

describe("pickHelpStarterGuides", () => {
  it.each(["saas", "sovereign"] as const)(
    "finds every starter guide in the %s catalog, in order",
    (mode) => {
      const sections = buildHelpFaqSections(
        payload,
        PRODUCT_HELP_SURFACE,
        "all",
        mode,
        false,
      );
      expect(pickHelpStarterGuides(sections).map((item) => item.id)).toEqual([
        ...HELP_STARTER_GUIDE_IDS,
      ]);
    },
  );

  it("leaves out a guide the catalog does not have", () => {
    expect(pickHelpStarterGuides([])).toEqual([]);
  });
});
