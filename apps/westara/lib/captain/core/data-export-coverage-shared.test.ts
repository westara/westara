import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getTableColumns, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { buildCaptainDataExportZip } from "@/lib/captain/core/data-export-archive";

import { DATA_EXPORT_TABLES } from "@/lib/captain/core/data-export-coverage-shared";
import * as authSchema from "@/lib/db/auth-schema";
import * as billingArchiveSchema from "@/lib/db/billing-archive-schema";
import * as billingSchema from "@/lib/db/billing-schema";
import * as captainSessionsSchema from "@/lib/db/captain-sessions-schema";
import * as contactSchema from "@/lib/db/contact-schema";
import * as domainSchema from "@/lib/db/domain-schema";
import * as entitlementsSchema from "@/lib/db/entitlements-schema";
import * as passkeySchema from "@/lib/db/passkey-schema";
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
  passkeySchema,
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
      "credentialId",
      "publicKey",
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

describe("Sachwerte data export portability", () => {
  it("keeps Sachwerte in data export regardless of plan gate", () => {
    const exportSrc = readFileSync(
      path.join(process.cwd(), "lib/captain/core/data-export.ts"),
      "utf8",
    );
    const routeSrc = readFileSync(
      path.join(process.cwd(), "app/api/settings/export/route.ts"),
      "utf8",
    );
    expect(exportSrc).not.toContain("getIlliquidEnabled");
    expect(exportSrc).not.toContain("illiquid_assets");
    expect(routeSrc).not.toContain("getIlliquidEnabled");
    expect(routeSrc).not.toContain("illiquid_assets");
  });
});

describe("Sachwerte ZIP archive export behaviour on Free and self-host", () => {
  it.each(["saas_free", "sovereign_full"] as const)(
    "preserves hidden Sachwerte rows and includeInTotal in the exported archive (%s)",
    (planId) => {
      const zip = buildCaptainDataExportZip({
        exportedAt: "2026-12-31T19:00:00.000Z",
        userId: "u-test",
        householdBilling: [{ planId }],
        accounts: [
          {
            id: "a-cash",
            accountType: "bank_cash",
            name: "Giro",
            includeInTotal: false,
          },
          {
            id: "a-home",
            accountType: "home",
            name: "Wohnung",
            yourValue: "350000",
            includeInTotal: true,
          },
          {
            id: "a-car",
            accountType: "vehicle",
            name: "Auto",
            yourValue: "18000",
            includeInTotal: false,
          },
        ],
      });
      const files = unzipSync(zip);
      const accountsEntry = Object.entries(files).find(([k]) =>
        k.endsWith("accounts.json"),
      );
      expect(accountsEntry).toBeDefined();
      const exportedAccounts = JSON.parse(
        strFromU8(accountsEntry![1]),
      ) as Array<{
        id: string;
        accountType: string;
        includeInTotal: boolean;
      }>;
      expect(exportedAccounts.map((a) => a.accountType)).toEqual([
        "bank_cash",
        "home",
        "vehicle",
      ]);
      expect(
        exportedAccounts.find((a) => a.id === "a-home")?.includeInTotal,
      ).toBe(true);
    },
  );
});
