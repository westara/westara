import { PLAN_CATALOG } from "@captain/entitlements-shared/plans-shared";
import { describe, expect, it } from "vitest";

import { INVITE_ROLES } from "@/lib/household/roles-shared";

import {
  ADD_MEMBER_ROLES,
  decideAddHouseholdMember,
  formatAddHouseholdMemberError,
  formatAddHouseholdMemberSuccess,
  MAX_HOUSEHOLD_MEMBERS,
  parseAddHouseholdMemberArgs,
  resolveTargetHousehold,
  validateMemberPassword,
} from "../../../scripts/add-household-member-shared";

const EMAIL = "sam@example.com";
const STRONG = "Quiet-Harbour-4417";
const HOUSEHOLD_ID = "0b6c1c7e-4f7a-4c1e-9a55-6f3b2d1e8a90";

function parse(...args: string[]) {
  return parseAddHouseholdMemberArgs(args);
}

describe("add-household-member parser", () => {
  it("accepts --password with defaults (member, only household)", () => {
    expect(parse("--email", " Sam@Example.com ", "--password", STRONG)).toEqual(
      {
        kind: "add",
        email: EMAIL,
        displayName: "sam",
        password: STRONG,
        passwordSource: "flag",
        household: { kind: "default" },
        role: "member",
        json: false,
      },
    );
  });

  it("generates a policy-passing password with --generate", () => {
    const command = parse("--email", EMAIL, "--generate", "--json");
    expect(command.kind).toBe("add");
    if (command.kind !== "add") return;
    expect(command.passwordSource).toBe("generate");
    expect(command.json).toBe(true);
    expect(validateMemberPassword(command.password, EMAIL)).toBeNull();
  });

  it("defers the password to stdin with --password-stdin", () => {
    const command = parse("--email", EMAIL, "--password-stdin");
    expect(command).toMatchObject({
      kind: "add",
      passwordSource: "stdin",
      password: "",
    });
    expect(validateMemberPassword("", EMAIL)).toMatch(/empty/);
    expect(validateMemberPassword("short", EMAIL)).not.toBeNull();
    expect(validateMemberPassword(STRONG, EMAIL)).toBeNull();
  });

  it("reads --household as a UUID or an owner email, and --role", () => {
    expect(
      parse(
        "--email",
        EMAIL,
        "--generate",
        "--household",
        HOUSEHOLD_ID.toUpperCase(),
        "--role",
        "Viewer",
      ),
    ).toMatchObject({
      household: { kind: "id", id: HOUSEHOLD_ID },
      role: "viewer",
    });
    expect(
      parse("--email", EMAIL, "--generate", "--household", "Owner@Example.com"),
    ).toMatchObject({
      household: { kind: "ownerEmail", email: "owner@example.com" },
    });
  });

  it("offers exactly the invite roles, never owner", () => {
    expect([...ADD_MEMBER_ROLES]).toEqual([...INVITE_ROLES]);
    expect(
      parse("--email", EMAIL, "--generate", "--role", "owner"),
    ).toMatchObject({ kind: "error" });
  });

  it.each([
    [[], /Usage/],
    [["--email", "not-an-email", "--generate"], /valid email/],
    [["--email", EMAIL], /--password <pw>, --generate or --password-stdin/],
    [["--email", EMAIL, "--generate", "--password", STRONG], /only one/],
    [["--email", EMAIL, "--generate", "--password-stdin"], /only one/],
    [["--email", EMAIL, "--password"], /needs a value/],
    [["--email", EMAIL, "--password", "weak"], /./],
    [["--email", EMAIL, "--generate", "--name"], /--name needs a value/],
    [["--email", EMAIL, "--generate", "--name", "x".repeat(81)], /at most 80/],
    [["--email", EMAIL, "--generate", "--household"], /needs a value/],
    [["--email", EMAIL, "--generate", "--household", "home"], /UUID/],
    [["--email", EMAIL, "--generate", "--household", EMAIL], /own email/],
    [["--email", EMAIL, "--generate", "--role"], /--role needs a value/],
    [["--email", EMAIL, "--generate", "--role", "boss"], /must be one of/],
  ])("rejects %j", (args, message) => {
    const command = parse(...args);
    expect(command.kind).toBe("error");
    if (command.kind === "error") expect(command.message).toMatch(message);
  });

  it("answers --help without touching anything else", () => {
    expect(parse("--help")).toEqual({ kind: "help", json: false });
  });
});

describe("add-household-member household choice", () => {
  const home = { id: HOUSEHOLD_ID, ownerEmail: "owner@example.com" };
  const other = { id: "other-id", ownerEmail: "neighbour@example.com" };

  it("uses the only household by default", () => {
    expect(resolveTargetHousehold({ kind: "default" }, [home])).toEqual({
      kind: "ok",
      householdId: HOUSEHOLD_ID,
    });
  });

  it("asks for --household when several households exist", () => {
    const result = resolveTargetHousehold({ kind: "default" }, [home, other]);
    expect(result.kind).toBe("error");
    if (result.kind === "error") {
      expect(result.message).toMatch(/--household/);
      expect(result.message).toContain("owner@example.com");
    }
  });

  it("explains an empty server and an unknown selector", () => {
    expect(resolveTargetHousehold({ kind: "default" }, [])).toMatchObject({
      kind: "error",
      message: expect.stringMatching(/create-sovereign-admin/),
    });
    expect(
      resolveTargetHousehold({ kind: "id", id: HOUSEHOLD_ID }, []),
    ).toMatchObject({
      kind: "error",
      message: expect.stringMatching(/No household with id/),
    });
    expect(
      resolveTargetHousehold(
        { kind: "ownerEmail", email: "x@example.com" },
        [],
      ),
    ).toMatchObject({
      kind: "error",
      message: expect.stringMatching(/owned by/),
    });
  });
});

describe("add-household-member idempotency and limits", () => {
  it("creates a new account while seats are left", () => {
    expect(
      decideAddHouseholdMember({
        email: EMAIL,
        existing: { kind: "none" },
        memberCount: 5,
      }),
    ).toEqual({ kind: "create" });
  });

  it("refuses a full household (6 incl. owner)", () => {
    expect(
      decideAddHouseholdMember({
        email: EMAIL,
        existing: { kind: "none" },
        memberCount: 6,
      }),
    ).toMatchObject({ kind: "error" });
  });

  it("an existing member is a no-op success, even when the household is full", () => {
    expect(
      decideAddHouseholdMember({
        email: EMAIL,
        existing: { kind: "member", role: "viewer" },
        memberCount: 6,
      }),
    ).toEqual({ kind: "already_member", role: "viewer" });
  });

  it("an email that belongs elsewhere fails and changes nothing", () => {
    const decision = decideAddHouseholdMember({
      email: EMAIL,
      existing: { kind: "elsewhere" },
      memberCount: 1,
    });
    expect(decision.kind).toBe("error");
    if (decision.kind === "error") {
      expect(decision.message).toMatch(/Nothing was changed/);
    }
  });

  it("uses the Family tarif member limit", () => {
    expect(MAX_HOUSEHOLD_MEMBERS).toBe(
      PLAN_CATALOG.saas_family.quotas.max_household_members,
    );
  });
});

describe("add-household-member output", () => {
  const base = {
    email: EMAIL,
    displayName: "Sam",
    householdId: HOUSEHOLD_ID,
    role: "member",
    password: STRONG,
  };

  it("prints a generated password once, for a new account only", () => {
    expect(
      formatAddHouseholdMemberSuccess(
        { ...base, status: "created", generated: true },
        false,
      ),
    ).toContain(STRONG);
    expect(
      JSON.parse(
        formatAddHouseholdMemberSuccess(
          { ...base, status: "created", generated: true },
          true,
        ),
      ),
    ).toMatchObject({ ok: true, status: "created", password: STRONG });
  });

  it("never prints a typed password or one for an existing member", () => {
    for (const json of [true, false]) {
      expect(
        formatAddHouseholdMemberSuccess(
          { ...base, status: "created", generated: false },
          json,
        ),
      ).not.toContain(STRONG);
      expect(
        formatAddHouseholdMemberSuccess(
          { ...base, status: "already_member", generated: true },
          json,
        ),
      ).not.toContain(STRONG);
    }
  });

  it("formats errors as JSON for StartOS", () => {
    expect(JSON.parse(formatAddHouseholdMemberError("Nope", true))).toEqual({
      ok: false,
      error: "Nope",
    });
    expect(formatAddHouseholdMemberError("Nope", false)).toBe("Nope");
  });
});
