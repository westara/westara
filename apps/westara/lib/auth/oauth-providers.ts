import "server-only";

import type { NextAuthOptions } from "next-auth";
import AppleProvider, { type AppleProfile } from "next-auth/providers/apple";
import GoogleProvider from "next-auth/providers/google";

import {
  appleOAuthSecretsPresent,
  defineAppleClientSecretGetter,
} from "@/lib/auth/apple-client-secret";
import { peekAppleName } from "@/lib/auth/auth-request-context";
import { isSaaS } from "@/lib/deployment/mode";

/** Vercel Preview must not use production Google/Apple client IDs. */
export function isVercelPreviewDeployment(): boolean {
  return process.env.VERCEL_ENV === "preview";
}

export function googleOAuthSecretsPresent(): boolean {
  return Boolean(
    process.env.GOOGLE_CLIENT_ID?.trim() &&
      process.env.GOOGLE_CLIENT_SECRET?.trim(),
  );
}

/**
 * Register the Google provider when SaaS has secrets and this is not a
 * Vercel preview. Ops/env flag is enforced live in signIn + runtime UI.
 */
export function shouldRegisterGoogleProvider(): boolean {
  return (
    isSaaS() && googleOAuthSecretsPresent() && !isVercelPreviewDeployment()
  );
}

export function shouldRegisterAppleProvider(): boolean {
  return isSaaS() && appleOAuthSecretsPresent() && !isVercelPreviewDeployment();
}

function buildAppleProvider() {
  const clientId = process.env.APPLE_CLIENT_ID?.trim() ?? "";
  const options = {
    clientId,
    clientSecret: "",
    // As NextAuth does it, plus the name, which is never in the token.
    profile: (profile: AppleProfile) => ({
      id: profile.sub,
      name: peekAppleName() ?? null,
      email: profile.email,
      image: null,
    }),
  };
  defineAppleClientSecretGetter(options);
  return AppleProvider(options);
}

export function buildSocialAuthProviders(): NextAuthOptions["providers"] {
  const providers: NextAuthOptions["providers"] = [];
  if (shouldRegisterGoogleProvider()) {
    providers.push(
      GoogleProvider({
        clientId: process.env.GOOGLE_CLIENT_ID?.trim() ?? "",
        clientSecret: process.env.GOOGLE_CLIENT_SECRET?.trim() ?? "",
      }),
    );
  }
  if (shouldRegisterAppleProvider()) {
    providers.push(buildAppleProvider());
  }
  return providers;
}
