import { getTableColumns } from "drizzle-orm";
import { describe, expect, it } from "vitest";

import {
  isDeniedExportKey,
  isExportSecretKey,
  omitExportSecrets,
  sanitizeSettingsForExport,
} from "@/lib/captain/core/export-sanitize";
import { INTEGRATION_SECRET_FIELDS } from "@/lib/crypto/integration-secrets-core";
import { userSettings } from "@/lib/db/auth-schema";

const BASE = {
  userId: "u1",
  momentumWeights: {},
  alertEmail: true,
  theme: "dark",
  aiModelOverride: null,
  updatedAt: new Date("2026-01-01"),
};

/** All string values anywhere in the row (shallow is enough for settings). */
function stringValues(row: Record<string, unknown>): string[] {
  return Object.values(row).filter((v): v is string => typeof v === "string");
}

describe("sanitizeSettingsForExport", () => {
  it("masks integration secrets", () => {
    const [row] = sanitizeSettingsForExport([
      {
        ...BASE,
        xaiApiKey: "xai-live-key-abcdefghij",
        polygonApiKey: "polygon-key-abcdefghij",
        finnhubApiKey: "finnhub-key-abcdefghijklmnop",
        coingeckoApiKey: "cg-key-abcdefgh",
      },
    ]);

    expect(row).not.toHaveProperty("xaiApiKey");
    expect(row.xaiApiKeyMasked).toBe("…ghij");
    expect(row.polygonApiKeyMasked).toBe("…ghij");
    expect(row.finnhubApiKeyMasked).toBe("…mnop");
    expect(row.coingeckoApiKeyMasked).toBe("…efgh");
    for (const masked of [
      row.xaiApiKeyMasked,
      row.polygonApiKeyMasked,
      row.finnhubApiKeyMasked,
      row.coingeckoApiKeyMasked,
    ]) {
      expect(masked?.startsWith("…")).toBe(true);
    }
  });

  it("guard: a full synthetic settings row exports no raw secret field or value", () => {
    const secrets = Object.fromEntries(
      INTEGRATION_SECRET_FIELDS.map((f) => [f, `enc:v1:${f}-ciphertext-AAAA`]),
    );
    const [row] = sanitizeSettingsForExport([
      {
        ...BASE,
        ...secrets,
        someFutureToken: "tok-should-not-leak",
        webhookSecret: "whsec-should-not-leak",
      },
    ]);

    const leakedKeys = Object.keys(row).filter(isExportSecretKey);
    expect(leakedKeys).toEqual([]);
    for (const value of stringValues(row)) {
      expect(value).not.toMatch(/^enc:v1:/);
      expect(value).not.toContain("ciphertext");
      expect(value).not.toContain("should-not-leak");
    }
    for (const f of INTEGRATION_SECRET_FIELDS) {
      expect(row).toHaveProperty(`${f}Masked`);
    }
  });

  it("guard: every secret-looking user_settings column is a masked integration field", () => {
    const columns = Object.keys(getTableColumns(userSettings));
    const secretColumns = columns.filter(isExportSecretKey);
    expect(secretColumns.length).toBeGreaterThan(0);
    for (const col of secretColumns) {
      expect(INTEGRATION_SECRET_FIELDS as readonly string[]).toContain(col);
    }
  });

  it("guard: a nested export drops secret keys and ciphertext", () => {
    const cleaned = omitExportSecrets({
      account: { id: "u1", passwordHash: "$2b$10$abc", name: "Ada" },
      nested: {
        secretEnc: "enc:v1:totp",
        codeHash: "$2a$10$recovery",
        sessionToken: "sess",
        bookDekWrapped: "wrap:book:v1:dek",
        xpubEncrypted: "enc:v1:xpub",
        tokenEncrypted: "enc:v1:flex",
        apiKeyEncrypted: "enc:v1:key",
        userKeyEncrypted: "enc:v1:user",
        refreshEncrypted: "enc:v1:refresh",
        confirmTokenHash: "hash",
        unsubscribeTokenHash: "hash",
        refresh_token: "rt",
        access_token: "at",
        id_token: "it",
        note: "kept",
        leaked: "enc:v1:under-a-safe-key",
        wrapped: "wrap:book:v1:under-a-safe-key",
        payee: "enc:book:v1:sealed-payee",
        notes: "enc:book:v1:sealed-note",
        iban: "enc:book:v1:sealed-iban",
        plainPayee: "REWE",
      },
      settings: { xaiApiKeyMasked: "…ghij", alertEmail: true },
      when: new Date("2026-04-01T00:00:00.000Z"),
    });

    const keys: string[] = [];
    const walk = (value: unknown) => {
      if (!value || typeof value !== "object") return;
      if (value instanceof Date) return;
      if (Array.isArray(value)) {
        for (const entry of value) walk(entry);
        return;
      }
      for (const [key, child] of Object.entries(value)) {
        keys.push(key);
        expect(isDeniedExportKey(key), key).toBe(false);
        if (typeof child === "string") {
          expect(child).not.toMatch(/^enc:v1:/);
          expect(child).not.toMatch(/^enc:book:v1:/);
          expect(child).not.toMatch(/^wrap:book:v1:/);
          expect(child).not.toMatch(/^\$2[aby]\$/);
        }
        walk(child);
      }
    };
    walk(cleaned);
    expect(keys).toContain("note");
    expect(keys).toContain("xaiApiKeyMasked");
    expect(cleaned.settings.xaiApiKeyMasked).toBe("…ghij");
    expect(cleaned.when).toEqual(new Date("2026-04-01T00:00:00.000Z"));
    expect(cleaned.nested.note).toBe("kept");
    expect(cleaned.nested.plainPayee).toBe("REWE");
    expect(cleaned.nested.leaked).toBeNull();
    expect(cleaned.nested.payee).toBeNull();
    expect(cleaned.nested.notes).toBeNull();
    expect(cleaned.nested.iban).toBeNull();
    expect(cleaned.account).toEqual({ id: "u1", name: "Ada" });
  });

  it("masks undecryptable secrets instead of throwing", () => {
    const prior = process.env.INTEGRATION_SECRETS_KEY;
    delete process.env.INTEGRATION_SECRETS_KEY;

    try {
      const [row] = sanitizeSettingsForExport([
        {
          ...BASE,
          xaiApiKey: "enc:v1:invalid-payload",
          polygonApiKey: null,
          finnhubApiKey: null,
          coingeckoApiKey: "enc:v1:invalid-payload",
        },
      ]);

      expect(row.xaiApiKeyMasked).toBeNull();
      expect(row.coingeckoApiKeyMasked).toBeNull();
      expect(row).not.toHaveProperty("coingeckoApiKey");
    } finally {
      if (prior === undefined) {
        delete process.env.INTEGRATION_SECRETS_KEY;
      } else {
        process.env.INTEGRATION_SECRETS_KEY = prior;
      }
    }
  });
});
