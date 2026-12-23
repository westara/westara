import { describe, expect, it } from "vitest";

import {
  type BridgeContractsFound,
  contractsLaterValue,
  contractsPutOff,
  foundContractsMonthly,
} from "@/lib/captain/bridge/bridge-contracts-found-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";

const OWNER = "11111111-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const found = (
  created: string[],
  over: Partial<BridgeContractsFound> = {},
): BridgeContractsFound => ({
  ownerId: OWNER,
  tooShort: null,
  rows: created.map((createdAt) => ({
    row: { createdAt } as HouseholdContractRow,
    monthly: 10,
  })),
  ...over,
});

describe("found contracts on Haushalt", () => {
  it("adds up a month, and names no sum once a row has no figure", () => {
    const rows = found(["2026-12-22T10:00:00.000Z"]).rows;
    const quarterly = { ...rows[0], monthly: 55.08 / 3 };
    expect(foundContractsMonthly([...rows, quarterly])).toBeCloseTo(28.36, 10);
    expect(
      foundContractsMonthly([...rows, { ...rows[0], monthly: null }]),
    ).toBeNull();
    expect(foundContractsMonthly([])).toBeNull();
  });

  it("stays away after Later until something newer turns up", () => {
    const now = found(["2026-12-20T10:00:00.000Z", "2026-12-22T10:00:00.000Z"]);
    const later = contractsLaterValue(now);
    expect(contractsPutOff(now, null)).toBe(false);
    expect(contractsPutOff(now, later)).toBe(true);
    expect(contractsPutOff(found(["2026-12-20T10:00:00.000Z"]), later)).toBe(
      true,
    );
    expect(
      contractsPutOff(
        found(["2026-12-20T10:00:00.000Z", "2026-12-23T08:00:00.000Z"]),
        later,
      ),
    ).toBe(false);
  });

  it("puts off the note about a short file, then shows what is found", () => {
    const short = found([], {
      tooShort: { from: "2026-12-01", to: "2026-12-18" },
    });
    const later = contractsLaterValue(short);
    expect(contractsPutOff(short, later)).toBe(true);
    expect(contractsPutOff(found(["2026-12-23T08:00:00.000Z"]), later)).toBe(
      false,
    );
  });

  it("never hides another person's suggestions, or trusts a broken cookie", () => {
    const now = found(["2026-12-22T10:00:00.000Z"]);
    const other = { ...now, ownerId: "22222222-bbbb-4bbb-8bbb-bbbbbbbbbbbb" };
    expect(contractsPutOff(other, contractsLaterValue(now))).toBe(false);
    for (const broken of ["", "11111111", "11111111.x", "."]) {
      expect(contractsPutOff(now, broken)).toBe(false);
    }
  });
});
