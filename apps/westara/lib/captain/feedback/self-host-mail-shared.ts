/**
 * Self-host feedback by mail: pure builders for subject, body, mailto and the
 * copy text. No network, no storage side effects beyond the instance ID helper.
 */
import { formatMessage } from "@/lib/i18n/message-format";

export const SELF_HOST_FEEDBACK_EMAIL = "feedback@westara.io";

/** localStorage key for the random self-host feedback instance ID. */
export const SELF_HOST_INSTANCE_ID_STORAGE_KEY =
  "westara.selfHostFeedbackInstanceId";

/**
 * A longer mailto does not give a reliably scannable QR code on a phone
 * camera, so the sheet shows `qrTooLong` instead.
 */
export const SELF_HOST_QR_MAX_MAILTO_LENGTH = 1200;

export type SelfHostMailLabels = {
  /** Subject template with a `{topic}` placeholder. */
  subjectTemplate: string;
  labelTopic: string;
  labelVersion: string;
  labelInstanceId: string;
  labelLanguage: string;
  reminder: string;
};

export type SelfHostMailInput = {
  labels: SelfHostMailLabels;
  /** Localized topic label. */
  topic: string;
  message: string;
  version: string;
  instanceId: string;
  /** UI locale code. */
  language: string;
  /** Locale code, used for the label separator (French sets a space before the colon). */
  locale: string;
};

export type SelfHostMail = {
  to: string;
  subject: string;
  body: string;
  mailto: string;
  copyText: string;
  qrTooLong: boolean;
};

function labelSeparator(locale: string): string {
  return locale === "fr" ? " : " : ": ";
}

export function buildSelfHostMail(input: SelfHostMailInput): SelfHostMail {
  const { labels, topic, message, version, instanceId, language, locale } =
    input;
  const sep = labelSeparator(locale);
  const subject = formatMessage(labels.subjectTemplate, { topic });
  const body = [
    message,
    "",
    `${labels.labelTopic}${sep}${topic}`,
    `${labels.labelVersion}${sep}${version}`,
    `${labels.labelInstanceId}${sep}${instanceId}`,
    `${labels.labelLanguage}${sep}${language}`,
    "",
    labels.reminder,
  ].join("\n");
  const mailto = `mailto:${SELF_HOST_FEEDBACK_EMAIL}?subject=${encodeURIComponent(
    subject,
  )}&body=${encodeURIComponent(body)}`;
  return {
    to: SELF_HOST_FEEDBACK_EMAIL,
    subject,
    body,
    mailto,
    copyText: `${subject}\n\n${body}`,
    qrTooLong: mailto.length > SELF_HOST_QR_MAX_MAILTO_LENGTH,
  };
}

type InstanceIdStorage = Pick<Storage, "getItem" | "setItem">;

let sessionInstanceId: string | null = null;

function newInstanceId(): string {
  return globalThis.crypto.randomUUID();
}

/**
 * Random ID, created once and kept in localStorage. Never derived from
 * hardware, host, user or account data. Falls back to one per session when
 * storage is unavailable.
 */
export function getOrCreateSelfHostInstanceId(
  storage?: InstanceIdStorage | null,
): string {
  let store: InstanceIdStorage | null = null;
  try {
    store = storage ?? globalThis.localStorage ?? null;
  } catch {
    store = null;
  }
  if (store) {
    try {
      const existing = store.getItem(SELF_HOST_INSTANCE_ID_STORAGE_KEY)?.trim();
      if (existing) return existing;
      const created = newInstanceId();
      store.setItem(SELF_HOST_INSTANCE_ID_STORAGE_KEY, created);
      return created;
    } catch {
      // storage blocked: fall through to the session ID
    }
  }
  if (!sessionInstanceId) sessionInstanceId = newInstanceId();
  return sessionInstanceId;
}

/** Test seam: forget the session fallback ID. */
export function resetSelfHostSessionInstanceId(): void {
  sessionInstanceId = null;
}
