import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

import {
  ambiguousFixtureHouseholdIds,
  assertCensusClassesMatch,
  assertFixtureBookUnchangedBeforeUserDelete,
  assertFixtureUsersStillDisposable,
  assertListedFixturesAreDisposable,
  assertRealTenantLinksUnchanged,
  censusClassDisagreements,
  classifyCleanupEmail,
  emailsClaimedByFixtureAndReal,
  FIXTURE_DELETE_PROD_DIRECT_HOST,
  FIXTURE_DELETE_PROD_POOLER_HOST,
  fixtureDemoCleanupHouseholdIds,
  fixtureEmailSqlLiteral,
  isFixtureDeleteProductionHost,
  productionFixtureDeleteHost,
} from "@/lib/ops/fixture-cleanup-checks";

describe("fixture cleanup class cross-check", () => {
  it("classifies demo, fixture, captain, and real independently of SQL", () => {
    expect(classifyCleanupEmail("demo-empty@example.com")).toBe("demo");
    expect(classifyCleanupEmail("vitest-a@example.com")).toBe("fixture");
    expect(classifyCleanupEmail("captain@example.com")).toBe("shared_e2e");
    expect(classifyCleanupEmail("founder@westara.io")).toBe("real");
    expect(
      emailsClaimedByFixtureAndReal([
        "vitest-a@example.com",
        "founder@westara.io",
      ]),
    ).toEqual([]);
  });

  it("throws on a crafted SQL/JS class mismatch and writes nothing", () => {
    const rows = [{ id: "1", email: "vitest-a@example.com", klass: "real" }];
    expect(censusClassDisagreements(rows)).toHaveLength(1);
    expect(() => assertCensusClassesMatch(rows)).toThrow(/class mismatch/);
  });

  it("accepts rows whose SQL class matches the shared regex", () => {
    expect(() =>
      assertCensusClassesMatch([
        { id: "1", email: "vitest-a@example.com", klass: "fixture" },
        { id: "2", email: "founder@westara.io", klass: "real" },
      ]),
    ).not.toThrow();
  });
});

describe("fixture delete checks", () => {
  it("builds the SQL regex from the shared fixture pattern", () => {
    expect(fixtureEmailSqlLiteral()).toContain("vitest[-_]");
    expect(fixtureEmailSqlLiteral()).not.toContain("demo[-_]");
  });

  it("throws when a SQL fixture id is not a disposable email", () => {
    expect(() =>
      assertListedFixturesAreDisposable([
        { id: "1", email: "founder@westara.io", klass: "fixture" },
      ]),
    ).toThrow(/not a disposable fixture email/);
  });

  it("treats a fixture-owned household with a real member as ambiguous", () => {
    const ids = ambiguousFixtureHouseholdIds({
      fixtureIds: ["fixture-user"],
      households: [
        {
          id: "owned",
          ownerId: "fixture-user",
          memberIds: ["real-user"],
        },
      ],
      emailsByUserId: {
        "fixture-user": "vitest-a@example.com",
        "real-user": "founder@westara.io",
      },
    });
    expect(ids).toEqual(["owned"]);
  });

  it("refuses a fixture owner of an is_demo household with no member row", () => {
    expect(
      fixtureDemoCleanupHouseholdIds({
        fixtureIds: ["fixture-user"],
        households: [
          {
            id: "demo-book",
            ownerId: "fixture-user",
            memberIds: [],
            isDemo: true,
          },
        ],
        emailsByUserId: { "fixture-user": "vitest-a@example.com" },
      }),
    ).toEqual(["demo-book"]);
  });

  it("refuses a fixture-owned household that has a demo email member", () => {
    expect(
      fixtureDemoCleanupHouseholdIds({
        fixtureIds: ["fixture-user"],
        households: [
          {
            id: "shared-demo",
            ownerId: "fixture-user",
            memberIds: ["demo-user"],
            isDemo: false,
          },
        ],
        emailsByUserId: {
          "fixture-user": "vitest-a@example.com",
          "demo-user": "demo-empty@example.com",
        },
      }),
    ).toEqual(["shared-demo"]);
  });

  it("refuses a fixture member of an unflagged demo-email household", () => {
    expect(
      fixtureDemoCleanupHouseholdIds({
        fixtureIds: ["fixture-user"],
        households: [
          {
            id: "demo-email-book",
            ownerId: "demo-owner",
            memberIds: ["fixture-user"],
            isDemo: false,
          },
        ],
        emailsByUserId: {
          "fixture-user": "vitest-a@example.com",
          "demo-owner": "demo-empty@example.com",
        },
      }),
    ).toEqual(["demo-email-book"]);
  });

  it("does not treat a fixture member of a real household as a demo book", () => {
    const households = [
      {
        id: "real-book",
        ownerId: "real-user",
        memberIds: ["fixture-user"],
        isDemo: false,
      },
    ];
    const emailsByUserId = {
      "fixture-user": "vitest-a@example.com",
      "real-user": "founder@westara.io",
    };
    expect(
      fixtureDemoCleanupHouseholdIds({
        fixtureIds: ["fixture-user"],
        households,
        emailsByUserId,
      }),
    ).toEqual([]);
    expect(
      ambiguousFixtureHouseholdIds({
        fixtureIds: ["fixture-user"],
        households,
        emailsByUserId,
      }),
    ).toEqual(["real-book"]);
  });

  it("leaves a fixture-only household that is not demo", () => {
    expect(
      fixtureDemoCleanupHouseholdIds({
        fixtureIds: ["fixture-user"],
        households: [
          {
            id: "solo",
            ownerId: "fixture-user",
            memberIds: ["fixture-user"],
            isDemo: false,
          },
        ],
        emailsByUserId: { "fixture-user": "vitest-a@example.com" },
      }),
    ).toEqual([]);
  });

  it("allows only the exact production direct and pooler hostnames", () => {
    const prod = `postgres://captain_app:secret@${FIXTURE_DELETE_PROD_DIRECT_HOST}/neondb`;
    const pool = `postgres://captain_app:secret@${FIXTURE_DELETE_PROD_POOLER_HOST}/neondb`;
    const accepted = (host: string) => ({
      ok: true,
      host,
      client: {
        host,
        user: "captain_app",
        password: "secret",
        database: "neondb",
      },
    });
    expect(productionFixtureDeleteHost(prod)).toEqual(
      accepted(FIXTURE_DELETE_PROD_DIRECT_HOST),
    );
    expect(productionFixtureDeleteHost(pool)).toEqual(
      accepted(FIXTURE_DELETE_PROD_POOLER_HOST),
    );
    expect(
      productionFixtureDeleteHost(prod.replace("ep-misty", "EP-MISTY")),
    ).toEqual(accepted(FIXTURE_DELETE_PROD_DIRECT_HOST));
    const withPort = productionFixtureDeleteHost(
      `postgresql://captain_app:secret@${FIXTURE_DELETE_PROD_DIRECT_HOST}:5432/neondb?sslmode=verify-full`,
    );
    expect(withPort).toEqual({
      ok: true,
      host: FIXTURE_DELETE_PROD_DIRECT_HOST,
      client: {
        host: FIXTURE_DELETE_PROD_DIRECT_HOST,
        port: 5432,
        user: "captain_app",
        password: "secret",
        database: "neondb",
        ssl: {},
      },
    });
    if (withPort.ok) {
      expect(withPort.client).not.toHaveProperty("connectionString");
    }
    expect(
      productionFixtureDeleteHost(
        "postgres://captain_app:ep-misty-silence@evil.example/neondb",
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        "postgres://captain_app:secret@localhost/ep-misty-silence",
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        `${prod}?options=endpoint%3Dep-sparkling-breeze`,
      ).ok,
    ).toBe(false);
    expect(productionFixtureDeleteHost("").ok).toBe(false);
    expect(
      productionFixtureDeleteHost("postgres://captain_app:secret@/neondb").ok,
    ).toBe(false);
  });

  it("refuses lookalike hosts and accepts only the real compute", () => {
    const refused = [
      "ep-misty-silence.evil.com",
      "xep-misty-silence.region.aws.neon.tech",
      "ep-misty-silence-x.region.aws.neon.tech.attacker.io",
      "evil-ep-misty-silence.neon.tech",
      "ep-misty-silence.neon.tech.evil",
      "ep-misty-silence-asv3urzz.c-4.eu-central-1.aws.neon.tech.attacker.io",
      "ep-misty-silence-other.c-4.eu-central-1.aws.neon.tech",
      "203.0.113.10",
      "2001:db8::1",
      "::1",
      "",
      "ep-misty-silence-asv3urzz.c-4.eu-central-1.aws.neon.tech.",
    ];
    for (const host of refused) {
      expect(isFixtureDeleteProductionHost(host)).toBe(false);
    }
    expect(isFixtureDeleteProductionHost(FIXTURE_DELETE_PROD_DIRECT_HOST)).toBe(
      true,
    );
    expect(isFixtureDeleteProductionHost(FIXTURE_DELETE_PROD_POOLER_HOST)).toBe(
      true,
    );
    expect(
      isFixtureDeleteProductionHost(
        FIXTURE_DELETE_PROD_DIRECT_HOST.toUpperCase(),
      ),
    ).toBe(true);
    expect(
      productionFixtureDeleteHost(
        "postgres://captain_app:secret@203.0.113.10/neondb",
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        "postgres://captain_app:secret@[2001:db8::1]/neondb",
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        "postgres://captain_app:secret@ep-misty-silence.evil.com/neondb",
      ).ok,
    ).toBe(false);
  });

  it("refuses encoded authority tricks that pg would dial elsewhere", () => {
    const markers = ["%2f@", "%252f@", "%3f@", "%253f@", "%23@", "%2523@"];
    const hosts = [
      FIXTURE_DELETE_PROD_DIRECT_HOST,
      FIXTURE_DELETE_PROD_POOLER_HOST,
    ];
    for (const host of hosts) {
      for (const marker of markers) {
        const url = `postgres://u:p@${host}${marker}evil.example/neondb`;
        expect(productionFixtureDeleteHost(url).ok).toBe(false);
      }
    }
    expect(
      productionFixtureDeleteHost(
        `postgres://u:p@${FIXTURE_DELETE_PROD_DIRECT_HOST},evil.example/neondb`,
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        `postgres://u:p@${FIXTURE_DELETE_PROD_DIRECT_HOST}/neondb?host=evil.example`,
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        `postgres://u:p@${FIXTURE_DELETE_PROD_DIRECT_HOST}/neondb?HOST=${FIXTURE_DELETE_PROD_DIRECT_HOST}`,
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        `postgres://u:p@${FIXTURE_DELETE_PROD_DIRECT_HOST}/neondb?hostaddr=203.0.113.10`,
      ).ok,
    ).toBe(false);
    expect(productionFixtureDeleteHost("/var/run/postgresql neondb").ok).toBe(
      false,
    );
    expect(
      productionFixtureDeleteHost(
        "postgres://u:p@%2Fvar%2Frun%2Fpostgresql/neondb",
      ).ok,
    ).toBe(false);
    expect(
      productionFixtureDeleteHost(
        `postgres:///neondb?host=${FIXTURE_DELETE_PROD_DIRECT_HOST}`,
      ).ok,
    ).toBe(false);
  });

  it("re-checks the fixture email predicate before the user delete", () => {
    expect(() =>
      assertFixtureUsersStillDisposable({
        fixtureIds: ["a", "b"],
        people: [
          { id: "a", email: "vitest-a@example.com" },
          { id: "b", email: "e2e-b@example.com" },
          { id: "real", email: "founder@westara.io" },
        ],
      }),
    ).not.toThrow();
    expect(() =>
      assertFixtureUsersStillDisposable({
        fixtureIds: ["a"],
        people: [{ id: "a", email: "founder@westara.io" }],
      }),
    ).toThrow(/fixture email changed before user delete/);
    expect(() =>
      assertFixtureUsersStillDisposable({
        fixtureIds: ["gone"],
        people: [{ id: "other", email: "vitest-a@example.com" }],
      }),
    ).toThrow(/fixture email changed before user delete/);
    expect(() =>
      assertFixtureUsersStillDisposable({
        fixtureIds: ["a"],
        people: [{ id: "a", email: "demo-empty@example.com" }],
      }),
    ).toThrow(/fixture email changed before user delete/);
    expect(() =>
      assertFixtureUsersStillDisposable({
        fixtureIds: ["a"],
        people: [{ id: "a", email: "captain@example.com" }],
      }),
    ).toThrow(/fixture email changed before user delete/);

    const script = readFileSync(
      resolve(
        import.meta.dirname,
        "../../../../scripts/delete-fixture-cleanup-candidates.mts",
      ),
      "utf8",
    );
    const lockAt = script.indexOf(
      "SELECT id FROM users WHERE id = ANY($1::uuid[]) FOR UPDATE",
    );
    const checkAt = script.indexOf("assertFixtureUsersStillDisposable");
    const deleteAt = script.indexOf("DELETE FROM users WHERE id = $1");
    expect(lockAt).toBeGreaterThan(-1);
    expect(checkAt).toBeGreaterThan(-1);
    expect(deleteAt).toBeGreaterThan(checkAt);
  });

  it("leaves a fixture-only household alone", () => {
    expect(
      ambiguousFixtureHouseholdIds({
        fixtureIds: ["fixture-user"],
        households: [
          {
            id: "solo",
            ownerId: "fixture-user",
            memberIds: ["fixture-user"],
          },
        ],
        emailsByUserId: { "fixture-user": "vitest-a@example.com" },
      }),
    ).toEqual([]);
  });

  it("accepts a re-read whose only change is a deleted fixture-owned book", () => {
    const before = [
      {
        id: "owned",
        ownerId: "fixture-user",
        memberIds: ["fixture-user"],
        isDemo: false,
      },
      {
        id: "kept",
        ownerId: "other-fixture",
        memberIds: ["fixture-user"],
        isDemo: false,
      },
    ];
    const after = [before[1]];
    expect(() =>
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ["fixture-user"],
        emailsByUserId: {
          "fixture-user": "vitest-a@example.com",
          "other-fixture": "vitest-b@example.com",
        },
        beforeHouseholds: before,
        afterHouseholds: after,
        deletedHouseholdIds: ["owned"],
        beforeRealLinks: [],
        afterRealLinks: [],
      }),
    ).not.toThrow();
  });

  it("aborts when a new fixture household appears before user delete", () => {
    const before = [
      {
        id: "owned",
        ownerId: "fixture-user",
        memberIds: ["fixture-user"],
        isDemo: false,
      },
    ];
    expect(() =>
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ["fixture-user"],
        emailsByUserId: { "fixture-user": "vitest-a@example.com" },
        beforeHouseholds: before,
        afterHouseholds: [
          {
            id: "new-book",
            ownerId: "fixture-user",
            memberIds: ["fixture-user"],
            isDemo: false,
          },
        ],
        deletedHouseholdIds: ["owned"],
        beforeRealLinks: [],
        afterRealLinks: [],
      }),
    ).toThrow(/Added: new-book/);
  });

  it("aborts when a fixture gains a membership before user delete", () => {
    const before = [
      {
        id: "owned",
        ownerId: "fixture-user",
        memberIds: [],
        isDemo: false,
      },
      {
        id: "real-book",
        ownerId: "real-user",
        memberIds: [],
        isDemo: false,
      },
    ];
    const realLinks = [{ userId: "real-user", householdId: "real-book" }];
    expect(() =>
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ["fixture-user"],
        emailsByUserId: {
          "fixture-user": "vitest-a@example.com",
          "real-user": "founder@westara.io",
        },
        beforeHouseholds: before,
        afterHouseholds: [
          {
            id: "real-book",
            ownerId: "real-user",
            memberIds: ["fixture-user"],
            isDemo: false,
          },
        ],
        deletedHouseholdIds: ["owned"],
        beforeRealLinks: realLinks,
        afterRealLinks: realLinks,
      }),
    ).toThrow(/Shared household\(s\): real-book/);
  });

  it("aborts when a real-tenant link appears on the fresh read", () => {
    const households = [
      {
        id: "owned",
        ownerId: "fixture-user",
        memberIds: ["fixture-user"],
        isDemo: false,
      },
    ];
    expect(() =>
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ["fixture-user"],
        emailsByUserId: {
          "fixture-user": "vitest-a@example.com",
          "real-user": "founder@westara.io",
        },
        beforeHouseholds: households,
        afterHouseholds: [
          ...households,
          {
            id: "new-real",
            ownerId: "real-user",
            memberIds: [],
            isDemo: false,
          },
        ],
        deletedHouseholdIds: [],
        beforeRealLinks: [],
        afterRealLinks: [{ userId: "real-user", householdId: "new-real" }],
      }),
    ).toThrow(/Real users or households changed/);
  });

  it("aborts when a fixture is only a member of an unflagged demo-email book", () => {
    expect(() =>
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ["fixture-user"],
        emailsByUserId: {
          "fixture-user": "vitest-a@example.com",
          "demo-owner": "demo-empty@example.com",
        },
        beforeHouseholds: [],
        afterHouseholds: [
          {
            id: "demo-email-book",
            ownerId: "demo-owner",
            memberIds: ["fixture-user"],
            isDemo: false,
          },
        ],
        deletedHouseholdIds: [],
        beforeRealLinks: [],
        afterRealLinks: [],
      }),
    ).toThrow(/Demo household\(s\): demo-email-book/);
  });

  it("aborts when the fresh read shows a new demo household", () => {
    expect(() =>
      assertFixtureBookUnchangedBeforeUserDelete({
        fixtureIds: ["fixture-user"],
        emailsByUserId: { "fixture-user": "vitest-a@example.com" },
        beforeHouseholds: [],
        afterHouseholds: [
          {
            id: "demo-book",
            ownerId: "fixture-user",
            memberIds: [],
            isDemo: true,
          },
        ],
        deletedHouseholdIds: [],
        beforeRealLinks: [],
        afterRealLinks: [],
      }),
    ).toThrow(/Demo household\(s\): demo-book/);
  });

  it("throws when the real user and household set changes", () => {
    const before = [{ userId: "real-1", householdId: "house-1" }];
    expect(() =>
      assertRealTenantLinksUnchanged(before, [
        { userId: "real-1", householdId: "house-2" },
      ]),
    ).toThrow(/real users or households changed/);
    expect(() =>
      assertRealTenantLinksUnchanged(
        [
          { userId: "real-2", householdId: "house-1" },
          { userId: "real-1", householdId: "house-1" },
        ],
        [
          { userId: "real-1", householdId: "house-1" },
          { userId: "real-2", householdId: "house-1" },
        ],
      ),
    ).not.toThrow();
  });
});

describe("fixture census gitignore", () => {
  it("ignores the census file from .gitignore", () => {
    const root = execFileSync("git", ["rev-parse", "--show-toplevel"], {
      encoding: "utf8",
    }).trim();
    const ignore = readFileSync(resolve(root, ".gitignore"), "utf8");
    expect(ignore).toContain("docs/test-data/fixture-cleanup-candidates.md");
    const checked = execFileSync(
      "git",
      ["check-ignore", "-v", "docs/test-data/fixture-cleanup-candidates.md"],
      { cwd: root, encoding: "utf8" },
    );
    expect(checked).toContain(".gitignore");
  });
});
