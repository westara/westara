import { describe, expect, it } from "vitest";

import { marketingLandingSectionClass } from "@/lib/captain/auth/marketing-layout-shared";

describe("marketing-layout-shared", () => {
  it("defaults to void stage; alternate maps to band", () => {
    expect(marketingLandingSectionClass()).toBe(
      "marketing-act scroll-mt-24 marketing-act--void",
    );
    expect(marketingLandingSectionClass({ alternate: true })).toBe(
      "marketing-act scroll-mt-24 marketing-act--band",
    );
    expect(marketingLandingSectionClass({ stage: "warm" })).toBe(
      "marketing-act scroll-mt-24 marketing-act--warm",
    );
    expect(marketingLandingSectionClass({ stage: "band" })).toContain(
      "marketing-act--band",
    );
    expect(marketingLandingSectionClass({ stage: "void" })).not.toContain(
      "marketing-act--band",
    );
  });
});
