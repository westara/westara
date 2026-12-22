/** Client-safe session snapshot for onboarding wizard progress. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type {
  OnboardingPortfolioChoice,
  OnboardingStep,
} from "@/lib/onboarding/onboarding-shared";
import { createKeyedObjectSnapshotCache } from "@/lib/react/sync-external-store-shared";

export const ONBOARDING_WIZARD_STORAGE_KEY = "captain.onboarding.wizard";

export type OnboardingWizardSnapshot = {
  step: OnboardingStep;
  captainFocus: CaptainFocus;
  /** Normalized email the draft belongs to — required to restore. */
  email?: string;
  displayName?: string;
  baseCurrency?: string;
  timezone?: string;
  portfolioChoice?: OnboardingPortfolioChoice;
  householdName?: string;
  partnerEmail?: string;
};

function normalizeWizardEmail(email: string | null | undefined): string {
  return email?.trim().toLowerCase() ?? "";
}

function isOnboardingStep(value: unknown): value is OnboardingStep {
  return (
    value === "profile" ||
    value === "focus" ||
    value === "portfolio" ||
    value === "household" ||
    value === "complete"
  );
}

function isCaptainFocus(value: unknown): value is CaptainFocus {
  return value === "unified" || value === "household" || value === "portfolio";
}

function isPortfolioChoice(value: unknown): value is OnboardingPortfolioChoice {
  return value === "fresh" || value === "import";
}

export function readOnboardingWizardSnapshot(): OnboardingWizardSnapshot | null {
  if (typeof sessionStorage === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(ONBOARDING_WIZARD_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<OnboardingWizardSnapshot>;
    if (
      !isOnboardingStep(parsed.step) ||
      !isCaptainFocus(parsed.captainFocus)
    ) {
      return null;
    }
    return {
      step: parsed.step,
      captainFocus: parsed.captainFocus,
      email:
        typeof parsed.email === "string"
          ? normalizeWizardEmail(parsed.email) || undefined
          : undefined,
      displayName:
        typeof parsed.displayName === "string" ? parsed.displayName : undefined,
      baseCurrency:
        typeof parsed.baseCurrency === "string"
          ? parsed.baseCurrency
          : undefined,
      timezone:
        typeof parsed.timezone === "string" ? parsed.timezone : undefined,
      portfolioChoice: isPortfolioChoice(parsed.portfolioChoice)
        ? parsed.portfolioChoice
        : undefined,
      householdName:
        typeof parsed.householdName === "string"
          ? parsed.householdName
          : undefined,
      partnerEmail:
        typeof parsed.partnerEmail === "string"
          ? parsed.partnerEmail
          : undefined,
    };
  } catch {
    return null;
  }
}

const ONBOARDING_WIZARD_CHANGE_EVENT = "captain-onboarding-wizard-change";

function emitOnboardingWizardChange(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(ONBOARDING_WIZARD_CHANGE_EVENT));
}

/**
 * Draft for this captain only — rejects leftover snapshots from another
 * account on the same browser (signup intent is email-bound the same way).
 */
export function readOnboardingWizardSnapshotForEmail(
  email: string | null | undefined,
): OnboardingWizardSnapshot | null {
  const snapshot = readOnboardingWizardSnapshot();
  if (!snapshot) return null;
  const want = normalizeWizardEmail(email);
  const have = normalizeWizardEmail(snapshot.email);
  if (!want || !have || want !== have) return null;
  return snapshot;
}

export function writeOnboardingWizardSnapshot(
  snapshot: OnboardingWizardSnapshot,
): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    const email = normalizeWizardEmail(snapshot.email);
    sessionStorage.setItem(
      ONBOARDING_WIZARD_STORAGE_KEY,
      JSON.stringify({
        ...snapshot,
        email: email || undefined,
      }),
    );
    emitOnboardingWizardChange();
  } catch {
    // Quota or private mode — ignore.
  }
}

export function clearOnboardingWizardSnapshot(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.removeItem(ONBOARDING_WIZARD_STORAGE_KEY);
    emitOnboardingWizardChange();
  } catch {
    // Ignore.
  }
}

export function subscribeOnboardingWizardSnapshot(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  window.addEventListener(ONBOARDING_WIZARD_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(ONBOARDING_WIZARD_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

/** Stable empty snapshot for SSR / first paint. */
export const ONBOARDING_WIZARD_SERVER_SNAPSHOT: OnboardingWizardSnapshot | null =
  null;

function onboardingWizardSnapshotKey(
  snapshot: OnboardingWizardSnapshot | null,
): string {
  if (!snapshot) return "";
  return [
    snapshot.step,
    snapshot.captainFocus,
    snapshot.email ?? "",
    snapshot.displayName ?? "",
    snapshot.baseCurrency ?? "",
    snapshot.timezone ?? "",
    snapshot.portfolioChoice ?? "",
    snapshot.householdName ?? "",
    snapshot.partnerEmail ?? "",
  ].join("|");
}

const onboardingWizardSnapshotCache = createKeyedObjectSnapshotCache(
  readOnboardingWizardSnapshot,
  onboardingWizardSnapshotKey,
  ONBOARDING_WIZARD_SERVER_SNAPSHOT,
);

/**
 * Stable snapshot for useSyncExternalStore — must not allocate each call.
 */
export function getOnboardingWizardClientSnapshot(): OnboardingWizardSnapshot | null {
  return onboardingWizardSnapshotCache.getClientSnapshot();
}

export function getOnboardingWizardServerSnapshot(): OnboardingWizardSnapshot | null {
  return onboardingWizardSnapshotCache.getServerSnapshot();
}
