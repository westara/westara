import { describe, expect, it } from "vitest";

import {
  buildOpsOnboardingReopenMessage,
  buildOpsPreferenceWizardResetMessage,
  isPreferenceWizardAlreadyRequired,
} from "@/lib/ops/tenant-onboarding-reopen-shared";

describe("buildOpsOnboardingReopenMessage", () => {
  it("reports successful reopen when completion was set", () => {
    expect(
      buildOpsOnboardingReopenMessage({
        alreadyOpen: false,
        ownerEmail: "captain@example.com",
        previousLastStep: "complete",
      }),
    ).toBe(
      "Setup reopened for captain@example.com. Owner will see Einrichten on Overview on next visit.",
    );
  });

  it("reports force-open refresh when incomplete but last step was set", () => {
    expect(
      buildOpsOnboardingReopenMessage({
        alreadyOpen: true,
        ownerEmail: "captain@example.com",
        previousLastStep: "household",
      }),
    ).toBe(
      "Setup force-open refreshed for captain@example.com (was step “household”).",
    );
  });

  it("reports already force-open when step was ops_force_setup", () => {
    expect(
      buildOpsOnboardingReopenMessage({
        alreadyOpen: true,
        ownerEmail: "captain@example.com",
        previousLastStep: "ops_force_setup",
      }),
    ).toBe(
      "Setup already force-open for captain@example.com (Einrichten on Overview).",
    );
  });

  it("reports already force-open when no prior step", () => {
    expect(
      buildOpsOnboardingReopenMessage({
        alreadyOpen: true,
        ownerEmail: "captain@example.com",
        previousLastStep: null,
      }),
    ).toBe(
      "Setup already force-open for captain@example.com (Einrichten on Overview).",
    );
  });
});

describe("isPreferenceWizardAlreadyRequired", () => {
  it("is false when onboarding was completed", () => {
    expect(
      isPreferenceWizardAlreadyRequired({
        previousCompletedAt: "2026-08-01T00:00:00.000Z",
        previousLastStep: "complete",
      }),
    ).toBe(false);
  });

  it("is false when force-open Einrichten is active", () => {
    expect(
      isPreferenceWizardAlreadyRequired({
        previousCompletedAt: null,
        previousLastStep: "ops_force_setup",
      }),
    ).toBe(false);
  });

  it("is true when incomplete and not force-setup", () => {
    expect(
      isPreferenceWizardAlreadyRequired({
        previousCompletedAt: null,
        previousLastStep: null,
      }),
    ).toBe(true);
    expect(
      isPreferenceWizardAlreadyRequired({
        previousCompletedAt: null,
        previousLastStep: "household",
      }),
    ).toBe(true);
  });
});

describe("buildOpsPreferenceWizardResetMessage", () => {
  it("reports reopen after completed onboarding", () => {
    expect(
      buildOpsPreferenceWizardResetMessage({
        alreadyRequired: false,
        ownerEmail: "captain@example.com",
        previousLastStep: "complete",
      }),
    ).toBe(
      "Preference wizard reopened for captain@example.com. Owner hits /onboarding on next tenant visit.",
    );
  });

  it("reports conversion from force-open Einrichten", () => {
    expect(
      buildOpsPreferenceWizardResetMessage({
        alreadyRequired: false,
        ownerEmail: "captain@example.com",
        previousLastStep: "ops_force_setup",
      }),
    ).toBe(
      "Preference wizard reopened for captain@example.com (was force-open Einrichten). Owner hits /onboarding on next tenant visit.",
    );
  });

  it("reports already required when wizard gate was open", () => {
    expect(
      buildOpsPreferenceWizardResetMessage({
        alreadyRequired: true,
        ownerEmail: "captain@example.com",
        previousLastStep: null,
      }),
    ).toBe(
      "Preference wizard already open for captain@example.com. Owner hits /onboarding on next tenant visit.",
    );
  });
});
