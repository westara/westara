import { describe, expect, it } from "vitest";
import {
  canAdvanceImportWizard,
  importWizardStepReducer,
} from "@/lib/captain/import/import-wizard-shared";

describe("importWizardStepReducer", () => {
  it("resets to choose", () => {
    expect(importWizardStepReducer("confirm", { type: "reset" })).toBe(
      "choose",
    );
  });

  it("starts import and completes", () => {
    expect(importWizardStepReducer("confirm", { type: "start_import" })).toBe(
      "importing",
    );
    expect(importWizardStepReducer("importing", { type: "import_done" })).toBe(
      "complete",
    );
  });
});

describe("canAdvanceImportWizard", () => {
  it("requires preview on early steps", () => {
    expect(canAdvanceImportWizard("choose", false)).toBe(false);
    expect(canAdvanceImportWizard("choose", true)).toBe(true);
    expect(canAdvanceImportWizard("importing", true)).toBe(false);
  });
});
