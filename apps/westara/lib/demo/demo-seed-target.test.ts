import { readFileSync } from "node:fs";

import { getTableName } from "drizzle-orm";
import { pgTable, text } from "drizzle-orm/pg-core";
import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const state = vi.hoisted(() => ({
  pools: [] as string[],
  inserts: 0,
  realUsers: 0,
}));

vi.mock("@/lib/db/connection", () => ({
  getOrCreatePool: (url: string) => {
    state.pools.push(url);
    return {};
  },
  createCaptainDb: () => ({
    transaction: async (fn: (tx: unknown) => Promise<void>) =>
      fn({
        execute: async (query: unknown) => {
          const text = JSON.stringify(query);
          if (text.includes("current_database")) {
            return [{ database_name: "westara", server_addr: "127.0.0.1" }];
          }
          if (text.includes("real_users")) {
            return [{ real_users: state.realUsers }];
          }
          return [];
        },
        insert: () => {
          state.inserts += 1;
          return { values: async () => undefined };
        },
        select: () => {
          throw new Error("select ran after the tripwire");
        },
      }),
  }),
  invalidatePoolForConnectionString: () => undefined,
}));

vi.mock("@/lib/logger", () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn(), debug: vi.fn() },
}));

import { buildDemoDataset } from "@/fixtures/demo/build-dataset";
import * as authSchema from "@/lib/db/auth-schema";
import * as billingSchema from "@/lib/db/billing-schema";
import * as domainSchema from "@/lib/db/domain-schema";
import * as entitlementsSchema from "@/lib/db/entitlements-schema";
import * as twoFactorSchema from "@/lib/db/two-factor-schema";

import {
  DEMO_E2E_HOST_MARKER,
  DEMO_FORBIDDEN_TABLES,
  DEMO_PROD_HOST_MARKER,
  DEMO_TEARDOWN_TABLES,
  DEMO_WRITER_TABLES,
  demoHouseholdCanBeTornDown,
  demoTable,
  evaluateDemoSeedHost,
  resolveDemoSeedTarget,
} from "./demo-seed-guard-shared";
import { writeDemoDataset } from "./write-demo-dataset";

const LOCAL = "postgres://u:p@localhost:5432/westara";
const PROD = `postgres://captain_app:secret@${DEMO_PROD_HOST_MARKER}-asv3urzz.c-4.eu-central-1.aws.neon.tech/neondb`;
const E2E = `postgres://neondb_owner:secret@${DEMO_E2E_HOST_MARKER}.c-4.eu-central-1.aws.neon.tech/neondb`;

const REFUSED = [
  ["empty", ""],
  ["prod host", PROD],
  [
    "prod pooler",
    `postgres://captain_app:secret@${DEMO_PROD_HOST_MARKER}-asv3urzz-pooler.c-4.eu-central-1.aws.neon.tech/neondb`,
  ],
  ["prod marker in query", `${LOCAL}?marker=${DEMO_PROD_HOST_MARKER}`],
  [
    "password endpoint",
    `postgres://u:endpoint=${DEMO_PROD_HOST_MARKER};@localhost/westara`,
  ],
  [
    "encoded options endpoint",
    `${LOCAL}?options=endpoint%3D${DEMO_PROD_HOST_MARKER.replaceAll("-", "%2D")}`,
  ],
  [
    "e2e suffix attacker",
    `postgres://u:p@${DEMO_E2E_HOST_MARKER}.attacker.example/neondb`,
  ],
  ["host query", `${LOCAL}/db?host=db.remote.example`],
  ["hostaddr query", "postgres://u:p@localhost/westara?hostaddr=10.1.2.3"],
  ["libpq key value", "host=localhost port=5432 dbname=westara user=u"],
  ["docker postgres", "postgres://u:p@postgres:5432/westara"],
  ["other neon host", "postgres://u:p@ep-other-host.neon.tech/neondb"],
  ["prod marker beside e2e", `${E2E}?also=${DEMO_PROD_HOST_MARKER}`],
  ["options param", `${LOCAL}?options=-csearch_path%3Dpublic`],
] as const;

describe("resolveDemoSeedTarget", () => {
  it("refuses a prod service URL even when the other URLs are localhost", () => {
    const target = resolveDemoSeedTarget({
      DATABASE_SERVICE_URL: PROD,
      DATABASE_URL_UNPOOLED: LOCAL,
      DATABASE_URL: LOCAL,
    });
    expect(target.ok).toBe(false);
    if (!target.ok) {
      expect(target.message).toContain("DATABASE_SERVICE_URL");
      expect(target.message).toContain("Production is refused");
    }
  });

  it("refuses each URL alone when it points at production", () => {
    for (const key of [
      "DATABASE_SERVICE_URL",
      "DATABASE_URL_UNPOOLED",
      "DATABASE_URL",
    ] as const) {
      const target = resolveDemoSeedTarget({ [key]: PROD });
      expect(target.ok).toBe(false);
      if (!target.ok) expect(target.message).toContain(key);
    }
  });

  it("refuses a prod URL the writer would not pick", () => {
    const target = resolveDemoSeedTarget({
      DATABASE_SERVICE_URL: LOCAL,
      DATABASE_URL_UNPOOLED: PROD,
      DATABASE_URL: LOCAL,
    });
    expect(target.ok).toBe(false);
    if (!target.ok) expect(target.message).toContain("DATABASE_URL_UNPOOLED");
  });

  it("picks the service URL when every set URL is allowed", () => {
    const service = "postgres://u:p@127.0.0.1:5432/westara";
    const target = resolveDemoSeedTarget({
      DATABASE_SERVICE_URL: service,
      DATABASE_URL_UNPOOLED: LOCAL,
      DATABASE_URL: LOCAL,
    });
    expect(target).toEqual({ ok: true, mode: "local", url: service });
  });
});

describe("evaluateDemoSeedHost exact allowlist", () => {
  it("refuses the observed bypasses and the rest of the refuse list", () => {
    expect(REFUSED).toHaveLength(14);
    for (const [label, value] of REFUSED) {
      expect(evaluateDemoSeedHost(value).ok, label).toBe(false);
    }
  });

  it("still allows localhost and the exact e2e hosts", () => {
    expect(evaluateDemoSeedHost(LOCAL)).toEqual({ ok: true, mode: "local" });
    expect(
      evaluateDemoSeedHost("postgres://u:p@127.0.0.1:5432/westara"),
    ).toEqual({ ok: true, mode: "local" });
    expect(evaluateDemoSeedHost("postgres://u:p@[::1]:5432/westara")).toEqual({
      ok: true,
      mode: "local",
    });
    expect(evaluateDemoSeedHost(E2E)).toEqual({ ok: true, mode: "e2e" });
    expect(
      evaluateDemoSeedHost(
        `postgres://u:p@${DEMO_E2E_HOST_MARKER}-pooler.c-4.eu-central-1.aws.neon.tech/neondb`,
      ),
    ).toEqual({ ok: true, mode: "e2e" });
  });
});

describe("writeDemoDataset connection", () => {
  beforeEach(() => {
    state.pools.length = 0;
    state.inserts = 0;
    state.realUsers = 0;
  });

  it("opens the resolved URL, not a later DATABASE_SERVICE_URL", async () => {
    const service = "postgres://u:p@127.0.0.1:5432/westara";
    const resolved = resolveDemoSeedTarget({
      DATABASE_SERVICE_URL: service,
      DATABASE_URL_UNPOOLED: LOCAL,
      DATABASE_URL: LOCAL,
    });
    expect(resolved.ok).toBe(true);
    if (!resolved.ok) return;
    process.env.DATABASE_SERVICE_URL = PROD;
    state.realUsers = 1;
    await expect(
      writeDemoDataset(buildDemoDataset(), {
        url: resolved.url,
        passwordHash: "hash",
        totpSecretEnc: "enc:v1:test",
      }),
    ).rejects.toThrow(/real user/);
    expect(state.pools).toEqual([resolved.url]);
    expect(state.inserts).toBe(0);
    delete process.env.DATABASE_SERVICE_URL;
  });
});

describe("demo writer allowlist", () => {
  it("throws when a write targets price_cache", () => {
    const priceCache = pgTable("price_cache", { id: text("id") });
    expect(() => demoTable(priceCache)).toThrow(/price_cache/);
  });

  it("allowlists every real insert, update, and delete", () => {
    const sources = [
      readFileSync(new URL("./write-demo-dataset.ts", import.meta.url), "utf8"),
      readFileSync(new URL("./demo-seed-teardown.ts", import.meta.url), "utf8"),
    ];
    const allow = new Set<string>([
      ...DEMO_WRITER_TABLES,
      ...DEMO_TEARDOWN_TABLES,
    ]);
    const tables = new Map<string, string>();
    for (const mod of [
      authSchema,
      billingSchema,
      domainSchema,
      entitlementsSchema,
      twoFactorSchema,
    ]) {
      for (const [name, value] of Object.entries(mod)) {
        if (!value || typeof value !== "object") continue;
        try {
          tables.set(name, getTableName(value as never));
        } catch {
          // not a drizzle table
        }
      }
    }
    for (const source of sources) {
      expect(source).not.toMatch(
        /\.(insert|update|delete)\(\s*(?!demoTable\()/,
      );
      const names = [...source.matchAll(/demoTable\(\s*([A-Za-z0-9_]+)/g)].map(
        (match) => match[1] ?? "",
      );
      expect(names.length).toBeGreaterThan(0);
      for (const name of names) {
        const table = tables.get(name);
        expect(table, name).toBeTruthy();
        expect(allow.has(table ?? "")).toBe(true);
        expect(DEMO_FORBIDDEN_TABLES).not.toContain(table);
      }
    }
  });

  it("does not grant a demo user a staff role", () => {
    const source = readFileSync(
      new URL("./write-demo-dataset.ts", import.meta.url),
      "utf8",
    );
    expect(source).not.toContain("staff_roles");
    expect(source).not.toContain("staffRoles");
    expect(source).toContain(
      'aiAutoDisabledReason: row.aiAutoDisabled ? "demo"',
    );
  });
});

describe("demoHouseholdCanBeTornDown", () => {
  it("allows an is_demo book and a legacy all-demo book, and refuses a real member", () => {
    expect(
      demoHouseholdCanBeTornDown({
        isDemo: true,
        ownerEmail: "demo-empty@example.com",
        memberEmails: ["demo-family-2@example.com"],
      }),
    ).toBe(true);
    expect(
      demoHouseholdCanBeTornDown({
        isDemo: false,
        ownerEmail: "demo-empty@example.com",
        memberEmails: ["demo-family-2@example.com"],
      }),
    ).toBe(true);
    expect(
      demoHouseholdCanBeTornDown({
        isDemo: true,
        ownerEmail: "demo-empty@example.com",
        memberEmails: ["person@example.net"],
      }),
    ).toBe(false);
    expect(
      demoHouseholdCanBeTornDown({
        isDemo: false,
        ownerEmail: "vitest-user@example.com",
        memberEmails: [],
      }),
    ).toBe(false);
  });
});
