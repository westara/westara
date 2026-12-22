import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

const cookieBarSource = readFileSync(
  path.join(process.cwd(), "components/captain/cookie-consent-bar.tsx"),
  "utf8",
);

const sheetSource = readFileSync(
  path.join(process.cwd(), "components/ui/sheet.tsx"),
  "utf8",
);

describe("product cookie consent stacking", () => {
  it("sits below sheets", () => {
    expect(cookieBarSource).toContain("z-[45]");
    expect(cookieBarSource).not.toMatch(/bottom-0 z-50/);
    expect(sheetSource).toMatch(/fixed inset-0 z-50/);
  });
});
