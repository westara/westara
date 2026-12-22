import { describe, expect, it } from "vitest";
import {
  formatDbErrorForLog,
  isPostgresUniqueViolation,
  preserveTransactionError,
} from "@/lib/db/postgres-error-shared";

describe("isPostgresUniqueViolation", () => {
  it("matches 23505 on the error and nested drizzle causes", () => {
    expect(isPostgresUniqueViolation({ code: "23505" })).toBe(true);
    expect(
      isPostgresUniqueViolation({
        message: "Failed query",
        cause: { code: "23505" },
      }),
    ).toBe(true);
    expect(
      isPostgresUniqueViolation({
        message: "Failed query",
        cause: { cause: { code: "23505" } },
      }),
    ).toBe(true);
    expect(isPostgresUniqueViolation({ code: "23503" })).toBe(false);
    expect(isPostgresUniqueViolation(new Error("nope"))).toBe(false);
  });
});

describe("preserveTransactionError", () => {
  it("keeps a domain rejection and does not attach the rollback failure", () => {
    const original = Object.assign(new Error("monthly credits used up"), {
      name: "EntitlementError",
      code: "AI_MONTHLY_LIMIT_REACHED",
    });
    const rollback = Object.assign(new Error("Failed query: rollback"), {
      code: "57P01",
    });
    expect(preserveTransactionError(original, rollback)).toBe(original);
    expect(original.cause).toBeUndefined();
  });

  it("throws the driver error and keeps a failed rollback as cause", () => {
    const original = new Error(
      "Client has encountered a connection error and is not queryable",
    );
    const rollback = new Error("Failed query: rollback");
    expect(preserveTransactionError(original, rollback)).toBe(original);
    expect(original.cause).toBe(rollback);
  });

  it("does not replace an existing cause", () => {
    const socket = Object.assign(new Error("connection terminated"), {
      code: "57P01",
    });
    const original = new Error("timeout exceeded when trying to connect");
    original.cause = socket;
    const rollback = new Error("Failed query: rollback");
    preserveTransactionError(original, rollback);
    expect(original.cause).toBe(socket);
  });
});

describe("formatDbErrorForLog", () => {
  it("appends drizzle cause so Failed query is not the only line", () => {
    const err = Object.assign(
      new Error(
        'Failed query: select "id", "name" from "users" where "users"."id" = $1 limit $2',
      ),
      {
        cause: Object.assign(new Error("Connection terminated unexpectedly"), {
          code: "ECONNRESET",
        }),
      },
    );
    expect(formatDbErrorForLog(err)).toEqual({
      message:
        'Failed query: select "id", "name" from "users" where "users"."id" = $1 limit $2 | Connection terminated unexpectedly',
      code: "ECONNRESET",
    });
  });
});
