import { describe, expect, it } from "vitest";

import { buildAisSkipHashLookup } from "@/lib/captain/bank-ais/bank-ais-skip-hash-lookup-shared";

describe("buildAisSkipHashLookup", () => {
  it("asks for aliases and a scoped cousin pattern, not the whole book", () => {
    const lookup = buildAisSkipHashLookup([
      "bankais:finapi:PA:3000007:tx-9",
      "bankcsv:file:row-1",
      "  ",
    ]);
    expect(lookup.exact).toContain("bankais:finapi:PA:3000007:tx-9");
    expect(lookup.exact).toContain("bankais:finapi:tx-9");
    expect(lookup.exact).toContain("bankcsv:file:row-1");
    expect(lookup.likePatterns).toEqual(["bankais:finapi:%:tx-9"]);
  });

  it("escapes LIKE metacharacters in the vendor id", () => {
    const lookup = buildAisSkipHashLookup(["bankais:finapi:acct:100%_x"]);
    expect(lookup.likePatterns).toEqual(["bankais:finapi:%:100\\%\\_x"]);
  });
});
