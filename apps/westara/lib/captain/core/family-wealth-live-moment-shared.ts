/** Client-safe first-run live moment — welcome after progressive onboarding completes. */

import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { EN_FAMILY_WEALTH_COPY_EXPORT } from "@/lib/captain/core/family-wealth-copy-shared";
import { isFamilyWealthPictureComplete } from "@/lib/captain/core/family-wealth-onboarding-shared";
import {
  DEFAULT_FORMAT_LOCALE,
  formatMoney,
} from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";

export const FAMILY_WEALTH_LIVE_MOMENT_ACK_KEY =
  "captain.family-wealth.live-moment.ack";

export const FAMILY_WEALTH_LIVE_MOMENT_PENDING_KEY =
  "captain.family-wealth.live-moment.pending";

export const FAMILY_WEALTH_LIVE_MOMENT_CHANGE_EVENT =
  "captain-family-wealth-live-moment-change";

export const FAMILY_WEALTH_LIVE_MOMENT_PULSE_EVENT =
  "captain-family-wealth-live-moment-pulse";

/** Overview pulse duration — subtle, not celebratory. */
export const FAMILY_WEALTH_LIVE_MOMENT_PULSE_MS = 4200;

export type FamilyWealthLiveMomentSnapshot = {
  hasPortfolio: boolean;
  hasHousehold: boolean;
  /** Needed for household-focus picture complete (cash linked). */
  hasCashLinked?: boolean;
  availableCash: number | null;
  totalAum: number | null;
};

export type FamilyWealthLiveMomentHero = {
  value: string;
  label: string;
  subline?: string;
};

export function subscribeFamilyWealthLiveMoment(
  onStoreChange: () => void,
): () => void {
  const handler = () => onStoreChange();
  window.addEventListener(FAMILY_WEALTH_LIVE_MOMENT_CHANGE_EVENT, handler);
  window.addEventListener("storage", handler);
  return () => {
    window.removeEventListener(FAMILY_WEALTH_LIVE_MOMENT_CHANGE_EVENT, handler);
    window.removeEventListener("storage", handler);
  };
}

function readAcknowledged(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return (
      window.localStorage.getItem(FAMILY_WEALTH_LIVE_MOMENT_ACK_KEY) === "1"
    );
  } catch {
    return false;
  }
}

function readPending(): boolean {
  if (typeof sessionStorage === "undefined") return false;
  try {
    return (
      sessionStorage.getItem(FAMILY_WEALTH_LIVE_MOMENT_PENDING_KEY) === "1"
    );
  } catch {
    return false;
  }
}

/** Call when progressive onboarding reaches full picture — once per completion. */
export function markFamilyWealthLiveMomentPending(): void {
  if (typeof sessionStorage === "undefined") return;
  try {
    sessionStorage.setItem(FAMILY_WEALTH_LIVE_MOMENT_PENDING_KEY, "1");
    window.dispatchEvent(new Event(FAMILY_WEALTH_LIVE_MOMENT_CHANGE_EVENT));
  } catch {
    // Private browsing — ignore.
  }
}

export function acknowledgeFamilyWealthLiveMoment(): void {
  if (typeof window !== "undefined") {
    try {
      window.localStorage.setItem(FAMILY_WEALTH_LIVE_MOMENT_ACK_KEY, "1");
    } catch {
      // Private browsing — ignore.
    }
  }
  if (typeof sessionStorage !== "undefined") {
    try {
      sessionStorage.removeItem(FAMILY_WEALTH_LIVE_MOMENT_PENDING_KEY);
    } catch {
      // Private browsing — ignore.
    }
  }
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(FAMILY_WEALTH_LIVE_MOMENT_CHANGE_EVENT));
  }
}

export function dispatchFamilyWealthOverviewPulse(): void {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(FAMILY_WEALTH_LIVE_MOMENT_PULSE_EVENT));
}

export function shouldShowFamilyWealthLiveMoment(
  snapshot: Pick<
    FamilyWealthLiveMomentSnapshot,
    "hasPortfolio" | "hasHousehold" | "hasCashLinked"
  >,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
): boolean {
  if (!isFamilyWealthPictureComplete(snapshot, focus)) return false;
  if (readAcknowledged()) return false;
  return readPending();
}

/** Hero metric — one clear, memorable number for the welcome moment. */
export function buildFamilyWealthLiveMomentHero(
  snapshot: FamilyWealthLiveMomentSnapshot,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): FamilyWealthLiveMomentHero | null {
  const householdOnly = focus === "household";

  if (
    !householdOnly &&
    snapshot.hasPortfolio &&
    snapshot.totalAum != null &&
    snapshot.totalAum > 0
  ) {
    const subline =
      snapshot.availableCash != null &&
      snapshot.availableCash > 0 &&
      snapshot.hasHousehold
        ? `${formatMoney(snapshot.availableCash, currency, true, formatLocale)} ${copy.liveMomentReadyToAssign}`
        : undefined;
    return {
      value: formatMoney(snapshot.totalAum, currency, true, formatLocale),
      label: copy.liveMomentHeroFamilyWealth,
      subline,
    };
  }

  if (
    snapshot.availableCash != null &&
    snapshot.availableCash > 0 &&
    snapshot.hasHousehold
  ) {
    return {
      value: formatMoney(snapshot.availableCash, currency, true, formatLocale),
      label: copy.liveMomentReadyToAssign,
    };
  }

  if (isFamilyWealthPictureComplete(snapshot, focus)) {
    return {
      value: householdOnly
        ? copy.liveMomentConnectedHousehold
        : copy.liveMomentConnected,
      label: householdOnly
        ? copy.liveMomentFamilyWealthLiveHousehold
        : copy.liveMomentFamilyWealthLive,
    };
  }

  return null;
}

/** Compact metric line — fallback when hero is not shown. */
export function buildFamilyWealthLiveMomentMetric(
  snapshot: FamilyWealthLiveMomentSnapshot,
  copy: FamilyWealthCopy = EN_FAMILY_WEALTH_COPY_EXPORT,
  focus: CaptainFocus = DEFAULT_CAPTAIN_FOCUS,
  formatLocale: string = DEFAULT_FORMAT_LOCALE,
  currency: string = DEFAULT_PORTFOLIO_BASE,
): string | null {
  const hero = buildFamilyWealthLiveMomentHero(
    snapshot,
    copy,
    focus,
    formatLocale,
    currency,
  );
  if (!hero) return null;
  if (hero.subline) return hero.subline;
  const connectedLabel =
    focus === "household"
      ? copy.liveMomentConnectedHousehold
      : copy.liveMomentConnected;
  if (hero.value === connectedLabel) return hero.value;
  return `${hero.value} ${hero.label}`;
}
