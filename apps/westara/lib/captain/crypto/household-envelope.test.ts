import { afterEach, describe, expect, it, vi } from "vitest";

import {
  encryptHouseholdBookField,
  revealBudgetTransactionRows,
  revealRowsBookHolderName,
  revealRowsBookIban,
  sealBudgetBookFieldsWithDek,
} from "@/lib/captain/crypto/household-envelope";
import {
  decryptBookField,
  encryptBookField,
  isBookFieldCiphertext,
  mintBookDek,
} from "@/lib/crypto/book-envelope-core";
import { resetDeploymentModeCacheForTests } from "@/lib/deployment/mode";

describe("household-envelope", () => {
  afterEach(() => {
    delete process.env.BOOK_SECRETS_KEY;
    vi.unstubAllEnvs();
    resetDeploymentModeCacheForTests();
  });

  it("passes leftover IBAN through when BOOK_SECRETS_KEY is unset", async () => {
    delete process.env.BOOK_SECRETS_KEY;
    expect(
      await encryptHouseholdBookField(
        "11111111-1111-4111-8111-111111111111",
        "DE89370400440532013000",
      ),
    ).toBe("DE89370400440532013000");
  });

  it("refuses plaintext writes in SaaS production when the key is unset", async () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
    delete process.env.BOOK_SECRETS_KEY;
    resetDeploymentModeCacheForTests();
    await expect(
      encryptHouseholdBookField(
        "11111111-1111-4111-8111-111111111111",
        "DE89370400440532013000",
      ),
    ).rejects.toMatchObject({ code: "BOOK_ENCRYPTION_UNAVAILABLE" });
  });

  it("dual-reads leftover payee and notes when the envelope is off", async () => {
    delete process.env.BOOK_SECRETS_KEY;
    expect(
      await revealBudgetTransactionRows([
        {
          accountId: null,
          payee: "REWE SAGT DANKE",
          bankPayee: null,
          notes: "abo",
        },
      ]),
    ).toEqual([
      {
        accountId: null,
        payee: "REWE SAGT DANKE",
        bankPayee: null,
        notes: "abo",
        householdId: null,
      },
    ]);
  });

  it("dual-reads leftover holder names when the envelope is off", async () => {
    delete process.env.BOOK_SECRETS_KEY;
    expect(
      await revealRowsBookHolderName([
        {
          householdId: "11111111-1111-4111-8111-111111111111",
          remoteHolderName: "Nina Beispiel",
        },
      ]),
    ).toEqual([
      {
        householdId: "11111111-1111-4111-8111-111111111111",
        remoteHolderName: "Nina Beispiel",
      },
    ]);
  });

  it("passes leftover fields through when householdId is missing", async () => {
    expect(await encryptHouseholdBookField("", "DE89370400440532013000")).toBe(
      "DE89370400440532013000",
    );
    expect(
      await revealRowsBookIban([
        { householdId: null, iban: "DE89370400440532013000" },
      ]),
    ).toEqual([{ householdId: null, iban: "DE89370400440532013000" }]);
    expect(
      await revealRowsBookHolderName([
        { householdId: "", remoteHolderName: "Nina Beispiel" },
      ]),
    ).toEqual([{ householdId: "", remoteHolderName: "Nina Beispiel" }]);
  });

  it("does not throw when sealed fields cannot be unwrapped", async () => {
    delete process.env.BOOK_SECRETS_KEY;
    const householdId = "11111111-1111-4111-8111-111111111111";
    const sealed = encryptBookField(
      "DE89370400440532013000",
      mintBookDek(),
      householdId,
    );
    await expect(
      revealRowsBookIban([{ householdId, iban: sealed }]),
    ).resolves.toEqual([{ householdId, iban: null }]);
  });

  it("seals bulk budget fields synchronously with a preloaded DEK", () => {
    const householdId = "11111111-1111-4111-8111-111111111111";
    const dek = mintBookDek();
    const sealed = sealBudgetBookFieldsWithDek(householdId, dek, {
      payee: " REWE ",
      bankPayee: null,
      notes: "",
    });
    expect(sealed.bankPayee).toBeNull();
    expect(sealed.notes).toBe("");
    expect(isBookFieldCiphertext(sealed.payee)).toBe(true);
    expect(decryptBookField(sealed.payee ?? "", dek, householdId)).toBe("REWE");
    expect(sealBudgetBookFieldsWithDek(null, dek, { payee: "REWE" })).toEqual({
      payee: "REWE",
    });
  });

  it("refuses plaintext bulk seals in SaaS production without a DEK", () => {
    vi.stubEnv("NODE_ENV", "production");
    vi.stubEnv("DEPLOYMENT_MODE", "saas");
    vi.stubEnv("E2E_SKIP_RATE_LIMITS", "");
    resetDeploymentModeCacheForTests();
    expect(() =>
      sealBudgetBookFieldsWithDek(
        "11111111-1111-4111-8111-111111111111",
        null,
        { payee: "REWE" },
      ),
    ).toThrow(expect.objectContaining({ code: "BOOK_ENCRYPTION_UNAVAILABLE" }));
  });

  it("reveals budget rows from preloaded keys without DB lookups", async () => {
    const householdId = "11111111-1111-4111-8111-111111111111";
    const accountId = "22222222-2222-4222-8222-222222222222";
    const dek = mintBookDek();
    const rows = await revealBudgetTransactionRows(
      [
        {
          accountId,
          payee: encryptBookField("REWE", dek, householdId),
          bankPayee: null,
          notes: null,
        },
      ],
      {
        householdByAccount: new Map([[accountId, householdId]]),
        deks: new Map([[householdId, dek]]),
      },
    );
    expect(rows[0]?.payee).toBe("REWE");
  });
});
