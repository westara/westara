import { describe, expect, it } from "vitest";

import {
  importWizardHref,
  importWizardHrefWithMode,
  parseImportWizardScope,
} from "@/lib/captain/import/import-wizard-shared";

describe("import-wizard-shared", () => {
  it("defaults scope to content-driven auto", () => {
    expect(parseImportWizardScope()).toBe("auto");
    expect(parseImportWizardScope("")).toBe("auto");
    expect(parseImportWizardScope("auto")).toBe("auto");
    expect(parseImportWizardScope("logbook")).toBe("logbook");
  });

  it("parses forced workbook scope", () => {
    expect(parseImportWizardScope("workbook")).toBe("workbook");
  });

  it("builds import hrefs without scope for default path", () => {
    expect(importWizardHref("auto")).toBe("/import");
    expect(importWizardHref()).toBe("/import");
    expect(importWizardHref("logbook")).toBe("/import?scope=logbook");
    expect(importWizardHref("workbook")).toBe("/import?scope=workbook");
  });

  it("builds mode hrefs without scope noise", () => {
    expect(importWizardHrefWithMode("portfolio")).toBe("/import");
    expect(importWizardHrefWithMode("cash")).toBe("/import?mode=cash");
    expect(importWizardHrefWithMode("portfolio", "workbook")).toBe(
      "/import?scope=workbook",
    );
    expect(importWizardHrefWithMode("cash", "logbook")).toBe(
      "/import?mode=cash&scope=logbook",
    );
  });
});
