/**
 * Optional “notes from Westara” consent — education / product news.
 * Not Radar alerts, not transactional auth/billing mail.
 *
 * Status is the send gate. Only `confirmed` may receive notes.
 * A link-verified account confirms in the app (`in_app_verified`).
 * An address marked verified without a link keeps a separate DOI mail
 * (`doi_mail`). An unverified tick stays `pending` until a real click of
 * the account verification link (`account_verification`).
 * Rows already confirmed under `notes-v1` stay valid.
 */

/**
 * The newsletter. Privacy §21 names this consent and no second one.
 * Do not add a channel for the same purpose.
 */
export const EMAIL_NOTES_CHANNEL = "product_notes" as const;

/** Bump when checkbox / confirm wording changes materially. */
export const EMAIL_NOTES_CONSENT_VERSION = "notes-v2";

/** Previous wording. Confirmed rows on this version are not reset. */
export const EMAIL_NOTES_CONSENT_VERSION_V1 = "notes-v1";

export const EMAIL_NOTES_CONFIRM_METHODS = [
  "in_app_verified",
  "account_verification",
  "doi_mail",
] as const;

export type EmailNotesConfirmMethod =
  (typeof EMAIL_NOTES_CONFIRM_METHODS)[number];

export const EMAIL_NOTES_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

export const EMAIL_NOTES_STATUSES = [
  "none",
  "pending",
  "confirmed",
  "withdrawn",
] as const;

export type EmailNotesConsentStatus = (typeof EMAIL_NOTES_STATUSES)[number];

export const EMAIL_NOTES_SOURCES = [
  "signup",
  "onboarding",
  "profile",
  "unsubscribe",
  "email_change",
] as const;

export type EmailNotesConsentSource = (typeof EMAIL_NOTES_SOURCES)[number];

export type EmailNotesConsentSnapshot = {
  status: EmailNotesConsentStatus;
  promptDismissed: boolean;
  consentVersion: string | null;
  source: EmailNotesConsentSource | null;
  optedInAt: string | null;
  confirmedAt: string | null;
  withdrawnAt: string | null;
  confirmExpiresAt: string | null;
  welcomeSentAt: string | null;
};

export const EMPTY_EMAIL_NOTES_CONSENT: EmailNotesConsentSnapshot = {
  status: "none",
  promptDismissed: false,
  consentVersion: null,
  source: null,
  optedInAt: null,
  confirmedAt: null,
  withdrawnAt: null,
  confirmExpiresAt: null,
  welcomeSentAt: null,
};

export function isEmailNotesConsentStatus(
  value: unknown,
): value is EmailNotesConsentStatus {
  return (
    typeof value === "string" &&
    (EMAIL_NOTES_STATUSES as readonly string[]).includes(value)
  );
}

export function isEmailNotesConsentSource(
  value: unknown,
): value is EmailNotesConsentSource {
  return (
    typeof value === "string" &&
    (EMAIL_NOTES_SOURCES as readonly string[]).includes(value)
  );
}

/** Wire / form flag — only an explicit `true` is an opt-in. */
export function parseProductNotesConsentFlag(value: unknown): boolean {
  return value === true;
}

export function canSendProductNotes(status: EmailNotesConsentStatus): boolean {
  return status === "confirmed";
}

export function isEmailNotesConfirmMethod(
  value: unknown,
): value is EmailNotesConfirmMethod {
  return (
    typeof value === "string" &&
    (EMAIL_NOTES_CONFIRM_METHODS as readonly string[]).includes(value)
  );
}

export type NotesAccountVerificationProof = {
  emailVerified: boolean;
  /**
   * True only when the server recorded a real account-verification link click.
   * `markEmailVerified` with `requiresVerification=false` leaves this false.
   */
  verifiedByLink: boolean;
};

export type NotesOptInPlan =
  | { action: "skip" }
  | {
      action: "confirm";
      method: "in_app_verified";
      sendConfirmMail: false;
      sendWelcome: true;
    }
  | {
      action: "pending";
      method: null;
      sendConfirmMail: boolean;
      sendWelcome: false;
    };

/**
 * How an in-app tick is stored. Confirmed rows (including notes-v1) are left
 * untouched. A live pending row is not overwritten.
 */
export function planProductNotesOptIn(input: {
  status: EmailNotesConsentStatus;
  confirmExpiresAt?: string | Date | null;
  account: NotesAccountVerificationProof | null;
  now?: Date;
}): NotesOptInPlan {
  if (
    !shouldRecordFreshOptIn(input.status, input.confirmExpiresAt, input.now)
  ) {
    return { action: "skip" };
  }
  const verified = Boolean(input.account?.emailVerified);
  const byLink = Boolean(input.account?.verifiedByLink);
  if (verified && byLink) {
    return {
      action: "confirm",
      method: "in_app_verified",
      sendConfirmMail: false,
      sendWelcome: true,
    };
  }
  if (verified) {
    return {
      action: "pending",
      method: null,
      sendConfirmMail: true,
      sendWelcome: false,
    };
  }
  return {
    action: "pending",
    method: null,
    sendConfirmMail: false,
    sendWelcome: false,
  };
}

export type NotesLinkConfirmPlan =
  | { action: "noop" }
  | { action: "stay_pending" }
  | {
      action: "confirm";
      method: "account_verification";
      sendConfirmMail: false;
      sendWelcome: true;
    };

/**
 * Account-verification link. An expired or unused link does not confirm.
 * A notes-v1 (or any) row that is already confirmed is not rewritten.
 */
export function planAccountVerificationNotesConfirm(input: {
  tokenValid: boolean;
  status: EmailNotesConsentStatus | "absent";
}): NotesLinkConfirmPlan {
  if (!input.tokenValid) {
    return input.status === "pending"
      ? { action: "stay_pending" }
      : { action: "noop" };
  }
  if (input.status !== "pending") return { action: "noop" };
  return {
    action: "confirm",
    method: "account_verification",
    sendConfirmMail: false,
    sendWelcome: true,
  };
}

/** Separate DOI confirm link for addresses that were not verified by our link. */
export function planDoiNotesConfirm(input: {
  tokenValid: boolean;
  status: EmailNotesConsentStatus | "absent";
}):
  | { action: "invalid" }
  | { action: "already" }
  | {
      action: "confirm";
      method: "doi_mail";
      sendConfirmMail: false;
      sendWelcome: true;
    } {
  if (input.status === "confirmed") return { action: "already" };
  if (!input.tokenValid || input.status !== "pending") {
    return { action: "invalid" };
  }
  return {
    action: "confirm",
    method: "doi_mail",
    sendConfirmMail: false,
    sendWelcome: true,
  };
}

export function shouldSendNotesWelcome(
  status: EmailNotesConsentStatus,
  welcomeSentAt: string | Date | null | undefined,
): boolean {
  return canSendProductNotes(status) && !welcomeSentAt;
}

export function isNotesConsentToggleOn(
  status: EmailNotesConsentStatus,
  confirmExpiresAt?: string | Date | null,
): boolean {
  if (status === "confirmed") return true;
  if (status !== "pending") return false;
  if (confirmExpiresAt == null) return true;
  const expires =
    confirmExpiresAt instanceof Date
      ? confirmExpiresAt
      : new Date(confirmExpiresAt);
  if (Number.isNaN(expires.getTime())) return true;
  return expires.getTime() > Date.now();
}

/** Fresh opt-in write — skip when already confirmed or still-pending. */
export function shouldRecordFreshOptIn(
  status: EmailNotesConsentStatus,
  confirmExpiresAt?: string | Date | null,
  now: Date = new Date(),
): boolean {
  if (status === "confirmed") return false;
  if (status !== "pending") return true;
  if (confirmExpiresAt == null) return false;
  const expires =
    confirmExpiresAt instanceof Date
      ? confirmExpiresAt
      : new Date(confirmExpiresAt);
  if (Number.isNaN(expires.getTime())) return false;
  return expires.getTime() <= now.getTime();
}

export function shouldShowNotesPrompt(
  status: EmailNotesConsentStatus,
  promptDismissed: boolean,
): boolean {
  return status === "none" && !promptDismissed;
}

export function buildNotesConfirmPath(token: string): string {
  return `/notes/confirm?token=${encodeURIComponent(token)}`;
}

export function buildNotesUnsubscribePath(token: string): string {
  return `/notes/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function buildNotesConfirmUrl(baseUrl: string, token: string): string {
  const origin = baseUrl.replace(/\/$/, "");
  return `${origin}${buildNotesConfirmPath(token)}`;
}

export function buildNotesUnsubscribeUrl(
  baseUrl: string,
  token: string,
): string {
  const origin = baseUrl.replace(/\/$/, "");
  return `${origin}${buildNotesUnsubscribePath(token)}`;
}

export function isSafeNotesToken(token: string): boolean {
  return /^[a-f0-9]{64}$/i.test(token.trim());
}

/** RFC 8058 one-click unsubscribe headers. */
export function buildRfc8058UnsubscribeHeaders(
  unsubscribeUrl: string,
): Record<string, string> {
  return {
    "List-Unsubscribe": `<${unsubscribeUrl}>`,
    "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
  };
}

export function buildNotesUnsubscribeApiPath(token: string): string {
  return `/api/comms/notes/unsubscribe?token=${encodeURIComponent(token)}`;
}

export function buildNotesUnsubscribeApiUrl(
  baseUrl: string,
  token: string,
): string {
  const origin = baseUrl.replace(/\/$/, "");
  return `${origin}${buildNotesUnsubscribeApiPath(token)}`;
}

export type EmailNotesOpsCounts = {
  pending: number;
  confirmed: number;
  withdrawn: number;
  dismissed: number;
  neverAsked: number;
  welcomeSent: number;
};

/** Ops list/display buckets — same five counts as `/api/ops/comms/notes-stats`. */
export const EMAIL_NOTES_OPS_DISPLAY_STATES = [
  "confirmed",
  "pending",
  "withdrawn",
  "dismissed",
  "neverAsked",
] as const;

export type EmailNotesOpsDisplayState =
  (typeof EMAIL_NOTES_OPS_DISPLAY_STATES)[number];

/**
 * Household-owner notes opt-in for Ops. Status wins; dismissed is
 * `none` + prompt dismissed; missing/none row is never asked.
 */
export function resolveEmailNotesOpsDisplayState(input: {
  status: EmailNotesConsentStatus | null | undefined;
  promptDismissed?: boolean;
}): EmailNotesOpsDisplayState {
  if (input.status === "confirmed") return "confirmed";
  if (input.status === "pending") return "pending";
  if (input.status === "withdrawn") return "withdrawn";
  if (input.promptDismissed) return "dismissed";
  return "neverAsked";
}
