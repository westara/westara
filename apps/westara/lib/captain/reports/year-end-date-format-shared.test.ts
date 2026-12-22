import { describe, expect, it } from "vitest";

import { formatYearEndDateLabel } from "@/lib/captain/reports/year-end-date-format-shared";

describe("formatYearEndDateLabel", () => {
  it("uses exact Dec 31 template when flagged", () => {
    expect(
      formatYearEndDateLabel("2024-12-31", true, "en-US", "31 Dec {year}"),
    ).toBe("31 Dec 2024");
  });

  it("formats non-exact dates with locale-aware ordering", () => {
    expect(
      formatYearEndDateLabel("2024-06-15", false, "en-US", "31 Dec {year}"),
    ).toMatch(/6\/15\/2024|15\/6\/2024/);

    const deLabel = formatYearEndDateLabel(
      "2024-06-15",
      false,
      "de-DE",
      "31. Dez. {year}",
    );
    expect(deLabel).toContain("15");
    expect(deLabel).toContain("6");
    expect(deLabel).toContain("2024");
    expect(deLabel).not.toBe("15.06.2024");
  });
});
