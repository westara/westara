import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("UmamiTracker", () => {
  it("does not give the script element id=umami (it would shadow window.umami)", () => {
    const source = readFileSync(
      path.join(__dirname, "umami-tracker.tsx"),
      "utf8",
    );
    expect(source).not.toMatch(/\bid="umami"/);
    expect(source).toContain('id="westara-umami"');
  });
});
