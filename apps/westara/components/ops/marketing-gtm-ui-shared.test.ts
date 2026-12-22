import { describe, expect, it } from "vitest";

import {
  datetimeLocalDatePart,
  datetimeLocalTimePart,
  joinDatetimeLocal,
} from "@/components/ops/marketing-gtm-ui-shared";

describe("datetimeLocalDatePart", () => {
  it("reads the ISO day from a datetime-local value", () => {
    expect(datetimeLocalDatePart("2026-08-26T09:34")).toBe("2026-08-26");
  });

  it("returns empty when no calendar day is present", () => {
    expect(datetimeLocalDatePart("")).toBe("");
    expect(datetimeLocalDatePart("T09:34")).toBe("");
  });
});

describe("datetimeLocalTimePart", () => {
  it("reads HH:mm from a datetime-local value", () => {
    expect(datetimeLocalTimePart("2026-08-26T09:34")).toBe("09:34");
  });

  it("keeps a time-only draft so a later date can join it", () => {
    expect(datetimeLocalTimePart("T09:34")).toBe("09:34");
  });
});

describe("joinDatetimeLocal", () => {
  it("joins an ISO day with a clock time", () => {
    expect(joinDatetimeLocal("2026-08-26", "09:34")).toBe("2026-08-26T09:34");
  });

  it("defaults missing time to midnight when a day is set", () => {
    expect(joinDatetimeLocal("2026-08-26", "")).toBe("2026-08-26T00:00");
  });

  it("keeps time-only drafts when the day is still empty", () => {
    expect(joinDatetimeLocal("", "09:34")).toBe("T09:34");
    expect(joinDatetimeLocal("", "")).toBe("");
  });
});
