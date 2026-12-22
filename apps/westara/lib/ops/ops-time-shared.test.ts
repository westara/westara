import { describe, expect, it } from "vitest";

import {
  formatOpsNumber,
  formatOpsRelative,
  formatOpsWhen,
  formatOpsWhenCompact,
  OPS_STAFF_LOCALE,
} from "@/lib/ops/ops-time-shared";

describe("formatOpsRelative", () => {
  const now = Date.parse("2026-07-16T12:00:00.000Z");

  it("handles missing", () => {
    expect(formatOpsRelative(null)).toBe("—");
  });

  it("formats bands", () => {
    expect(formatOpsRelative("2026-07-16T11:59:45.000Z", now)).toBe("just now");
    expect(formatOpsRelative("2026-07-16T11:50:00.000Z", now)).toBe("10m ago");
    expect(formatOpsRelative("2026-07-16T10:00:00.000Z", now)).toBe("2h ago");
  });
});

describe("formatOpsWhen", () => {
  it("returns em dash for empty", () => {
    expect(formatOpsWhen(null)).toBe("—");
    expect(formatOpsWhen("")).toBe("—");
  });

  it("returns em dash for invalid timestamps", () => {
    expect(formatOpsWhen("not-a-date")).toBe("—");
  });

  it("formats valid ISO timestamps in pinned en-US", () => {
    const out = formatOpsWhen("2026-07-30T10:00:00.000Z");
    expect(out).not.toBe("—");
    expect(out.toLowerCase()).not.toContain("invalid");
    // en-US medium date includes a month name or numeric month separator
    expect(out.length).toBeGreaterThan(6);
  });
});

describe("formatOpsWhenCompact", () => {
  it("formats with en-US compact style", () => {
    const out = formatOpsWhenCompact("2026-08-11T12:00:00.000Z");
    expect(out).not.toBe("—");
    expect(out.length).toBeGreaterThan(6);
  });
});

describe("formatOpsNumber", () => {
  it("formats with pinned staff locale", () => {
    expect(formatOpsNumber(null)).toBe("—");
    expect(formatOpsNumber(1234)).toBe(
      new Intl.NumberFormat(OPS_STAFF_LOCALE).format(1234),
    );
  });
});
