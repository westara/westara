import { describe, expect, it } from "vitest";

import {
  ImportFormatError,
  importFormatErrorKey,
  isImportFormatError,
} from "@/lib/captain/import/import-format-error-shared";
import { IMPORT_FORMAT_HINT_MESSAGE } from "@/lib/captain/import/westara-import-document-shared";

describe("import-format-error-shared", () => {
  it("maps ImportFormatError codes to validation keys", () => {
    const err = new ImportFormatError("invalidXlsx");
    expect(isImportFormatError(err)).toBe(true);
    expect(importFormatErrorKey(err)).toBe("invalidXlsx");
    expect(importFormatErrorKey(new ImportFormatError("format"))).toBe(
      "unsupportedFormats",
    );
    expect(
      importFormatErrorKey(new ImportFormatError("depotbestandNotTrades")),
    ).toBe("depotbestandNotTrades");
  });

  it("maps legacy English hint message", () => {
    expect(importFormatErrorKey(new Error(IMPORT_FORMAT_HINT_MESSAGE))).toBe(
      "unsupportedFormats",
    );
  });

  it("returns null for unrelated errors", () => {
    expect(importFormatErrorKey(new Error("boom"))).toBeNull();
    expect(importFormatErrorKey("nope")).toBeNull();
  });
});
