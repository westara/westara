/**
 * MCP token material.
 *
 * Raw tokens exist only in the HTTP response that issues them. The database
 * stores a SHA-256 hash. Verification hashes the presented token and looks
 * the hash up — the raw value is never recoverable from storage.
 */

import {
  createHash,
  randomBytes,
  randomUUID,
  timingSafeEqual,
} from "node:crypto";

/** SHA-256 hex of a raw token. */
export function hashMcpToken(raw: string): string {
  return createHash("sha256").update(raw, "utf8").digest("hex");
}

/** Cryptographically random opaque token. */
export function generateMcpToken(bytes = 32): string {
  return randomBytes(bytes).toString("base64url");
}

/**
 * Separator inside an authorization code.
 *
 * The nonce is base64url and the redirect binding is a SHA-256 hex digest.
 * Neither contains `.`, so one dot splits them. The database stores only
 * the hash of the whole code (RFC 6749 §4.1.3). The redirect URI is not
 * recoverable from the code: callers hash the presented URI and compare.
 */
const MCP_AUTH_CODE_SEPARATOR = ".";
const MCP_REDIRECT_HASH_RE = /^[0-9a-f]{64}$/;

/** Authorization code bound to the consent redirect by hash only. */
export function sealMcpAuthorizationCode(redirectUri: string): string {
  const nonce = generateMcpToken(32);
  const bound = hashMcpToken(redirectUri);
  return `${nonce}${MCP_AUTH_CODE_SEPARATOR}${bound}`;
}

function sealedRedirectHash(code: string): string | null {
  const separator = code.indexOf(MCP_AUTH_CODE_SEPARATOR);
  if (
    separator <= 0 ||
    separator !== code.lastIndexOf(MCP_AUTH_CODE_SEPARATOR)
  ) {
    return null;
  }
  const hash = code.slice(separator + 1);
  if (!MCP_REDIRECT_HASH_RE.test(hash)) return null;
  return hash;
}

/**
 * True when `redirectUri` is the URI hashed into the authorization code.
 * The URI itself is not stored in the code.
 */
export function mcpAuthorizationCodeMatchesRedirect(
  code: string,
  redirectUri: string,
): boolean {
  const sealed = sealedRedirectHash(code);
  if (!sealed || !redirectUri) return false;
  return mcpHashEquals(sealed, hashMcpToken(redirectUri));
}

/** Cryptographically random UUID, for token-family markers. */
export function generateMcpFamilyId(): string {
  return randomUUID();
}

/** Constant-time comparison of two hex digests of equal length. */
export function mcpHashEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  try {
    return timingSafeEqual(Buffer.from(a, "utf8"), Buffer.from(b, "utf8"));
  } catch {
    return false;
  }
}

/** PKCE code verifier → S256 challenge (base64url, no padding). */
export function mcpPkceChallengeS256(verifier: string): string {
  return createHash("sha256").update(verifier, "ascii").digest("base64url");
}

/** PKCE code verifier → plain challenge. */
export function mcpPkceChallengePlain(verifier: string): string {
  return verifier;
}

/**
 * Verify a PKCE code challenge against the presented verifier.
 *
 * `plain` is accepted for compatibility with older clients, but the
 * connector prefers `S256`; `s256Only` rejects plain challenges.
 */
export function verifyMcpPkceChallenge(input: {
  method: string | null | undefined;
  challenge: string;
  verifier: string;
  s256Only?: boolean;
}): boolean {
  const method = (input.method ?? "plain").trim().toLowerCase();
  if (method === "s256") {
    return mcpPkceChallengeS256(input.verifier) === input.challenge;
  }
  if (method === "plain") {
    if (input.s256Only) return false;
    return input.verifier === input.challenge;
  }
  return false;
}
