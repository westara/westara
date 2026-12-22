import { describe, expect, it } from "vitest";

import {
  formatIsoDateForGermanInput,
  maskGermanDateInput,
  maskUsDateInput,
  parseGermanDateInput,
  parseLocaleDateInput,
  parseUsDateInput,
} from "@/lib/captain/core/date-input-shared";

describe("formatIsoDateForGermanInput", () => {
  it("formats ISO dates as DD.MM.YYYY", () => {
    expect(formatIsoDateForGermanInput("2026-01-15")).toBe("15.01.2026");
    expect(formatIsoDateForGermanInput("2024-12-31")).toBe("31.12.2024");
  });

  it("returns empty for invalid ISO values", () => {
    expect(formatIsoDateForGermanInput("")).toBe("");
    expect(formatIsoDateForGermanInput("15.01.2026")).toBe("");
  });
});

describe("maskGermanDateInput", () => {
  it("inserts dot separators while typing digits", () => {
    expect(maskGermanDateInput("15")).toBe("15");
    expect(maskGermanDateInput("1501")).toBe("15.01");
    expect(maskGermanDateInput("15012026")).toBe("15.01.2026");
    expect(maskGermanDateInput("15.01.2026")).toBe("15.01.2026");
  });
});

describe("parseGermanDateInput", () => {
  it("parses German dates to ISO", () => {
    expect(parseGermanDateInput("15.01.2026")).toBe("2026-01-15");
    expect(parseGermanDateInput("1.1.2026")).toBe("2026-01-01");
  });

  it("rejects invalid calendar dates", () => {
    expect(parseGermanDateInput("31.02.2026")).toBeNull();
    expect(parseGermanDateInput("32.01.2026")).toBeNull();
    expect(parseGermanDateInput("15/01/2026")).toBeNull();
    expect(parseGermanDateInput("2026-01-15")).toBeNull();
  });
});

describe("parseUsDateInput", () => {
  it("parses US dates to ISO", () => {
    expect(parseUsDateInput("01/15/2026")).toBe("2026-01-15");
    expect(parseUsDateInput("1/1/2026")).toBe("2026-01-01");
  });
});

describe("parseLocaleDateInput", () => {
  it("routes by locale", () => {
    expect(parseLocaleDateInput("15.01.2026", "de-DE")).toBe("2026-01-15");
    expect(parseLocaleDateInput("15.01.2026", "en-DE")).toBe("2026-01-15");
    expect(parseLocaleDateInput("01/15/2026", "en-US")).toBe("2026-01-15");
  });
});

describe("maskUsDateInput", () => {
  it("inserts slash separators while typing digits", () => {
    expect(maskUsDateInput("01")).toBe("01");
    expect(maskUsDateInput("0115")).toBe("01/15");
    expect(maskUsDateInput("01152026")).toBe("01/15/2026");
  });
});
