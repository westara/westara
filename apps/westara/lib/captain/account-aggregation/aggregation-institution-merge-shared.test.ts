import { describe, expect, it } from "vitest";

import {
  aggregationInstitutionDedupeKey,
  mergeAggregationInstitutionLists,
} from "@/lib/captain/account-aggregation/aggregation-institution-merge-shared";

function inst(
  partial: Partial<{
    id: string;
    name: string;
    bic: string | null;
    blz: string | null;
    provider: string | null;
  }> & { id: string; name: string },
) {
  return {
    bic: null,
    blz: null,
    provider: null,
    ...partial,
  };
}

describe("aggregationInstitutionDedupeKey", () => {
  it("prefers BLZ, then BIC, then provider-scoped id", () => {
    expect(
      aggregationInstitutionDedupeKey(
        inst({ id: "1", name: "A", blz: "123 456 78" }),
      ),
    ).toBe("blz:12345678");
    expect(
      aggregationInstitutionDedupeKey(
        inst({ id: "1", name: "A", bic: "coba de ff" }),
      ),
    ).toBe("bic:COBADEFF");
    expect(
      aggregationInstitutionDedupeKey(
        inst({ id: "group:2", name: "Sparkasse", provider: "finapi" }),
      ),
    ).toBe("id:finapi:group:2");
  });
});

describe("mergeAggregationInstitutionLists", () => {
  it("keeps the first catalog row when BLZ matches", () => {
    const finapi = [
      inst({
        id: "277672",
        name: "Commerzbank",
        blz: "44040042",
        provider: "finapi",
      }),
    ];
    const banksapi = [
      inst({
        id: "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
        name: "Commerzbank AG",
        blz: "44040042",
        provider: "banksapi",
      }),
      inst({
        id: "bbbbbbbb-bbbb-cccc-dddd-eeeeeeeeeeee",
        name: "GLS Bank",
        blz: "43060967",
        provider: "banksapi",
      }),
    ];
    const merged = mergeAggregationInstitutionLists([finapi, banksapi]);
    expect(merged.map((row) => row.provider)).toEqual(["finapi", "banksapi"]);
    expect(merged.map((row) => row.name)).toEqual(["Commerzbank", "GLS Bank"]);
  });

  it("does not collapse group rows onto vendor ids", () => {
    const merged = mergeAggregationInstitutionLists([
      [
        inst({
          id: "group:2",
          name: "Sparkasse (DE)",
          provider: "finapi",
        }),
      ],
      [
        inst({
          id: "spark-uuid",
          name: "Sparkasse KölnBonn",
          provider: "banksapi",
        }),
      ],
    ]);
    expect(merged).toHaveLength(2);
  });
});
