import "server-only";

import { createPrivateKey, createSign } from "node:crypto";

import { logger } from "@/lib/logger";

/** Apple client-secret JWT lifetime. Must stay well under Apple's 6-month max. */
export const APPLE_CLIENT_SECRET_TTL_SEC = 20 * 60;

export function appleOAuthSecretsPresent(): boolean {
  return Boolean(
    process.env.APPLE_CLIENT_ID?.trim() &&
      process.env.APPLE_TEAM_ID?.trim() &&
      process.env.APPLE_KEY_ID?.trim() &&
      process.env.APPLE_PRIVATE_KEY?.trim(),
  );
}

function base64UrlJson(value: unknown): string {
  return Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
}

function applePrivateKeyPem(): string {
  let raw = process.env.APPLE_PRIVATE_KEY?.trim() ?? "";
  raw = raw.replace(/\\n/g, "\n");
  if (!raw.includes("BEGIN")) {
    raw = `-----BEGIN PRIVATE KEY-----\n${raw}\n-----END PRIVATE KEY-----`;
  }
  return raw;
}

/**
 * NextAuth parseProviders copies enumerable props each request.
 * A getter mints a fresh JWT; a data property would freeze the singleton.
 */
export function defineAppleClientSecretGetter(target: object): void {
  Object.defineProperty(target, "clientSecret", {
    enumerable: true,
    configurable: true,
    get: () => {
      try {
        return mintAppleClientSecret();
      } catch (error) {
        logger.warn("auth.apple.client_secret_mint_failed", {
          error: error instanceof Error ? error.message : String(error),
        });
        return "";
      }
    },
  });
}

/**
 * Mint a fresh ES256 client_secret JWT. Call on every `provider.clientSecret`
 * read — never store the result on the getAuthOptions() singleton.
 */
export function mintAppleClientSecret(
  nowSec = Math.floor(Date.now() / 1000),
): string {
  const clientId = process.env.APPLE_CLIENT_ID?.trim() ?? "";
  const teamId = process.env.APPLE_TEAM_ID?.trim() ?? "";
  const keyId = process.env.APPLE_KEY_ID?.trim() ?? "";
  if (!clientId || !teamId || !keyId) {
    throw new Error("Apple Sign In is not configured");
  }

  const header = { alg: "ES256", kid: keyId };
  const payload = {
    iss: teamId,
    iat: nowSec,
    exp: nowSec + APPLE_CLIENT_SECRET_TTL_SEC,
    aud: "https://appleid.apple.com",
    sub: clientId,
  };
  const signingInput = `${base64UrlJson(header)}.${base64UrlJson(payload)}`;
  const key = createPrivateKey({ key: applePrivateKeyPem(), format: "pem" });
  const sign = createSign("SHA256");
  sign.update(signingInput);
  sign.end();
  const signature = sign.sign({ key, dsaEncoding: "ieee-p1363" });
  return `${signingInput}.${signature.toString("base64url")}`;
}
