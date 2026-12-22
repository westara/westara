import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";

import { DATA_EXPORT_TABLES } from "@/lib/captain/core/data-export-coverage-shared";
import * as authSchema from "@/lib/db/auth-schema";
import * as billingArchiveSchema from "@/lib/db/billing-archive-schema";
import * as billingSchema from "@/lib/db/billing-schema";
import * as captainSessionsSchema from "@/lib/db/captain-sessions-schema";
import * as contactSchema from "@/lib/db/contact-schema";
import * as domainSchema from "@/lib/db/domain-schema";
import * as entitlementsSchema from "@/lib/db/entitlements-schema";
import * as platformSchema from "@/lib/db/platform-schema";
import * as referralSchema from "@/lib/db/referral-schema";
import * as staffSchema from "@/lib/db/staff-schema";
import * as tradingviewSchema from "@/lib/db/tradingview-schema";
import * as twoFactorSchema from "@/lib/db/two-factor-schema";

const SCHEMA_MODULES = [
  authSchema,
  billingArchiveSchema,
  billingSchema,
  captainSessionsSchema,
  contactSchema,
  domainSchema,
  entitlementsSchema,
  platformSchema,
  referralSchema,
  staffSchema,
  tradingviewSchema,
  twoFactorSchema,
];

function tenantTables(): string[] {
  const names: string[] = [];
  for (const mod of SCHEMA_MODULES) {
    for (const value of Object.values(mod)) {
      if (!is(value, PgTable)) continue;
      const columns = Object.values(getTableColumns(value)).map(
        (column) => column.name,
      );
      if (!columns.includes("user_id") && !columns.includes("household_id")) {
        continue;
      }
      names.push(getTableName(value));
    }
  }
  return names.sort();
}

describe("data export table coverage", () => {
  const source = readFileSync(
    path.join(path.dirname(fileURLToPath(import.meta.url)), "data-export.ts"),
    "utf8",
  );

  it("lists every user_id or household_id table once, with a query or a reason", () => {
    const listed = DATA_EXPORT_TABLES.map((entry) => entry.table);
    expect(new Set(listed).size).toBe(listed.length);

    const byName = new Map(
      DATA_EXPORT_TABLES.map((entry) => [entry.table, entry]),
    );
    const missing = tenantTables().filter((name) => !byName.has(name));
    expect(missing).toEqual([]);

    for (const entry of DATA_EXPORT_TABLES) {
      if (entry.kind === "include") {
        expect(source, entry.table).toContain(entry.query);
      } else {
        expect(entry.reason.trim().length, entry.table).toBeGreaterThan(20);
        expect(source, entry.table).not.toContain(entry.query);
      }
    }
  });

  it("does not name secret columns in the export builder", () => {
    expect(source).toContain("omitExportSecrets(");
    expect(source).toContain("toExportedTwoFactor");
    expect(source).toContain("notificationPrefs");
    for (const secret of [
      "secretEnc",
      "passwordHash",
      "bookDekWrapped",
      "codeHash",
      "sessionToken",
    ]) {
      expect(source, secret).not.toContain(secret);
    }
  });

  it("queries households even though the key column is owner_id", () => {
    const households = DATA_EXPORT_TABLES.find(
      (entry) => entry.table === "households",
    );
    expect(households?.kind).toBe("include");
    if (households?.kind === "include") {
      expect(source).toContain(households.query);
    }
  });
});
