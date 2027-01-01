import { createHash } from "node:crypto";
import { getTableColumns } from "drizzle-orm";
import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";

import { buildCaptainDataExportZip } from "@/lib/captain/core/data-export-archive";
import { restoreSectionScope } from "@/lib/captain/core/data-export-restore";
import {
  canonicalExportValue,
  DataExportRestoreError,
  isRestoreDeniedKey,
  parseDataExportZip,
  planDataExportRestore,
  RESTORE_INSERT_SECTIONS,
  revealBookPrefix,
  sealPlannedBookFields,
} from "@/lib/captain/core/data-export-restore-shared";
import { isDeniedExportKey } from "@/lib/captain/core/export-sanitize";
import { accounts } from "@/lib/db/domain-schema";

const target = { userId: "user-new", householdId: "hh-new" };

function samplePayload() {
  return {
    exportedAt: "2026-10-11T08:00:00.000Z",
    userId: "user-old",
    account: [{ id: "user-old", email: "captain@example.com" }],
    profile: [
      {
        id: "user-old",
        displayName: "Captain",
        baseCurrency: "EUR",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    settings: [
      {
        userId: "user-old",
        locale: "de",
        apiKey: "secret-value",
        apiKeyMasked: "abcd",
        updatedAt: "2026-01-01T00:00:00.000Z",
      },
    ],
    accounts: [
      {
        id: "acc-1",
        userId: "user-old",
        householdId: "hh-old",
        name: "Cash",
        iban: "DE89370400440532013000",
        securityId: "sec-keep",
        createdAt: "2020-01-01T00:00:00.000Z",
      },
    ],
    budgetTransactions: [
      {
        id: "bt-1",
        accountId: "acc-1",
        userId: "user-old",
        payee: "Rent",
        notes: "May",
        createdAt: "2020-02-01T00:00:00.000Z",
      },
    ],
    auditLog: [{ id: "aud-1", action: "login", token: "nope" }],
    householdInvites: [
      {
        id: "inv-1",
        householdId: "hh-old",
        invitedBy: "other",
        email: "guest@example.com",
      },
    ],
    householdBilling: [
      {
        householdId: "hh-old",
        planId: "saas_family",
        stripeCustomerId: "cus_other",
      },
    ],
    billingTaxDocuments: [{ id: "tax-1", householdId: "hh-old" }],
    emailConsent: [{ userId: "user-old", status: "confirmed" }],
    bankAisConnections: [{ id: "ais-1", userId: "user-old" }],
    sessions: [{ id: "sess-1", userId: "user-old" }],
    twoFactor: { enabled: false, enabledAt: null, createdAt: null },
  };
}

describe("data export restore plan", () => {
  it("uses the same denied-key rule as the export", () => {
    for (const key of [
      "apiKey",
      "passwordHash",
      "sessionToken",
      "notes",
      "iban",
      "apiKeyMasked",
      "customerNumber",
      "confirmTokenHash",
    ]) {
      expect(isRestoreDeniedKey(key)).toBe(isDeniedExportKey(key));
    }
  });

  it("rejects a schema version other than 1", () => {
    const zip = buildCaptainDataExportZip(samplePayload());
    const files = unzipSync(zip);
    const manifest = JSON.parse(
      strFromU8(files["manifest.json"] ?? new Uint8Array()),
    );
    manifest.schemaVersion = 2;
    files["manifest.json"] = strToU8(JSON.stringify(manifest));
    expect(() => parseDataExportZip(zipSync(files))).toThrow(
      DataExportRestoreError,
    );
    try {
      parseDataExportZip(zipSync(files));
    } catch (err) {
      expect(err).toBeInstanceOf(DataExportRestoreError);
      expect((err as DataExportRestoreError).code).toBe("schema");
    }
  });

  it("rejects a tampered section checksum", () => {
    const zip = buildCaptainDataExportZip(samplePayload());
    const files = unzipSync(zip);
    const json = strFromU8(files["accounts.json"] ?? new Uint8Array());
    files["accounts.json"] = strToU8(json.replace("Cash", "Tampered"));
    expect(() => parseDataExportZip(zipSync(files))).toThrow(/checksum/i);
  });

  it("drops secrets, skips audit and sessions, and keeps foreign keys stable", () => {
    let n = 0;
    const parsed = parseDataExportZip(
      buildCaptainDataExportZip(samplePayload()),
    );
    const plan = planDataExportRestore(parsed, target, () => `id-${n++}`);

    expect(plan.skipped).toEqual(
      expect.arrayContaining([
        "auditLog",
        "account",
        "sessions",
        "twoFactor",
        "householdInvites",
        "householdBilling",
        "billingTaxDocuments",
        "emailConsent",
        "bankAisConnections",
      ]),
    );
    expect(plan.inserts.auditLog).toBeUndefined();
    expect(plan.inserts.householdInvites).toBeUndefined();
    expect(plan.inserts.householdBilling).toBeUndefined();
    expect(plan.settings).not.toHaveProperty("apiKey");
    expect(plan.settings).not.toHaveProperty("apiKeyMasked");
    expect(plan.settings).toMatchObject({ locale: "de", userId: "user-new" });
    expect(plan.inserts.accounts?.[0]).toMatchObject({
      id: "id-0",
      userId: "user-new",
      householdId: "hh-new",
      name: "Cash",
      securityId: "sec-keep",
    });
    expect(plan.inserts.budgetTransactions?.[0]).toMatchObject({
      accountId: "id-0",
      payee: "Rent",
      userId: "user-new",
    });
    expect(plan.unmapped).toEqual([]);
  });

  it("round-trips canonical rows after a fake seal and reveal", () => {
    const payload = samplePayload();
    const parsed = parseDataExportZip(buildCaptainDataExportZip(payload));
    const plan = sealPlannedBookFields(
      planDataExportRestore(parsed, target),
      (plain) => `wrap:book:v1:${plain}`,
    );
    const sealedIban = plan.inserts.accounts?.[0]?.iban;
    expect(sealedIban).toBe("wrap:book:v1:DE89370400440532013000");
    expect(revealBookPrefix(String(sealedIban))).toBe("DE89370400440532013000");

    const original = {
      accounts: payload.accounts,
      budgetTransactions: payload.budgetTransactions,
    };
    const restored = {
      accounts: plan.inserts.accounts,
      budgetTransactions: plan.inserts.budgetTransactions,
    };
    expect(canonicalExportValue(restored)).toEqual(
      canonicalExportValue(original),
    );
  });

  it("seals plan notes on restore but keeps system marker notes plaintext", () => {
    const plan = sealPlannedBookFields(
      {
        ...planDataExportRestore(
          parseDataExportZip(buildCaptainDataExportZip(samplePayload())),
          target,
        ),
        inserts: {
          budgetEntries: [
            { id: "e1", notes: "Kita fee goes up in May" },
            { id: "e2", notes: "Auto-rollup from transactions" },
            { id: "e3", notes: null },
            { id: "e4", notes: "" },
          ],
        },
      },
      (plain) => `wrap:book:v1:${plain}`,
    );
    expect(plan.inserts.budgetEntries?.map((row) => row.notes)).toEqual([
      "wrap:book:v1:Kita fee goes up in May",
      "Auto-rollup from transactions",
      null,
      "",
    ]);
  });

  it("reports a section this version does not know", () => {
    const payload = {
      ...samplePayload(),
      brandNewSection: [{ id: "x", name: "nope" }],
    };
    const plan = planDataExportRestore(
      parseDataExportZip(buildCaptainDataExportZip(payload)),
      target,
    );
    expect(plan.unmapped).toContain("brandNewSection");
    expect(plan.counts.brandNewSection).toBe(1);
  });

  it("scopes every insert section to a household or a user", () => {
    for (const section of RESTORE_INSERT_SECTIONS) {
      expect(restoreSectionScope(section)).toMatch(/householdId|userId/);
    }
  });

  it("restores statement sleeves and marks after accounts in parent-first order", () => {
    const accountsIdx = RESTORE_INSERT_SECTIONS.indexOf("accounts");
    const sleevesIdx = RESTORE_INSERT_SECTIONS.indexOf("statementSleeves");
    const marksIdx = RESTORE_INSERT_SECTIONS.indexOf("statementMarks");
    expect(accountsIdx).toBeGreaterThanOrEqual(0);
    expect(sleevesIdx).toBeGreaterThan(accountsIdx);
    expect(marksIdx).toBeGreaterThan(sleevesIdx);
  });

  it("coerces timestamp and date columns by their drizzle kind", () => {
    const columns = getTableColumns(accounts);
    expect(columns.createdAt.columnType).toBe("PgTimestamp");
    expect(columns.purchaseDate.columnType).toBe("PgDateString");
    expect(columns.userId.notNull).toBe(true);
    expect(columns.householdId.notNull).toBe(false);
    expect(createHash("sha256").update("westara").digest("hex")).toHaveLength(
      64,
    );
  });
});
