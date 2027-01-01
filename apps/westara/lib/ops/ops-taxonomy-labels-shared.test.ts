import { describe, expect, it } from "vitest";

import { opsTaxonomyUiLabel } from "@/lib/ops/ops-taxonomy-labels-shared";

describe("ops taxonomy UI labels", () => {
  it("splits income Other vs Other Income", () => {
    expect(opsTaxonomyUiLabel("Other", "en")).toBe("Not categorized");
    expect(opsTaxonomyUiLabel("Other Income", "en")).toBe("Misc");
    expect(opsTaxonomyUiLabel("Other", "de")).toBe("Nicht zugeordnet");
    expect(opsTaxonomyUiLabel("Other Income", "de")).toBe("Sonstiges");
  });

  it("keeps spend Miscellaneous distinct from Other", () => {
    expect(opsTaxonomyUiLabel("Miscellaneous", "de")).toBe("Sonstiges");
    expect(opsTaxonomyUiLabel("Other", "de")).toBe("Nicht zugeordnet");
  });

  it("maps pension aliases to Government Benefits labels", () => {
    expect(opsTaxonomyUiLabel("Pension", "en")).toBe("Government Benefits");
    expect(opsTaxonomyUiLabel("Rente", "de")).toBe("Staatliche Leistungen");
  });

  it("localizes system cash_spent using cash.categoryName", () => {
    expect(opsTaxonomyUiLabel("cash_spent", "en")).toBe("Cash spent");
    expect(opsTaxonomyUiLabel("cash_spent", "de")).toBe("Bargeld ausgegeben");
  });
});
