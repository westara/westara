import { createCipheriv, randomBytes } from "node:crypto";

import { afterEach, describe, expect, it } from "vitest";

import {
  BOOK_DEK_WRAP_PREFIX,
  BOOK_FIELD_PREFIX,
  decryptBookField,
  encryptBookField,
  isBookFieldCiphertext,
  mintBookDek,
  parseBookAesKey,
  planBookDekRewrap,
  rekeyBookField,
  revealBookField,
  unwrapBookDek,
  unwrapBookDekWithConfiguredKeys,
  wrapBookDek,
} from "@/lib/crypto/book-envelope-core";

const KEK = Buffer.alloc(32, 9);
const HOUSEHOLD = "11111111-1111-4111-8111-111111111111";

describe("book-envelope-core", () => {
  afterEach(() => {
    delete process.env.BOOK_SECRETS_KEY;
  });

  it("parses 32-byte base64 and hex keys", () => {
    expect(
      parseBookAesKey(Buffer.alloc(32, 1).toString("base64"))?.length,
    ).toBe(32);
    expect(parseBookAesKey(Buffer.alloc(32, 2).toString("hex"))?.length).toBe(
      32,
    );
    expect(parseBookAesKey("")).toBeNull();
  });

  it("wraps a DEK so rotating INTEGRATION_SECRETS_KEY is irrelevant", () => {
    const dek = mintBookDek();
    const wrapped = wrapBookDek(dek, KEK, HOUSEHOLD);
    expect(wrapped.startsWith(BOOK_DEK_WRAP_PREFIX)).toBe(true);
    expect(unwrapBookDek(wrapped, KEK, HOUSEHOLD).equals(dek)).toBe(true);
    expect(() =>
      unwrapBookDek(wrapped, KEK, "22222222-2222-4222-8222-222222222222"),
    ).toThrow();
  });

  it("round-trips a leftover IBAN bound to the household", () => {
    const dek = mintBookDek();
    const iban = "DE89370400440532013000";
    const sealed = encryptBookField(iban, dek, HOUSEHOLD);
    expect(sealed.startsWith(BOOK_FIELD_PREFIX)).toBe(true);
    expect(isBookFieldCiphertext(sealed)).toBe(true);
    expect(decryptBookField(sealed, dek, HOUSEHOLD)).toBe(iban);
    expect(encryptBookField(sealed, dek, HOUSEHOLD)).toBe(sealed);
  });

  it("re-wraps a DEK onto the next KEK and leaves field ciphertext alone", () => {
    const previous = Buffer.alloc(32, 4);
    const current = Buffer.alloc(32, 5);
    const dek = mintBookDek();
    const sealed = encryptBookField("REWE SAGT DANKE", dek, HOUSEHOLD);
    const wrapped = wrapBookDek(dek, previous, HOUSEHOLD);
    const plan = planBookDekRewrap(wrapped, HOUSEHOLD, current, previous);
    expect(plan.status).toBe("rewrapped");
    if (plan.status !== "rewrapped") return;
    expect(plan.wrapped).not.toBe(wrapped);
    expect(unwrapBookDek(plan.wrapped, current, HOUSEHOLD).equals(dek)).toBe(
      true,
    );
    expect(decryptBookField(sealed, dek, HOUSEHOLD)).toBe("REWE SAGT DANKE");
    expect(
      planBookDekRewrap(plan.wrapped, HOUSEHOLD, current, previous),
    ).toEqual({ status: "current" });
    expect(planBookDekRewrap(null, HOUSEHOLD, current, previous)).toEqual({
      status: "empty",
    });
    expect(
      planBookDekRewrap("wrap:book:v1:nope", HOUSEHOLD, current, previous),
    ).toEqual({ status: "failed" });
    expect(() =>
      planBookDekRewrap(wrapped, HOUSEHOLD, previous, previous),
    ).toThrow(/must differ/);
  });

  it("unwraps a DEK with the previous book key when the current key misses", () => {
    const previous = Buffer.alloc(32, 6);
    const current = Buffer.alloc(32, 7);
    const dek = mintBookDek();
    const wrapped = wrapBookDek(dek, previous, HOUSEHOLD);
    const priorCurrent = process.env.BOOK_SECRETS_KEY;
    const priorPrevious = process.env.BOOK_SECRETS_KEY_PREVIOUS;
    process.env.BOOK_SECRETS_KEY = current.toString("base64");
    process.env.BOOK_SECRETS_KEY_PREVIOUS = previous.toString("base64");
    try {
      expect(
        unwrapBookDekWithConfiguredKeys(wrapped, HOUSEHOLD).equals(dek),
      ).toBe(true);
    } finally {
      if (priorCurrent === undefined) delete process.env.BOOK_SECRETS_KEY;
      else process.env.BOOK_SECRETS_KEY = priorCurrent;
      if (priorPrevious === undefined) {
        delete process.env.BOOK_SECRETS_KEY_PREVIOUS;
      } else {
        process.env.BOOK_SECRETS_KEY_PREVIOUS = priorPrevious;
      }
    }
  });

  it("rekeys a sealed field onto another household", () => {
    const fromDek = mintBookDek();
    const toDek = mintBookDek();
    const nextHousehold = "22222222-2222-4222-8222-222222222222";
    const sealed = encryptBookField("REWE SAGT DANKE", fromDek, HOUSEHOLD);
    const moved = rekeyBookField(
      sealed,
      fromDek,
      HOUSEHOLD,
      toDek,
      nextHousehold,
    );
    expect(moved?.startsWith(BOOK_FIELD_PREFIX)).toBe(true);
    expect(moved).not.toBe(sealed);
    expect(decryptBookField(moved ?? "", toDek, nextHousehold)).toBe(
      "REWE SAGT DANKE",
    );
    expect(
      rekeyBookField("plain", fromDek, HOUSEHOLD, toDek, nextHousehold),
    ).toBe("plain");
    expect(rekeyBookField(null, fromDek, HOUSEHOLD, toDek, nextHousehold)).toBe(
      null,
    );
    expect(() =>
      rekeyBookField(sealed, toDek, HOUSEHOLD, toDek, nextHousehold),
    ).toThrow();
  });

  it("dual-reads leftover plaintext", () => {
    const dek = mintBookDek();
    expect(revealBookField("DE89370400440532013000", dek, HOUSEHOLD)).toBe(
      "DE89370400440532013000",
    );
    expect(revealBookField("3000", dek, HOUSEHOLD)).toBe("3000");
    expect(revealBookField(null, dek, HOUSEHOLD)).toBeNull();
  });

  it("fail-softs sealed fields when the DEK cannot authenticate", () => {
    const dek = mintBookDek();
    const otherDek = mintBookDek();
    const sealed = encryptBookField("REWE SAGT DANKE", dek, HOUSEHOLD);
    expect(revealBookField(sealed, dek, HOUSEHOLD)).toBe("REWE SAGT DANKE");
    expect(revealBookField(sealed, otherDek, HOUSEHOLD)).toBeNull();
    expect(
      revealBookField(sealed, dek, "22222222-2222-4222-8222-222222222222"),
    ).toBeNull();
    expect(revealBookField(sealed, null, HOUSEHOLD)).toBeNull();
  });

  it("decrypts ciphertext sealed with Node's default 16-byte tag", () => {
    const dek = mintBookDek();
    const iv = randomBytes(12);
    const cipher = createCipheriv("aes-256-gcm", dek, iv);
    cipher.setAAD(Buffer.from(HOUSEHOLD, "utf8"));
    const body = Buffer.concat([
      cipher.update("legacy", "utf8"),
      cipher.final(),
    ]);
    const tag = cipher.getAuthTag();
    expect(tag.length).toBe(16);
    const sealed = `${BOOK_FIELD_PREFIX}${Buffer.concat([iv, tag, body]).toString("base64")}`;
    expect(decryptBookField(sealed, dek, HOUSEHOLD)).toBe("legacy");
  });

  it("rejects payloads with a truncated auth tag", () => {
    const dek = mintBookDek();
    const sealed = encryptBookField("x", dek, HOUSEHOLD);
    const raw = Buffer.from(sealed.slice(BOOK_FIELD_PREFIX.length), "base64");
    const truncated = `${BOOK_FIELD_PREFIX}${raw.subarray(0, 12 + 8).toString("base64")}`;
    expect(() => decryptBookField(truncated, dek, HOUSEHOLD)).toThrow(
      "BOOK_FIELD_INVALID",
    );
    expect(revealBookField(truncated, dek, HOUSEHOLD)).toBeNull();

    const wrapped = wrapBookDek(dek, KEK, HOUSEHOLD);
    const wrapRaw = Buffer.from(
      wrapped.slice(BOOK_DEK_WRAP_PREFIX.length),
      "base64",
    );
    const truncatedWrap = `${BOOK_DEK_WRAP_PREFIX}${wrapRaw.subarray(0, 12 + 4).toString("base64")}`;
    expect(() => unwrapBookDek(truncatedWrap, KEK, HOUSEHOLD)).toThrow(
      "BOOK_DEK_WRAP_INVALID",
    );
  });
});
