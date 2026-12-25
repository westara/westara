/** Public build: the hosted service's mailbox map and DNS notes are not published. */

type MailAlias = { address: string; mailbox: string; use: string };

export const PRIVATE_MAIL_ALIASES: readonly MailAlias[] = [];

export const PRIVATE_MAIL_CLIENT_USERNAME_HINT =
  "The full mailbox address, not an alias";

export const PRIVATE_MAIL_DNS_HINT = "MX, SPF, DKIM and DMARC records";

export const PRIVATE_MAIL_PLAYBOOK: readonly string[] = [
  "Env checks reflect this deployment. Change RESEND_API_KEY or EMAIL_*, then redeploy.",
];

/** Public build: neutral example.com senders and a generic DNS dashboard link. */
export const PRIVATE_MAIL_TRANSACTIONAL_FROM = "notifications@mail.example.com";

export const PRIVATE_MAIL_NOTES_FROM = "hello@news.example.com";

export const PRIVATE_MAIL_CLOUDFLARE_DNS_URL = "https://dash.cloudflare.com/";

export const PRIVATE_MAIL_BOUNCE_HOST_DETAIL =
  "EMAIL_FROM uses the bounce host — use the apex or the transactional subdomain";

export const PRIVATE_MAIL_BOUNCE_HOST_TIP =
  "Use the transactional From address (or the legacy apex). The bounce host is bounce only.";
