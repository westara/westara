import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

describe("receivable export coverage", () => {
  const source = readFileSync(
    path.join(import.meta.dirname, "../core/data-export.ts"),
    "utf8",
  );

  it("selects terms, events, and match rejects for the signed-in captain", () => {
    expect(source).toContain("receivableTerms");
    expect(source).toContain("receivableEvents");
    expect(source).toContain("receivableMatchRejects");
    expect(source).toContain("eq(receivableTerms.userId, userId)");
    expect(source).toContain("eq(receivableEvents.userId, userId)");
    expect(source).toContain("eq(receivableMatchRejects.userId, userId)");
    expect(source).toContain("receivableTerms:");
    expect(source).toContain("receivableEvents:");
    expect(source).toContain("receivableMatchRejects:");
  });
});
