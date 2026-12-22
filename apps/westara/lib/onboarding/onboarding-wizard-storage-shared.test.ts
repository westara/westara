import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  clearOnboardingWizardSnapshot,
  ONBOARDING_WIZARD_STORAGE_KEY,
  readOnboardingWizardSnapshot,
  readOnboardingWizardSnapshotForEmail,
  writeOnboardingWizardSnapshot,
} from "@/lib/onboarding/onboarding-wizard-storage-shared";

function createSessionStorageMock() {
  const store = new Map<string, string>();
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => {
      store.set(key, value);
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
  };
}

describe("onboarding wizard session storage", () => {
  beforeEach(() => {
    vi.stubGlobal("sessionStorage", createSessionStorageMock());
  });

  afterEach(() => {
    clearOnboardingWizardSnapshot();
    vi.unstubAllGlobals();
  });

  it("round-trips a valid snapshot with form fields", () => {
    writeOnboardingWizardSnapshot({
      step: "portfolio",
      captainFocus: "unified",
      email: "Alex@Example.com",
      displayName: "Max",
      baseCurrency: "EUR",
      timezone: "Europe/Berlin",
      portfolioChoice: "import",
      householdName: "Family",
      partnerEmail: "partner@example.com",
    });
    expect(readOnboardingWizardSnapshot()).toEqual({
      step: "portfolio",
      captainFocus: "unified",
      email: "alex@example.com",
      displayName: "Max",
      baseCurrency: "EUR",
      timezone: "Europe/Berlin",
      portfolioChoice: "import",
      householdName: "Family",
      partnerEmail: "partner@example.com",
    });
  });

  it("restores only for the matching email", () => {
    writeOnboardingWizardSnapshot({
      step: "focus",
      captainFocus: "unified",
      email: "a@example.com",
      partnerEmail: "partner@example.com",
    });
    expect(
      readOnboardingWizardSnapshotForEmail("A@Example.com")?.partnerEmail,
    ).toBe("partner@example.com");
    expect(readOnboardingWizardSnapshotForEmail("b@example.com")).toBeNull();
  });

  it("rejects legacy snapshots without an email", () => {
    sessionStorage.setItem(
      ONBOARDING_WIZARD_STORAGE_KEY,
      JSON.stringify({ step: "focus", captainFocus: "unified" }),
    );
    expect(readOnboardingWizardSnapshotForEmail("a@example.com")).toBeNull();
  });

  it("returns null for invalid payloads", () => {
    sessionStorage.setItem(
      ONBOARDING_WIZARD_STORAGE_KEY,
      JSON.stringify({ step: "invalid", captainFocus: "unified" }),
    );
    expect(readOnboardingWizardSnapshot()).toBeNull();
  });

  it("clears stored progress", () => {
    writeOnboardingWizardSnapshot({
      step: "focus",
      captainFocus: "household",
    });
    clearOnboardingWizardSnapshot();
    expect(readOnboardingWizardSnapshot()).toBeNull();
  });
});
