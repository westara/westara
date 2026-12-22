import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { strFromU8, unzipSync } from "fflate";
import { describe, expect, it } from "vitest";

import {
  buildCaptainDataExportZip,
  exportAppSha,
  rowsToExportCsv,
} from "@/lib/captain/core/data-export-archive";
import { captainDataExportFilename } from "@/lib/captain/core/data-export-filename-shared";

function sha256(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

describe("captain data export archive", () => {
  it("names the download as a zip for the calendar day", () => {
    expect(
      captainDataExportFilename(new Date("2026-10-11T23:30:00.000Z")),
    ).toBe("westara-datenexport-2026-10-11.zip");
  });

  it("keeps a hex app sha and drops anything else", () => {
    expect(exportAppSha(" ABCDEF1234567890 ")).toBe("abcdef1234567890");
    expect(exportAppSha("local")).toBeNull();
    expect(exportAppSha("")).toBeNull();
    expect(exportAppSha(undefined)).toBeNull();
  });

  it("builds a zip with manifest checksums, compact JSON, and CSV", () => {
    const when = "2026-10-11T08:00:00.000Z";
    const zip = buildCaptainDataExportZip(
      {
        exportedAt: when,
        userId: "user-1",
        transactions: [
          { id: "t1", symbol: "VWCE", quantity: 2 },
          { id: "t2", symbol: "=CMD", quantity: 1 },
        ],
        budgetTransactions: [{ id: "b1", payee: "Market", amount: "-12.50" }],
        budgetEntries: [],
        twoFactor: { enabled: false, enabledAt: null, createdAt: null },
      },
      { appSha: "not-a-sha" },
    );

    const files = unzipSync(zip);
    const names = Object.keys(files).sort();
    expect(names).toContain("manifest.json");
    expect(names).toContain("README-de.md");
    expect(names).toContain("README-en.md");
    expect(names).toContain("transactions.json");
    expect(names).toContain("transactions.csv");
    expect(names).toContain("budgetTransactions.csv");
    expect(names).toContain("budgetEntries.csv");

    const transactionsJson = strFromU8(
      files["transactions.json"] ?? new Uint8Array(),
    );
    expect(transactionsJson).not.toContain("\n");
    expect(JSON.parse(transactionsJson)).toEqual([
      { id: "t1", symbol: "VWCE", quantity: 2 },
      { id: "t2", symbol: "=CMD", quantity: 1 },
    ]);

    const csv = strFromU8(files["transactions.csv"] ?? new Uint8Array());
    expect(csv.startsWith("id,quantity,symbol\n")).toBe(true);
    expect(csv).toContain("VWCE");
    expect(csv).toContain("'=CMD");

    const manifest = JSON.parse(
      strFromU8(files["manifest.json"] ?? new Uint8Array()),
    ) as {
      schemaVersion: number;
      exportedAt: string;
      userId: string;
      appSha: string | null;
      sections: Record<string, number>;
      files: Record<string, { sha256: string; bytes: number }>;
    };
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.exportedAt).toBe(when);
    expect(manifest.userId).toBe("user-1");
    expect(manifest.appSha).toBeNull();
    expect(manifest.sections.transactions).toBe(2);
    expect(manifest.sections.budgetEntries).toBe(0);
    expect(manifest.sections.twoFactor).toBe(1);
    expect(manifest.files["manifest.json"]).toBeUndefined();

    for (const [name, entry] of Object.entries(manifest.files)) {
      const bytes = files[name];
      expect(bytes, name).toBeDefined();
      if (!bytes) continue;
      expect(entry.bytes).toBe(bytes.byteLength);
      expect(entry.sha256).toBe(sha256(bytes));
    }

    const de = strFromU8(files["README-de.md"] ?? new Uint8Array());
    const en = strFromU8(files["README-en.md"] ?? new Uint8Array());
    for (const text of [de, en]) {
      expect(text).toContain("legal@westara.io");
      expect(text).toContain("https://www.westara.io/privacy");
      expect(text).toContain("Resend");
      expect(text).not.toContain("Brevo");
      expect(text).toContain("Zoho");
      expect(text).toContain("Stripe");
      expect(text).toContain("Sentry");
      expect(text).not.toContain("—");
    }
    expect(de).toContain("Bankanbieter");
    expect(en).toContain("bank provider");
    expect(de).toContain("transactions.json");
    expect(en).toContain("budgetTransactions.csv");
  });

  it("quotes a comma inside a CSV cell", () => {
    expect(rowsToExportCsv([{ payee: "A, B", amount: 1 }])).toBe(
      'amount,payee\n1,"A, B"\n',
    );
  });
});

describe("export route", () => {
  const route = readFileSync(
    path.join(
      path.dirname(fileURLToPath(import.meta.url)),
      "../../../app/api/settings/export/route.ts",
    ),
    "utf8",
  );

  it("keeps the hourly limit and returns the zip", () => {
    expect(route).toContain('consumeUserRateLimit(userId, "data_export")');
    expect(route).toContain("buildCaptainDataExportZip");
    expect(route).toContain("application/zip");
    expect(route).toContain("captainDataExportFilename");
  });
});
