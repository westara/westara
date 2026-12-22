/** Public build: the hosted service's mailbox map and DNS notes are not published. */

type MailAlias = { address: string; mailbox: string; use: string };

export const PRIVATE_MAIL_ALIASES: readonly MailAlias[] = [];

export const PRIVATE_MAIL_CLIENT_USERNAME_HINT =
  "The full mailbox address, not an alias";

export const PRIVATE_MAIL_DNS_HINT = "MX, SPF, DKIM and DMARC records";

export const PRIVATE_MAIL_PLAYBOOK: readonly string[] = [
  "Env checks reflect this deployment. Change RESEND_API_KEY or EMAIL_*, then redeploy.",
];
