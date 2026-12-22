/**
 * Pure Ops mail-posture shapes + env checklist (Zoho + Resend).
 * Brevo is unused. A set BREVO_API_KEY is a leftover, not a lane.
 * Documentation-in-product — no vendor APIs, no send/receive probes.
 * SSOT: docs/email.md
 */

import {
  isResendSandboxFromAddress,
  resolveEmailFromAddress,
  resolveEmailReplyTo,
  WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
  WESTARA_TRANSACTIONAL_FROM_TARGET,
  WESTARA_TRANSACTIONAL_REPLY_TO,
} from "@/lib/auth/email-provider-shared";
import {
  isLegacyApexTransactionalFrom,
  isNoreplyFromAddress,
  isTargetMailTransactionalFrom,
  isTransactionalBounceFrom,
  isTransactionalFromAddress,
} from "@/lib/email/email-lanes-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";
import { UPTIMEROBOT_DASHBOARD_URL } from "@/lib/ops/uptime-robot-shared";

import {
  PRIVATE_MAIL_ALIASES,
  PRIVATE_MAIL_CLIENT_USERNAME_HINT,
  PRIVATE_MAIL_DNS_HINT,
  PRIVATE_MAIL_PLAYBOOK,
} from "./mail-posture-private-shared";

export type OpsMailCheckId =
  | "resend_api_key"
  | "email_from_send_host"
  | "email_from_noreply"
  | "email_reply_to"
  | "brevo_api_key";

export type OpsMailCheckSeverity = "required" | "optional";

export type OpsMailCheck = {
  id: OpsMailCheckId;
  label: string;
  severity: OpsMailCheckSeverity;
  pass: boolean;
  detail: string;
};

export type OpsMailFromKind =
  | "send_westara"
  | "mail_westara"
  | "apex"
  | "sandbox"
  | "unset"
  | "other";

export type OpsMailReplyToSource = "env" | "default";

export type OpsMailAlias = {
  address: string;
  mailbox: string;
  use: string;
};

export type OpsMailLane = {
  id: "human" | "transactional" | "marketing";
  label: string;
  from: string;
  via: string;
};

export type OpsMailDeepLink = {
  id: string;
  label: string;
  href: string;
  hint: string;
};

/** Static Zoho EU org client endpoints — Apple Mail / IMAP apps, not Resend. */
export type OpsMailClientEndpoint = {
  id: "imap" | "smtp";
  label: string;
  host: string;
  port: number;
  security: string;
  alt?: { port: number; security: string };
};

export type OpsMailEnvSnapshot = {
  resendApiKeySet: boolean;
  brevoApiKeySet: boolean;
  /** Raw EMAIL_FROM, or null when unset (never the API key). */
  emailFrom: string | null;
  fromKind: OpsMailFromKind;
  /** Resolved From the adapter would send (sandbox default if unset). */
  resolvedFrom: string;
  replyTo: string;
  replyToSource: OpsMailReplyToSource;
};

export type OpsMailPostureReport = {
  generatedAt: string;
  status: OpsHealthStatus;
  detail: string;
  env: OpsMailEnvSnapshot;
  checks: OpsMailCheck[];
  aliases: readonly OpsMailAlias[];
  clientEndpoints: readonly OpsMailClientEndpoint[];
  clientUsernameHint: string;
  deepLinks: readonly OpsMailDeepLink[];
  playbook: readonly string[];
};

/** Three-lane map for /ops/mail — keep in sync with docs/email.md. */
export const WESTARA_MAIL_LANES: readonly OpsMailLane[] = [
  {
    id: "human",
    label: "Humans",
    from: "@westara.io",
    via: "Zoho",
  },
  {
    id: "transactional",
    label: "App",
    from: "notifications@mail.westara.io",
    via: "Resend",
  },
  {
    id: "marketing",
    label: "Notes",
    from: "hello@news.westara.io",
    via: "Resend · domain not verified",
  },
];

export function formatMailFromKindLabel(kind: OpsMailFromKind): string {
  switch (kind) {
    case "mail_westara":
      return "Transactional · mail.westara.io";
    case "apex":
      return "Legacy apex";
    case "send_westara":
      return "Bounce host · not a From";
    case "sandbox":
      return "Resend sandbox";
    case "unset":
      return "Unset";
    default:
      return "Unexpected host";
  }
}

/** Alias map: who reads what. Kept out of the public export. */
export const WESTARA_MAIL_ALIASES: readonly OpsMailAlias[] =
  PRIVATE_MAIL_ALIASES;

/** Zoho Mail Lite EU, domain mailboxes — not imap.zoho.eu / smtp.zoho.eu (personal). */
export const WESTARA_MAIL_CLIENT_ENDPOINTS: readonly OpsMailClientEndpoint[] = [
  {
    id: "imap",
    label: "IMAP",
    host: "imappro.zoho.eu",
    port: 993,
    security: "SSL",
  },
  {
    id: "smtp",
    label: "SMTP",
    host: "smtppro.zoho.eu",
    port: 465,
    security: "SSL",
    alt: { port: 587, security: "STARTTLS" },
  },
];

export const WESTARA_MAIL_CLIENT_USERNAME_HINT =
  PRIVATE_MAIL_CLIENT_USERNAME_HINT;

export const WESTARA_MAIL_CLIENT_SETUP_HINT =
  "Turn IMAP on in Zoho first · MFA uses an app password — never store it here";

export function formatMailClientEndpointLine(
  endpoint: OpsMailClientEndpoint,
): string {
  return `${endpoint.host}:${endpoint.port} ${endpoint.security}`;
}

export function formatMailClientEndpointAltLine(
  endpoint: OpsMailClientEndpoint,
): string | null {
  if (!endpoint.alt) return null;
  return `${endpoint.host}:${endpoint.alt.port} ${endpoint.alt.security}`;
}

export const WESTARA_MAIL_DEEP_LINKS: readonly OpsMailDeepLink[] = [
  {
    id: "resend",
    label: "Resend",
    href: "https://resend.com/emails",
    hint: "Transactional log · receiving off · never Auto configure",
  },
  {
    id: "cloudflare-dns",
    label: "Cloudflare DNS",
    href: "https://dash.cloudflare.com/?to=/:account/westara.io/dns",
    hint: PRIVATE_MAIL_DNS_HINT,
  },
  {
    id: "zoho-admin",
    label: "Zoho Admin",
    href: "https://mailadmin.zoho.eu",
    hint: "Mailboxes and aliases · EU",
  },
  {
    id: "uptimerobot",
    label: "UptimeRobot",
    href: UPTIMEROBOT_DASHBOARD_URL,
    hint: "Point human alerts at ops@",
  },
];

export const MAIL_POSTURE_PLAYBOOK: readonly string[] = PRIVATE_MAIL_PLAYBOOK;

export function classifyEmailFrom(
  emailFrom: string | null | undefined,
): OpsMailFromKind {
  if (!emailFrom?.trim()) return "unset";
  if (isResendSandboxFromAddress(emailFrom)) return "sandbox";
  if (isTransactionalBounceFrom(emailFrom)) return "send_westara";
  if (isTargetMailTransactionalFrom(emailFrom)) return "mail_westara";
  if (isLegacyApexTransactionalFrom(emailFrom)) return "apex";
  return "other";
}

export function isPlausibleReplyTo(email: string): boolean {
  const v = email.trim();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) && v.length <= 254;
}

export function buildMailPostureChecks(input: {
  resendApiKeySet: boolean;
  emailFrom: string | null | undefined;
  emailReplyTo: string | null | undefined;
  brevoApiKeySet?: boolean;
}): OpsMailCheck[] {
  const fromKind = classifyEmailFrom(input.emailFrom);
  const rawFrom = input.emailFrom?.trim() || null;
  const replyTo = resolveEmailReplyTo(input.emailReplyTo);
  const replyToSource: OpsMailReplyToSource = input.emailReplyTo?.trim()
    ? "env"
    : "default";
  const brevoApiKeySet = Boolean(input.brevoApiKeySet);

  const fromDetail =
    fromKind === "apex"
      ? (rawFrom ?? WESTARA_TRANSACTIONAL_FROM_EXAMPLE)
      : fromKind === "mail_westara"
        ? `${rawFrom ?? WESTARA_TRANSACTIONAL_FROM_TARGET} — live transactional host`
        : fromKind === "send_westara"
          ? `${rawFrom} — bounce host, not a Resend From (use @westara.io or @mail.westara.io)`
          : fromKind === "sandbox"
            ? `${rawFrom ?? "onboarding@resend.dev"} — sandbox delivers only to the Resend account owner`
            : fromKind === "unset"
              ? "Unset — adapter defaults to Resend sandbox (onboarding@resend.dev)"
              : `${rawFrom} — expected @westara.io or @mail.westara.io`;

  return [
    {
      id: "resend_api_key",
      label: "RESEND_API_KEY",
      severity: "required",
      pass: input.resendApiKeySet,
      detail: input.resendApiKeySet
        ? "Set (value never shown)"
        : "Missing or invalid — magic link / verify / invite will fail",
    },
    {
      id: "email_from_send_host",
      label: "EMAIL_FROM",
      severity: "required",
      pass: isTransactionalFromAddress(input.emailFrom),
      detail: fromDetail,
    },
    {
      id: "email_from_noreply",
      label: "EMAIL_FROM local-part",
      severity: "optional",
      pass: !isNoreplyFromAddress(input.emailFrom),
      detail: isNoreplyFromAddress(input.emailFrom)
        ? "no-reply local-part — Resend Insights: use notifications@; replies still go to support@"
        : "Not no-reply",
    },
    {
      id: "email_reply_to",
      label: "EMAIL_REPLY_TO",
      severity: "optional",
      pass: isPlausibleReplyTo(replyTo),
      detail:
        replyToSource === "default"
          ? `Default ${WESTARA_TRANSACTIONAL_REPLY_TO}`
          : replyTo,
    },
    {
      id: "brevo_api_key",
      label: "BREVO_API_KEY",
      severity: "optional",
      pass: !brevoApiKeySet,
      detail: brevoApiKeySet
        ? "Set and unused. Notes go through Resend. Remove BREVO_API_KEY."
        : "Unset. Notes consent stays in Westara.",
    },
  ];
}

export function mailCheckStatus(
  check: OpsMailCheck,
  fromKind: OpsMailFromKind,
): OpsHealthStatus {
  if (check.pass) return "ok";
  if (check.severity === "optional") return "warn";
  if (check.id === "email_from_send_host" && fromKind !== "send_westara") {
    return "warn";
  }
  return "error";
}

export function summarizeMailPosture(
  checks: readonly OpsMailCheck[],
  fromKind: OpsMailFromKind,
): Pick<OpsMailPostureReport, "status" | "detail"> {
  const key = checks.find((c) => c.id === "resend_api_key");
  const from = checks.find((c) => c.id === "email_from_send_host");
  const noreply = checks.find((c) => c.id === "email_from_noreply");
  const reply = checks.find((c) => c.id === "email_reply_to");

  if (key && !key.pass) {
    return {
      status: "error",
      detail: "RESEND_API_KEY missing — transactional mail will not send",
    };
  }

  if (fromKind === "send_westara") {
    return {
      status: "error",
      detail:
        "EMAIL_FROM uses the bounce host @send.westara.io — use @westara.io or @mail.westara.io",
    };
  }

  if (from && !from.pass) {
    return {
      status: "warn",
      detail:
        fromKind === "unset"
          ? "EMAIL_FROM unset — sandbox sender"
          : fromKind === "sandbox"
            ? "EMAIL_FROM is the Resend sandbox"
            : "EMAIL_FROM is not @westara.io or @mail.westara.io",
    };
  }

  if (noreply && !noreply.pass) {
    return {
      status: "warn",
      detail:
        "EMAIL_FROM uses no-reply — Resend Insights: use notifications@ (replies still go to support@)",
    };
  }

  if (reply && !reply.pass) {
    return {
      status: "warn",
      detail: "EMAIL_REPLY_TO is not a plausible address",
    };
  }

  return {
    status: "ok",
    detail:
      fromKind === "mail_westara"
        ? "Resend env on mail.westara.io · replies to support@"
        : "Resend env on westara.io · replies to support@",
  };
}

export type OpsMailTip = {
  id: string;
  severity: "info" | "warn" | "action";
  title: string;
  detail: string;
};

export function pickMailNextAction(
  tips: readonly OpsMailTip[],
): OpsMailTip | null {
  return (
    tips.find((t) => t.severity === "action") ??
    tips.find((t) => t.severity === "warn") ??
    null
  );
}

export function buildMailPostureTips(input: {
  checks: readonly OpsMailCheck[];
  fromKind: OpsMailFromKind;
}): OpsMailTip[] {
  const tips: OpsMailTip[] = [];
  const byId = new Map(input.checks.map((c) => [c.id, c]));
  const key = byId.get("resend_api_key");
  const from = byId.get("email_from_send_host");
  const noreply = byId.get("email_from_noreply");
  const reply = byId.get("email_reply_to");
  const brevo = byId.get("brevo_api_key");

  if (key && !key.pass) {
    tips.push({
      id: "resend-key-missing",
      severity: "action",
      title: "Set RESEND_API_KEY on this deployment",
      detail:
        "Magic link, verify, and invite will fail until the key is on Vercel and you redeploy. Value stays in Vercel.",
    });
  }

  if (input.fromKind === "send_westara") {
    tips.push({
      id: "from-bounce-host",
      severity: "action",
      title: "EMAIL_FROM uses the bounce host",
      detail:
        "Use notifications@mail.westara.io (or legacy @westara.io). send.westara.io is bounce only.",
    });
  } else if (from && !from.pass) {
    tips.push({
      id:
        input.fromKind === "sandbox"
          ? "from-sandbox"
          : input.fromKind === "unset"
            ? "from-unset"
            : "from-unexpected",
      severity: "action",
      title:
        input.fromKind === "sandbox"
          ? "EMAIL_FROM is the Resend sandbox"
          : input.fromKind === "unset"
            ? "EMAIL_FROM is unset — sandbox sender"
            : "EMAIL_FROM is not a Westara transactional host",
      detail: from.detail,
    });
  }

  if (noreply && !noreply.pass) {
    tips.push({
      id: "from-noreply",
      severity: "warn",
      title: "EMAIL_FROM uses no-reply",
      detail:
        "Resend Insights prefer notifications@. Replies still go to support@.",
    });
  }

  if (reply && !reply.pass) {
    tips.push({
      id: "reply-to-implausible",
      severity: "warn",
      title: "EMAIL_REPLY_TO is not a plausible address",
      detail: reply.detail,
    });
  }

  if (brevo && !brevo.pass) {
    tips.push({
      id: "brevo-unused",
      severity: "info",
      title: "BREVO_API_KEY is set and unused",
      detail:
        "Notes go through Resend. Remove BREVO_API_KEY. The app does not send from Brevo.",
    });
  }

  const rank = { action: 0, warn: 1, info: 2 };
  return tips.sort((a, b) => {
    const d = rank[a.severity] - rank[b.severity];
    if (d !== 0) return d;
    return a.id.localeCompare(b.id);
  });
}

export function buildMailPostureReport(input: {
  generatedAt: string;
  resendApiKeySet: boolean;
  emailFrom: string | null | undefined;
  emailReplyTo: string | null | undefined;
  brevoApiKeySet?: boolean;
}): OpsMailPostureReport {
  const fromKind = classifyEmailFrom(input.emailFrom);
  const checks = buildMailPostureChecks(input);
  const { status, detail } = summarizeMailPosture(checks, fromKind);
  const replyTo = resolveEmailReplyTo(input.emailReplyTo);

  return {
    generatedAt: input.generatedAt,
    status,
    detail,
    env: {
      resendApiKeySet: input.resendApiKeySet,
      brevoApiKeySet: Boolean(input.brevoApiKeySet),
      emailFrom: input.emailFrom?.trim() || null,
      fromKind,
      resolvedFrom: resolveEmailFromAddress(input.emailFrom),
      replyTo,
      replyToSource: input.emailReplyTo?.trim() ? "env" : "default",
    },
    checks,
    aliases: WESTARA_MAIL_ALIASES,
    clientEndpoints: WESTARA_MAIL_CLIENT_ENDPOINTS,
    clientUsernameHint: WESTARA_MAIL_CLIENT_USERNAME_HINT,
    deepLinks: WESTARA_MAIL_DEEP_LINKS,
    playbook: MAIL_POSTURE_PLAYBOOK,
  };
}
