import { describe, expect, it } from "vitest";

import {
  decodeXmlEntities,
  foldEuropeanLetters,
  nfcDisplayText,
  repairReplacementChars,
} from "@/lib/captain/core/european-letters-shared";

describe("foldEuropeanLetters", () => {
  it("folds German umlauts the way captains type them", () => {
    expect(foldEuropeanLetters("Büdingen")).toBe("buedingen");
    expect(foldEuropeanLetters("Gießen")).toBe("giessen");
  });

  it("strips French, Spanish, and Nordic diacritics", () => {
    expect(foldEuropeanLetters("Orléans")).toBe("orleans");
    expect(foldEuropeanLetters("José")).toBe("jose");
    expect(foldEuropeanLetters("Malmö")).toBe("malmoe");
    expect(foldEuropeanLetters("København")).toBe("kobenhavn");
  });

  it("folds Polish stroke letters", () => {
    expect(foldEuropeanLetters("Łódź")).toBe("lodz");
    expect(foldEuropeanLetters("Gdańsk")).toBe("gdansk");
  });

  it("folds combining marks to the same key as precomposed", () => {
    expect(foldEuropeanLetters(`Bu${"\u0308"}dingen`)).toBe("buedingen");
  });

  it("treats missing text as empty", () => {
    expect(foldEuropeanLetters(null)).toBe("");
    expect(foldEuropeanLetters(undefined)).toBe("");
  });
});

describe("decodeXmlEntities", () => {
  it("decodes named and numeric European letters", () => {
    expect(decodeXmlEntities("B&uuml;dingen")).toBe("Büdingen");
    expect(decodeXmlEntities("Krak&#243;w")).toBe("Kraków");
    expect(decodeXmlEntities("Caf&#xe9;")).toBe("Café");
  });
});

describe("nfcDisplayText", () => {
  it("composes combining diaeresis", () => {
    expect(nfcDisplayText(`Bu${"\u0308"}dingen`)).toBe("Büdingen");
  });

  it("treats missing text as empty", () => {
    expect(nfcDisplayText(null)).toBe("");
    expect(nfcDisplayText(undefined)).toBe("");
  });
});

describe("repairReplacementChars", () => {
  it("restores Western and Central European fragments", () => {
    expect(repairReplacementChars("B\uFFFDdingen")).toBe("Büdingen");
    expect(repairReplacementChars("Krak\uFFFDw")).toBe("Kraków");
    expect(repairReplacementChars("K\uFFFDbenhavn")).toBe("København");
  });
});
