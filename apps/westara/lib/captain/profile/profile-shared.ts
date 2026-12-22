import type { EmailNotesConsentSnapshot } from "@/lib/captain/comms/email-notes-consent-shared";
import type { CaptainFocus } from "@/lib/captain/core/captain-focus-shared";
import type { CaptainTheme } from "@/lib/captain/profile/user-settings";

/**
 * Lean captain profile — safe for unstable_cache and product pages.
 * Profile photo is intentionally omitted (data URLs are multi‑KB).
 * Load via getCaptainAvatar / GET `/api/settings/profile/avatar`.
 */
export type CaptainProfile = {
  email: string;
  displayName: string;
  baseCurrency: string;
  timezone: string;
  theme: CaptainTheme;
  alertEmail: boolean;
  /** Optional product notes (education / news) — not Radar alerts. */
  notesConsent: EmailNotesConsentSnapshot;
  /** Sidebar emphasis — unified shows everything; household hides investment nav. */
  captainFocus: CaptainFocus;
  hasPassword: boolean;
  memberSince: string;
  emailVerified: boolean;
};
