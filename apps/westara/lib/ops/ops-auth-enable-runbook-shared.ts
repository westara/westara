/** Operator checklist for `/ops/auth` — no secrets. */

export type OpsAuthEnableStep = {
  id: string;
  title: string;
  detail: string;
};

export const OPS_AUTH_ENABLE_GOOGLE_STEPS: readonly OpsAuthEnableStep[] = [
  {
    id: "saas",
    title: "Confirm Cloud",
    detail:
      "DEPLOYMENT_MODE=saas. Preview omits providers even when secrets are set.",
  },
  {
    id: "google-app",
    title: "Google OAuth web client",
    detail:
      "Origin https://app.westara.io. Redirect /api/auth/callback/google. Production IDs never on *.vercel.app.",
  },
  {
    id: "google-env",
    title: "Vercel Production env",
    detail:
      "GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET on the product project. Redeploy — providers register at isolate start.",
  },
  {
    id: "google-on",
    title: "Turn Google on",
    detail:
      "This page → Google. Does not turn on Apple. SOCIAL_LOGIN_ENABLED must not be false. Keys stay in Vercel.",
  },
  {
    id: "google-smoke",
    title: "Smoke /login",
    detail:
      "Continue with Google. New mailbox = 34-day Solo trial. Same-email collision does not merge.",
  },
];

export const OPS_AUTH_ENABLE_APPLE_STEPS: readonly OpsAuthEnableStep[] = [
  {
    id: "apple-app",
    title: "Apple Services ID",
    detail:
      "Sign in with Apple. Return URL /api/auth/callback/apple. Register Private Email Relay before mailing Hide My Email.",
  },
  {
    id: "apple-env",
    title: "Vercel Production env",
    detail:
      "APPLE_CLIENT_ID, APPLE_TEAM_ID, APPLE_KEY_ID, APPLE_PRIVATE_KEY (.p8). Redeploy. JWT is minted per request — do not snapshot it.",
  },
  {
    id: "apple-on",
    title: "Turn Apple on",
    detail:
      "This page → Apple. Independent of Google. SOCIAL_LOGIN_ENABLED must not be false.",
  },
  {
    id: "apple-smoke",
    title: "Apple rules",
    detail:
      "Invite-locked sign-up hides Apple. Hide My Email cannot accept an invite. Settings may attach a relay as an extra factor.",
  },
];

export const OPS_AUTH_KILL_LINES: readonly string[] = [
  "Google off or Apple off on this page hides that button without a redeploy.",
  "SOCIAL_LOGIN_ENABLED=false is a deploy hard-off Ops cannot override.",
  "Challenge off skips Turnstile. Registration off is invite-only.",
  "Passkeys off refuses passkey sign-in and new passkeys. Saved ones stay and work again when it is back on.",
];
