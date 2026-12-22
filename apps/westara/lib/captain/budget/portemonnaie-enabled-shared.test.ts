import { afterEach, describe, expect, it } from "vitest";

import {
  OPS_QA_SEED_HOUSEHOLD_IDS,
  opsQaSeedHouseholdAllowlist,
  parsePortemonnaieQaHouseholdIds,
} from "@/lib/captain/budget/portemonnaie-enabled-shared";

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const CODE = "bea64585-02ef-421e-b709-14b1c2fd0d1e";

describe("Portemonnaie QA seed allowlist", () => {
  const prevQa = process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;

  afterEach(() => {
    if (prevQa === undefined) delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    else process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = prevQa;
  });

  it("parses UUIDs only, case-insensitive, any separator", () => {
    const set = parsePortemonnaieQaHouseholdIds(
      ` ${A.toUpperCase()},${B}; nope  * `,
    );
    expect([...set].sort()).toEqual([A, B]);
  });

  it("unset or garbage gives an empty env parse (adds nobody)", () => {
    expect(parsePortemonnaieQaHouseholdIds(undefined).size).toBe(0);
    expect(parsePortemonnaieQaHouseholdIds("").size).toBe(0);
    expect(parsePortemonnaieQaHouseholdIds("*").size).toBe(0);
    expect(parsePortemonnaieQaHouseholdIds("true").size).toBe(0);
  });

  it("with PORTEMONNAIE_QA_HOUSEHOLD_IDS unset, the code allowlist passes and other households stay out", () => {
    delete process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS;
    const allow = opsQaSeedHouseholdAllowlist();
    expect(OPS_QA_SEED_HOUSEHOLD_IDS).toContain(CODE);
    for (const id of OPS_QA_SEED_HOUSEHOLD_IDS) {
      expect(allow.has(id)).toBe(true);
    }
    expect(allow.has(CODE)).toBe(true);
    expect(allow.has(A)).toBe(false);
    expect(allow.has(B)).toBe(false);
    expect(allow.size).toBe(OPS_QA_SEED_HOUSEHOLD_IDS.length);
  });

  it("an empty PORTEMONNAIE_QA_HOUSEHOLD_IDS leaves only the code allowlist", () => {
    const allow = opsQaSeedHouseholdAllowlist("");
    expect(allow.has(CODE)).toBe(true);
    expect(allow.has(A)).toBe(false);
    expect(opsQaSeedHouseholdAllowlist("*").has(A)).toBe(false);
    expect(opsQaSeedHouseholdAllowlist("true").has(A)).toBe(false);
  });

  it("unions PORTEMONNAIE_QA_HOUSEHOLD_IDS onto the code allowlist", () => {
    process.env.PORTEMONNAIE_QA_HOUSEHOLD_IDS = `nope, ${A.toUpperCase()}`;
    const allow = opsQaSeedHouseholdAllowlist();
    expect(allow.has(CODE)).toBe(true);
    expect(allow.has(A)).toBe(true);
    expect(allow.has(B)).toBe(false);
  });
});
