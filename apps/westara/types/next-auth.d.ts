import "next-auth";
import type { DefaultJWT } from "next-auth/jwt";

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name?: string | null;
      email?: string | null;
      image?: string | null;
    };
    /** Mirrors the JWT claim so server auth can compare against users.token_version. */
    tokenVersion?: number;
    staffMfaVerified?: boolean;
    /**
     * Transient field on `session.update()` only — short-lived HMAC grant from
     * POST /api/ops/mfa/verify (or regenerate). Not persisted on the Session object.
     */
    staffMfaGrant?: string;
    twoFactorEnabled?: boolean;
    twoFactorSatisfied?: boolean;
    /**
     * Transient on `session.update()` — HMAC grant from
     * POST /api/two-factor/verify after TOTP / recovery.
     */
    twoFactorGrant?: string;
    /** Session id claim. Absent on tokens issued before active sessions. */
    sid?: string;
    /**
     * Provider id from the sign-in that minted this JWT (`email`, `credentials`,
     * `google`, `apple`). Absent on tokens issued before that claim.
     */
    signInProvider?: string;
    /** Epoch ms when `signInProvider` was recorded. */
    signInAt?: number;
  }
}

declare module "next-auth/jwt" {
  interface JWT extends DefaultJWT {
    sub: string;
    tokenVersion?: number;
    staffMfaVerified?: boolean;
    twoFactorEnabled?: boolean;
    twoFactorSatisfied?: boolean;
    /** Present when this sign-in wrote a captain_sessions row. */
    sid?: string;
    /** Epoch ms of the last last_seen write attempted for this sid. */
    sidSeenAt?: number;
    /** Set when a present sid is revoked, missing, or not a UUID. */
    sidRejected?: boolean;
    /** Provider id captured on sign-in. Not writable via `session.update`. */
    signInProvider?: string;
    /** Epoch ms captured with `signInProvider`. */
    signInAt?: number;
  }
}
