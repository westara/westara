import { describe, expect, it } from "vitest";

import { normalizeCostBasisMethod } from "@/lib/captain/ledger/cost-basis-method-shared";

describe("normalizeCostBasisMethod", () => {
  it("defaults unknown and empty to fifo", () => {
    expect(normalizeCostBasisMethod(null)).toBe("fifo");
    expect(normalizeCostBasisMethod(undefined)).toBe("fifo");
    expect(normalizeCostBasisMethod("")).toBe("fifo");
    expect(normalizeCostBasisMethod("lifo")).toBe("fifo");
  });

  it("accepts average aliases", () => {
    expect(normalizeCostBasisMethod("average")).toBe("average");
    expect(normalizeCostBasisMethod("AVG_COST")).toBe("average");
    expect(normalizeCostBasisMethod("avg")).toBe("average");
    expect(normalizeCostBasisMethod("fifo")).toBe("fifo");
  });
});
