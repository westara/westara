import { createHmac } from "node:crypto";

/** One public help vote per hashed visitor per article, with an hourly cap. */

export const HELP_PUBLIC_VOTE_HOUR_CAP = 40;

/** Drop a public vote this many calendar months after its last change. */
export const HELP_PUBLIC_VOTE_RETENTION_MONTHS = 12;

/**
 * HMAC of the visitor IP. The pepper is a server secret, so the digest is
 * not a brute-forceable encoding of the address.
 */
export function hashHelpPublicVoter(ip: string, pepper: string): string {
  const secret = pepper.trim();
  if (!secret) throw new Error("help vote pepper is empty");
  return createHmac("sha256", secret)
    .update(`help-public-vote:ip:${ip.trim().toLowerCase()}`)
    .digest("hex");
}

export function helpPublicVoteDecision(input: {
  alreadyVoted: boolean;
  createdThisHour: number;
  cap?: number;
}): "save" | "rate" {
  if (input.alreadyVoted) return "save";
  const cap = input.cap ?? HELP_PUBLIC_VOTE_HOUR_CAP;
  if (input.createdThisHour >= cap) return "rate";
  return "save";
}
