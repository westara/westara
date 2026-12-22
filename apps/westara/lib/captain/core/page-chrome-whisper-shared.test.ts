import { describe, expect, it } from "vitest";

import {
  PAGE_CHROME_WHISPER_SEP,
  pageChromeWhisperSegWrapsInside,
  splitPageChromeWhisperSegments,
} from "@/lib/captain/core/page-chrome-whisper-shared";

describe("splitPageChromeWhisperSegments", () => {
  it("keeps a holder name as one segment", () => {
    expect(
      splitPageChromeWhisperSegments(
        ["Prices –", "FX", "DKB", "Revolut", "Max Beispiel"].join(
          PAGE_CHROME_WHISPER_SEP,
        ),
      ),
    ).toEqual(["Prices –", "FX", "DKB", "Revolut", "Max Beispiel"]);
  });

  it("trims empty pieces and odd spacing", () => {
    expect(
      splitPageChromeWhisperSegments("  Revolut  ·   Max Beispiel  "),
    ).toEqual(["Revolut", "Max Beispiel"]);
    expect(splitPageChromeWhisperSegments("")).toEqual([]);
    expect(splitPageChromeWhisperSegments("   ")).toEqual([]);
  });

  it("does not split on an en-dash inside Prices –", () => {
    expect(splitPageChromeWhisperSegments("Prices –")).toEqual(["Prices –"]);
  });
});

describe("pageChromeWhisperSegWrapsInside", () => {
  it("keeps holder names and short tokens nowrap", () => {
    expect(pageChromeWhisperSegWrapsInside("Max Beispiel")).toBe(false);
    expect(pageChromeWhisperSegWrapsInside("Nina Beispiel")).toBe(false);
    expect(pageChromeWhisperSegWrapsInside("Revolut")).toBe(false);
    expect(pageChromeWhisperSegWrapsInside("3 banks")).toBe(false);
    expect(pageChromeWhisperSegWrapsInside("Prices –")).toBe(false);
  });

  it("lets long bank legal names wrap at spaces on a phone", () => {
    expect(pageChromeWhisperSegWrapsInside("Musterbank Musterstadt eG")).toBe(
      true,
    );
    expect(pageChromeWhisperSegWrapsInside("Deutsche Bank AG")).toBe(true);
  });
});
