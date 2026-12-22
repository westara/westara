import { describe, expect, it } from "vitest";

import {
  CAPTAIN_POOL_OPTIONS,
  connectionHostLabel,
  driverSocketError,
  isDriverSocketEvent,
  isIdleConnectionTerminationError,
  isRetriableDbConnectionError,
  isStatementTimeoutError,
  poolClientErrorFields,
  statementTimeoutLogFields,
} from "./pool-config-shared";

describe("pool-config-shared", () => {
  it("caps each isolate and drops idle clients within 10s", () => {
    expect(CAPTAIN_POOL_OPTIONS.max).toBeGreaterThanOrEqual(1);
    expect(CAPTAIN_POOL_OPTIONS.max).toBeLessThanOrEqual(3);
    expect(CAPTAIN_POOL_OPTIONS.max).toBe(3);
    expect(CAPTAIN_POOL_OPTIONS.idleTimeoutMillis).toBe(10_000);
    expect(CAPTAIN_POOL_OPTIONS.connectionTimeoutMillis).toBe(10_000);
    expect(CAPTAIN_POOL_OPTIONS.maxUses).toBeGreaterThan(0);
    expect(Number.isFinite(CAPTAIN_POOL_OPTIONS.maxUses)).toBe(true);
    expect(CAPTAIN_POOL_OPTIONS.maxLifetimeSeconds).toBeGreaterThan(0);
    expect(CAPTAIN_POOL_OPTIONS.allowExitOnIdle).toBe(true);
  });

  it("connectionHostLabel strips userinfo", () => {
    expect(
      connectionHostLabel(
        "postgresql://neondb_owner:s3cret@ep-misty.example.com/neondb?sslmode=require",
      ),
    ).toBe("ep-misty.example.com/neondb");
    expect(connectionHostLabel("not-a-url")).toBe("unknown-host");
  });

  it("classifies Neon admin terminate and network drops as idle terminations", () => {
    expect(
      isIdleConnectionTerminationError(
        Object.assign(
          new Error("terminating connection due to administrator command"),
          {
            code: "57P01",
          },
        ),
      ),
    ).toBe(true);
    expect(
      isIdleConnectionTerminationError(
        Object.assign(new Error("Connection terminated unexpectedly"), {
          code: "ECONNRESET",
        }),
      ),
    ).toBe(true);
    // Neon serverless WebSocket: 08P01 "server conn crashed?" (Sentry JAVASCRIPT-NEXTJS-2)
    expect(
      isIdleConnectionTerminationError(
        Object.assign(new Error("server conn crashed?"), { code: "08P01" }),
      ),
    ).toBe(true);
    expect(
      isIdleConnectionTerminationError(new Error("server conn crashed?")),
    ).toBe(true);
    expect(
      isIdleConnectionTerminationError(
        new Error("syntax error at or near SELECT"),
      ),
    ).toBe(false);
  });

  it("unwraps Drizzle Failed query wrappers via cause for retries", () => {
    const cause = Object.assign(
      new Error("terminating connection due to administrator command"),
      { code: "57P01" },
    );
    const wrapped = Object.assign(
      new Error(
        'Failed query: select "token_version" from "users" where "users"."id" = $1 limit $2',
      ),
      { cause },
    );
    expect(isIdleConnectionTerminationError(wrapped)).toBe(true);
    expect(isRetriableDbConnectionError(wrapped)).toBe(true);
    expect(
      isRetriableDbConnectionError(new Error("syntax error at or near SELECT")),
    ).toBe(false);
    expect(
      isRetriableDbConnectionError(
        new Error(
          'Failed query: select "id", "name" from "users" where "users"."id" = $1 limit $2',
        ),
      ),
    ).toBe(false);
  });

  it("retries only connection-class failures, never generic query errors", () => {
    for (const code of ["ECONNRESET", "ETIMEDOUT", "ECONNREFUSED", "08006"]) {
      expect(
        isRetriableDbConnectionError(
          Object.assign(new Error("socket"), { code }),
        ),
      ).toBe(true);
    }
    expect(
      isRetriableDbConnectionError(
        new Error("Connection terminated unexpectedly"),
      ),
    ).toBe(true);
    expect(
      isRetriableDbConnectionError(new Error("Connection terminated")),
    ).toBe(true);
    expect(
      isRetriableDbConnectionError(
        Object.assign(new Error("Failed query: insert into t values ($1)"), {
          cause: Object.assign(new Error("read ECONNRESET"), {
            code: "ECONNRESET",
          }),
        }),
      ),
    ).toBe(true);
    expect(
      isRetriableDbConnectionError(
        Object.assign(new Error("Failed query: insert into t values ($1)"), {
          cause: Object.assign(
            new Error("duplicate key value violates unique constraint"),
            { code: "23505" },
          ),
        }),
      ),
    ).toBe(false);
    expect(
      isRetriableDbConnectionError(
        Object.assign(
          new Error("canceling statement due to statement timeout"),
          {
            code: "57014",
          },
        ),
      ),
    ).toBe(false);
    expect(isRetriableDbConnectionError(new Error("fetch failed"))).toBe(false);
  });

  it("classifies statement timeout without treating it as a dead connection", () => {
    const wrapped = Object.assign(
      new Error("Failed query: update budget_entries set actual = $1"),
      {
        cause: Object.assign(
          new Error("canceling statement due to statement timeout"),
          { code: "57014" },
        ),
      },
    );
    expect(isStatementTimeoutError(wrapped)).toBe(true);
    expect(isStatementTimeoutError(new Error("57014"))).toBe(false);
    expect(
      isStatementTimeoutError(
        new Error("canceling statement due to statement timeout"),
      ),
    ).toBe(true);
    expect(isRetriableDbConnectionError(wrapped)).toBe(false);
    expect(statementTimeoutLogFields(wrapped)).toEqual({
      code: "57014",
      message: "canceling statement due to statement timeout",
    });
  });

  it("treats Neon WebSocket events and Unhandled error as retriable", () => {
    const socketEvent = new Event("error");
    expect(isIdleConnectionTerminationError(socketEvent)).toBe(true);
    expect(poolClientErrorFields(socketEvent)).toEqual({
      code: "ECONNRESET",
      message: "driver socket error",
    });
    expect(isDriverSocketEvent(socketEvent)).toBe(true);
    expect(isDriverSocketEvent(new Error("nope"))).toBe(false);
    const normalized = driverSocketError(socketEvent);
    expect(normalized.message).toBe("Connection terminated unexpectedly");
    expect((normalized as { code?: string }).code).toBe("ECONNRESET");

    const begin = new Error("Failed query: begin \nparams: ");
    begin.cause = socketEvent;
    expect(isRetriableDbConnectionError(begin)).toBe(true);
    expect(isRetriableDbConnectionError(new Error("Unhandled error. ()"))).toBe(
      true,
    );
    expect(
      driverSocketError(new Error("Unhandled error. (socket hang up)")).message,
    ).toBe("socket hang up");
  });
});
