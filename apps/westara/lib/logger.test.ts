import { afterEach, describe, expect, it, vi } from "vitest";

import { logger, maskEmail } from "./logger";

function captureInfo(fn: () => void): Record<string, unknown> {
  const spy = vi.spyOn(console, "info").mockImplementation(() => {});
  try {
    fn();
    expect(spy).toHaveBeenCalledTimes(1);
    return JSON.parse(spy.mock.calls[0][0] as string);
  } finally {
    spy.mockRestore();
  }
}

afterEach(() => {
  vi.restoreAllMocks();
});

describe("maskEmail", () => {
  it("keeps only the first character of the local part", () => {
    expect(maskEmail("captain@example.com")).toBe("c***@example.com");
  });

  it("leaves non-emails untouched", () => {
    expect(maskEmail("not-an-email")).toBe("not-an-email");
  });
});

describe("logger", () => {
  it("emits a structured JSON line with level, event, and time", () => {
    const record = captureInfo(() => logger.info("auth.login.success"));
    expect(record.level).toBe("info");
    expect(record.event).toBe("auth.login.success");
    expect(typeof record.time).toBe("string");
  });

  it("masks email addresses in meta", () => {
    const record = captureInfo(() =>
      logger.info("auth.login.failed", { email: "captain@example.com" }),
    );
    expect(record.email).toBe("c***@example.com");
  });

  it("redacts sensitive keys regardless of value", () => {
    const record = captureInfo(() =>
      logger.info("test", {
        password: "supersecret",
        token: "abc.def",
        passwordHash: "$2b$12$x",
        apiKey: "k-123",
      }),
    );
    expect(record.password).toBe("[redacted]");
    expect(record.token).toBe("[redacted]");
    expect(record.passwordHash).toBe("[redacted]");
    expect(record.apiKey).toBe("[redacted]");
  });

  it("redacts a TradingView webhook token that shows up in free text", () => {
    const token = "Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MGFiY2RlZmdoaWo";
    const record = captureInfo(() =>
      logger.info("test", {
        url: `https://app.westara.io/api/webhooks/tradingview/${token}`,
        note: `POST /api/webhooks/tradingview/${token} 500`,
      }),
    );
    expect(JSON.stringify(record)).not.toContain(token);
    expect(record.note).toBe("POST /api/webhooks/tradingview/[redacted] 500");
  });

  it("redacts nested sensitive values", () => {
    const record = captureInfo(() =>
      logger.info("test", { user: { secret: "x", id: "u1" } }),
    );
    expect(record.user).toEqual({ secret: "[redacted]", id: "u1" });
  });

  it("serializes Error objects to name and message only", () => {
    const record = captureInfo(() =>
      logger.info("test", { err: new Error("boom") }),
    );
    expect(record.err).toEqual({ name: "Error", message: "boom" });
  });

  it("keeps one level of Error.cause", () => {
    const err = new Error("Failed query: begin \nparams: ");
    err.cause = new Error("Connection terminated unexpectedly");
    const record = captureInfo(() => logger.info("test", { err }));
    expect(record.err).toEqual({
      name: "Error",
      message: "Failed query: begin \nparams: ",
      cause: {
        name: "Error",
        message: "Connection terminated unexpectedly",
      },
    });
  });

  it("redacts connectionString keys and credentials inside postgres URLs", () => {
    const record = captureInfo(() =>
      logger.info("test", {
        connectionString:
          "postgresql://neondb_owner:s3cret@ep-x.neon.tech/neondb",
        note: "url postgresql://u:p@host/db in free text",
        err: new Error(
          "fail postgresql://neondb_owner:leak@ep-x.neon.tech/neondb",
        ),
      }),
    );
    expect(record.connectionString).toBe("[redacted]");
    expect(record.note).toBe(
      "url postgresql://u:[redacted]@host/db in free text",
    );
    expect(record.err).toEqual({
      name: "Error",
      message:
        "fail postgresql://neondb_owner:[redacted]@ep-x.neon.tech/neondb",
    });
  });

  it("redacts a wrong-checksum IBAN in free text (logs never weaker)", () => {
    const record = captureInfo(() =>
      logger.info("test", { note: "typo DE00 1234 5678 9012 3456 78 end" }),
    );
    // Loose layer may also eat the next short word; over-redaction is fine.
    expect(String(record.note)).toMatch(/^typo \[account\]/);
    expect(String(record.note)).not.toMatch(/DE00|1234|5678/);
  });

  it("redacts IBAN and payee keys and IBAN-like tokens in free text", () => {
    const compact = "DE89370400440532013000";
    const spaced = "DE89 3704 0044 0532 0130 00";
    const record = captureInfo(() =>
      logger.info("test", {
        iban: compact,
        ibanLast4: "3000",
        payee: "REWE SAGT DANKE",
        remittance: "Miete",
        note: `paid via ${spaced}`,
        err: new Error(`vendor ${compact} timeout`),
      }),
    );
    expect(record.iban).toBe("[redacted]");
    expect(record.payee).toBe("[redacted]");
    expect(record.remittance).toBe("[redacted]");
    expect(record.ibanLast4).toBe("3000");
    expect(String(record.note)).not.toMatch(/DE89/i);
    expect(String(record.note)).toContain("[account]");
    expect(record.err).toEqual({
      name: "Error",
      message: "vendor [account] timeout",
    });
  });
});
