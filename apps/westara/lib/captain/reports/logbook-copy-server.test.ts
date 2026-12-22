import { describe, expect, it } from "vitest";
import { type ZodError, z } from "zod";

import {
  formatLogbookBulkPatchApiErrorForLocale,
  resolveLogbookBulkPatchZodErrorCode,
} from "@/lib/captain/reports/logbook-copy-server";

describe("resolveLogbookBulkPatchZodErrorCode", () => {
  it("finds the first api.* custom issue", () => {
    const schema = z
      .object({ id: z.string().uuid() })
      .superRefine((_value, ctx) => {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "api.noScope",
        });
      });

    let caught: ZodError | null = null;
    try {
      schema.parse({ id: "not-a-uuid" });
    } catch (err) {
      caught = err as ZodError;
    }

    expect(resolveLogbookBulkPatchZodErrorCode(caught)).toBe("api.noScope");
  });

  it("falls back to invalid payload for standard schema errors", () => {
    const schema = z.object({ id: z.string().uuid() });
    let caught: ZodError | null = null;
    try {
      schema.parse({ id: "not-a-uuid" });
    } catch (err) {
      caught = err as ZodError;
    }

    expect(resolveLogbookBulkPatchZodErrorCode(caught)).toBe(
      "api.invalidPayload",
    );
  });
});

describe("formatLogbookBulkPatchApiErrorForLocale", () => {
  it("returns German bulk API copy", () => {
    expect(
      formatLogbookBulkPatchApiErrorForLocale("de", "api.invalidTicker"),
    ).toBe("Gültigen Ticker eingeben");
  });
});
