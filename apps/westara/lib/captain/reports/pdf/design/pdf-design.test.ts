import { describe, expect, it } from "vitest";

import {
  pdfAnnualGrowthPct,
  pdfMonthlySums,
  pdfSavingsRatePct,
  pdfSharesTo100,
} from "@/lib/captain/reports/pdf/design/pdf-insights";
import { planTablePages } from "@/lib/captain/reports/pdf/design/pdf-layout";
import {
  PDF_COLOR,
  PDF_FILL_OTHER,
  PDF_MIN_TEXT_PT,
  PDF_SERIES,
  PDF_TEXT,
  type PdfRgb,
  pdfSeriesFill,
} from "@/lib/captain/reports/pdf/design/pdf-tokens";

function luminance(color: PdfRgb): number {
  const [r = 0, g = 0, b = 0] = color.map((channel) => {
    const value = channel / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: PdfRgb, b: PdfRgb): number {
  const [low = 0, high = 0] = [luminance(a), luminance(b)].sort(
    (x, y) => x - y,
  );
  return (high + 0.05) / (low + 0.05);
}

describe("PDF tokens", () => {
  it("keeps every text style at 7 pt or more", () => {
    for (const [name, style] of Object.entries(PDF_TEXT)) {
      expect(style.size, name).toBeGreaterThanOrEqual(PDF_MIN_TEXT_PT);
    }
  });

  it("keeps text and series colours readable on paper", () => {
    const text = [
      PDF_COLOR.ink,
      PDF_COLOR.muted,
      PDF_COLOR.gain,
      PDF_COLOR.loss,
      ...Object.values(PDF_SERIES),
    ];
    for (const color of text) {
      expect(contrast(color, PDF_COLOR.ground)).toBeGreaterThanOrEqual(4.5);
      expect(contrast(color, PDF_COLOR.tile)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("folds everything past the six series into Other", () => {
    expect(pdfSeriesFill(5)).not.toBe(PDF_FILL_OTHER);
    expect(pdfSeriesFill(6)).toBe(PDF_FILL_OTHER);
  });
});

describe("PDF insight maths", () => {
  it("rounds shares so they add up to exactly 100", () => {
    const shares = pdfSharesTo100([1, 1, 1]);
    expect(shares).toEqual([33.4, 33.3, 33.3]);
    expect(pdfSharesTo100([0, 0])).toEqual([0, 0]);
    expect(pdfSharesTo100([50, -10, 50])).toEqual([50, 0, 50]);
  });

  it("says nothing when growth or savings cannot be worked out", () => {
    expect(pdfAnnualGrowthPct(100, 121, 2)).toBeCloseTo(10);
    expect(pdfAnnualGrowthPct(0, 121, 2)).toBeNull();
    expect(pdfAnnualGrowthPct(100, 121, 0)).toBeNull();
    expect(pdfSavingsRatePct(5000, 4000)).toBeCloseTo(20);
    expect(pdfSavingsRatePct(0, 100)).toBeNull();
  });

  it("puts amounts in their month and leaves other years out", () => {
    const rows = [
      { day: "2026-01-31", amount: 0.1 },
      { day: "2026-01-02", amount: 0.2 },
      { day: "2026-12-31", amount: 5 },
      { day: "2025-12-31", amount: 9 },
    ];
    const sums = pdfMonthlySums(
      rows,
      2026,
      (row) => row.day,
      (row) => row.amount,
    );
    expect(sums).toHaveLength(12);
    expect(sums[0]).toBeCloseTo(0.3);
    expect(sums[11]).toBe(5);
    expect(sums.reduce((a, b) => a + b, 0)).toBeCloseTo(5.3);
  });
});

describe("planTablePages", () => {
  const plan = (rows: number, firstRoom: number, pageRoom = 100) =>
    planTablePages({
      rowHeights: Array.from({ length: rows }, () => 10),
      headHeight: 10,
      footHeight: 10,
      firstRoom,
      pageRoom,
    });

  it("keeps a table that fits on one page", () => {
    expect(plan(5, 100)).toEqual([5]);
  });

  it("never drops a row and never leaves one or two rows alone", () => {
    for (let rows = 1; rows <= 40; rows += 1) {
      for (const room of [20, 45, 100]) {
        const pages = plan(rows, room);
        expect(
          pages.reduce((a, b) => a + b, 0),
          `${rows}/${room}`,
        ).toBe(rows);
        if (rows >= 3) {
          expect(pages.at(-1), `${rows}/${room}`).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it("starts on a new page when the first one has no room", () => {
    expect(plan(5, 20)).toEqual([0, 5]);
  });
});
