import { describe, expect, it } from "vitest";

import {
  clampPercentFigure,
  classifyAmountChrome,
  isBareNumericFigure,
  isFormattedNumericZero,
  opticalSignDirection,
  opticalSignGlyph,
  splitFigureGlyphs,
  splitFormattedAmount,
  splitNumericDate,
  splitNumericText,
} from "@/lib/captain/core/formatted-amount-shared";
import {
  formatEur,
  formatMoney,
  formatPctPoints,
  formatSignedEur,
  formatSignedEurCompact,
  formatSignedPct,
  protectNumericDisplay,
} from "@/lib/captain/core/formatters";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

describe("splitFormattedAmount", () => {
  const de = formatLocaleForUiLocale("de");

  it("splits German EUR with grouping dots and decimal comma", () => {
    const raw = formatEur(1332.75, true, de);
    const parts = splitFormattedAmount(raw);
    expect(raw).toMatch(/1\.332,75/);
    expect(parts.currency).toBe("€");
    expect(parts.currencyPlacement).toBe("suffix");
    expect(parts.currencyIsSymbol).toBe(true);
    expect(parts.figure).toBe("1.332,75");
    expect(parts.figure).not.toContain("€");
  });

  it("splits a large Vermögen-scale amount", () => {
    const raw = formatEur(391044.35, true, de);
    const parts = splitFormattedAmount(raw);
    expect(parts.figure).toBe("391.044,35");
    expect(parts.currency).toBe("€");
  });

  it("keeps the protected minus + word joiner on the figure", () => {
    const raw = formatSignedEur(-1332.75, de);
    const parts = splitFormattedAmount(raw);
    expect(parts.figure.startsWith("−\u2060")).toBe(true);
    expect(parts.figure).toContain("1.332,75");
    expect(parts.currency).toBe("€");
  });

  it("splits compact whole-euro KPI amounts", () => {
    const raw = formatSignedEurCompact(391044, de);
    const parts = splitFormattedAmount(raw);
    expect(parts.currency).toBe("€");
    expect(parts.figure).toMatch(/391\.?044/);
    expect(parts.figure).not.toContain("€");
  });

  it("splits USD and BTC suffixes without treating them as body copy", () => {
    const usd = splitFormattedAmount(formatMoney(1234.5, "USD", true, de));
    expect(usd.figure).toMatch(/1\.234,50/);
    expect(usd.currency).toMatch(/\$|USD|US\$/);

    const btc = splitFormattedAmount(formatMoney(0.01234567, "BTC", true, de));
    expect(btc.currency).toBe("BTC");
    expect(btc.currencyIsSymbol).toBe(false);
    expect(btc.figure).toMatch(/0,01234567/);
  });

  it("splits percent suffixes the same way as euro", () => {
    const glued = splitFormattedAmount(`${formatPctPoints(12.5, de)}%`);
    expect(glued.currency).toBe("%");
    expect(glued.figure).toMatch(/12,5/);
    expect(glued.figure).not.toContain("%");

    const signed = splitFormattedAmount(formatSignedPct(1.25, de));
    expect(signed.currency).toBe("%");
    expect(signed.figure).toMatch(/1,25/);
  });

  it("leaves em dash and dates unsplit", () => {
    expect(splitFormattedAmount("—").currency).toBeNull();
    expect(splitFormattedAmount("13.08.2026").currency).toBeNull();
  });

  it("splits grouping dots and the decimal comma from digits", () => {
    expect(splitFigureGlyphs("1.332,75")).toEqual([
      { kind: "digits", text: "1" },
      { kind: "punct", text: "." },
      { kind: "digits", text: "332" },
      { kind: "punct", text: "," },
      { kind: "digits", text: "75" },
    ]);
    expect(splitFigureGlyphs("−\u20601.332,75")[0]).toEqual({
      kind: "sign",
      text: "−\u2060",
    });
  });

  it("pulls percent tokens out of mixed KPI hint copy", () => {
    expect(splitNumericText("12,3% weight")).toEqual([
      { kind: "amount", text: "12,3%" },
      { kind: "text", text: " weight" },
    ]);
    expect(splitNumericText("0,0% Aktien · 100,0% EUR · 0,0% BTC")).toEqual([
      { kind: "amount", text: "0,0%" },
      { kind: "text", text: " Aktien · " },
      { kind: "amount", text: "100,0%" },
      { kind: "text", text: " EUR · " },
      { kind: "amount", text: "0,0%" },
      { kind: "text", text: " BTC" },
    ]);
    const signed = formatSignedPct(1.25, de);
    const mixed = splitNumericText(`${signed} · drivers`);
    expect(mixed[0]).toEqual({ kind: "amount", text: signed });
    expect(mixed[1]?.text).toMatch(/·/);
    // Sleeve caption protects the line again. The % must stay one amount
    // so the dreieck replaces "+" and the sign stays off the euro.
    const sleeve = protectNumericDisplay(
      `+17.306\u00A0€ (${formatSignedPct(8.8, de)})`,
    );
    const percent = splitNumericText(sleeve).find(
      (part) => part.kind === "amount" && part.text.includes("%"),
    );
    expect(percent?.kind).toBe("amount");
    const percentParts = splitFormattedAmount(percent?.text ?? "");
    expect(percentParts.currency).toBe("%");
    expect(
      opticalSignDirection(
        splitFigureGlyphs(percentParts.figure)[0]?.text ?? "",
      ),
    ).toBe("up");
    const doubled = splitFormattedAmount(`+\u2060\u20608,80\u00A0%`);
    expect(doubled.currency).toBe("%");
    expect(
      opticalSignDirection(splitFigureGlyphs(doubled.figure)[0]?.text ?? ""),
    ).toBe("up");
    expect(splitNumericText("13.08.2026")[0]).toEqual({
      kind: "date",
      text: "13.08.2026",
    });
  });

  it("pulls bare qty figures out of mixed unit copy so the decimal comma matches %", () => {
    expect(splitNumericText("0,4 months")).toEqual([
      { kind: "amount", text: "0,4" },
      { kind: "text", text: " months" },
    ]);
    expect(splitNumericText("0,6 Monate")).toEqual([
      { kind: "amount", text: "0,6" },
      { kind: "text", text: " Monate" },
    ]);
    expect(
      splitFigureGlyphs("0,4").some(
        (glyph) => glyph.kind === "punct" && glyph.text === ",",
      ),
    ).toBe(true);
    expect(splitNumericText("30d −7,3%")).toEqual([
      { kind: "text", text: "30d " },
      { kind: "amount", text: "−7,3%" },
    ]);
  });

  it("pulls numeric dates out of mixed copy", () => {
    expect(splitNumericText("15.03.2026")).toEqual([
      { kind: "date", text: "15.03.2026" },
    ]);
    expect(splitNumericText("Cash as of 15.03.2026")).toEqual([
      { kind: "text", text: "Cash as of " },
      { kind: "date", text: "15.03.2026" },
    ]);
  });

  it("splits numeric calendar dates without treating dots as grouping", () => {
    expect(splitNumericDate("13.08.2026")).toEqual([
      { kind: "digits", text: "13" },
      { kind: "punct", text: "." },
      { kind: "digits", text: "08" },
      { kind: "punct", text: "." },
      { kind: "digits", text: "2026" },
    ]);
    expect(splitNumericDate("13.08.")).toEqual([
      { kind: "digits", text: "13" },
      { kind: "punct", text: "." },
      { kind: "digits", text: "08" },
      { kind: "punct", text: "." },
    ]);
    expect(splitNumericDate("13.08")).toEqual([
      { kind: "digits", text: "13" },
      { kind: "punct", text: "." },
      { kind: "digits", text: "08" },
    ]);
    expect(splitNumericDate("—")).toBeNull();
    expect(splitNumericDate("1.250,50")).toBeNull();
    expect(splitNumericDate("1.250")).toBeNull();
  });

  it("treats bare qty figures as numeric, not dates", () => {
    expect(isBareNumericFigure("12,50")).toBe(true);
    expect(isBareNumericFigure("1.250")).toBe(true);
    expect(isBareNumericFigure("0,4")).toBe(true);
    expect(isBareNumericFigure("13.08.2026")).toBe(false);
    expect(isBareNumericFigure("13.08.")).toBe(false);
    expect(isBareNumericFigure("13.08")).toBe(false);
    expect(isBareNumericFigure("1,")).toBe(false);
    expect(isBareNumericFigure("0,4 months")).toBe(false);
  });

  it("detects formatted numeric zeros for quiet table chrome", () => {
    expect(isFormattedNumericZero(formatEur(0, true, de))).toBe(true);
    expect(isFormattedNumericZero(formatSignedEur(0, de))).toBe(true);
    expect(isFormattedNumericZero(formatSignedPct(0, de))).toBe(true);
    expect(isFormattedNumericZero("0,00 €")).toBe(true);
    expect(isFormattedNumericZero("0%")).toBe(true);
    expect(isFormattedNumericZero(formatEur(0.01, true, de))).toBe(false);
    expect(isFormattedNumericZero("1.000,00 €")).toBe(false);
    expect(isFormattedNumericZero("—")).toBe(false);
  });

  it("treats Ø as chrome: empty vs average vs real zero", () => {
    expect(classifyAmountChrome("Ø")).toEqual({ kind: "empty", glyph: "Ø" });
    expect(classifyAmountChrome("Ø,7")).toEqual({ kind: "empty", glyph: "Ø" });
    expect(classifyAmountChrome("Ø,7%")).toEqual({ kind: "empty", glyph: "Ø" });
    expect(classifyAmountChrome("—")).toEqual({ kind: "empty", glyph: "—" });
    expect(classifyAmountChrome("Ø 0,7%")).toEqual({
      kind: "average",
      rest: "0,7%",
    });
    expect(classifyAmountChrome("Ø0,7 €")).toEqual({
      kind: "average",
      rest: "0,7 €",
    });
    expect(classifyAmountChrome("0,7%")).toEqual({
      kind: "figure",
      text: "0,7%",
    });
    expect(splitNumericText("Ø,7")[0]).toEqual({
      kind: "chrome",
      text: "Ø",
    });
    expect(splitNumericText("Ø 0,7%")).toEqual([
      { kind: "chrome", text: "Ø" },
      { kind: "amount", text: "0,7%" },
    ]);
  });

  it("clamps percent figures to one decimal comma digit", () => {
    expect(clampPercentFigure("27,65")).toBe("27,7");
    expect(clampPercentFigure("+\u206027,65")).toBe("+\u206027,7");
    expect(clampPercentFigure("27,6")).toBe("27,6");
    expect(clampPercentFigure("27")).toBe("27");
    expect(clampPercentFigure("99,96")).toBe("100,0");
  });

  it("keeps the decimal comma on compact sleeve percents", () => {
    for (const pct of [59.5, 1.3, 39.2]) {
      const raw = `${formatPctPoints(pct, de)}%`;
      const parts = splitFormattedAmount(raw);
      expect(parts.currency).toBe("%");
      expect(parts.figure).toContain(",");
      expect(parts.figure.replace(",", "")).not.toBe(parts.figure);
      expect(clampPercentFigure(parts.figure)).toContain(",");
      expect(
        splitFigureGlyphs(clampPercentFigure(parts.figure)).some(
          (glyph) => glyph.kind === "punct" && glyph.text === ",",
        ),
      ).toBe(true);
    }
  });

  it("maps visual minus to U+2212 and keeps plus from the same face", () => {
    expect(opticalSignGlyph("-\u2060")).toBe("\u2212");
    expect(opticalSignGlyph("−\u2060")).toBe("\u2212");
    expect(opticalSignGlyph("+\u2060")).toBe("+");
    expect(opticalSignGlyph("+")).toBe("+");
    expect(opticalSignDirection("+")).toBe("up");
    expect(opticalSignDirection("−\u2060")).toBe("down");
    expect(opticalSignDirection("1")).toBeNull();
  });
});
