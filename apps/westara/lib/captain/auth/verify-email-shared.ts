/** Verify-email flow copy — aligned with post-verify onboarding path. */

export const VERIFY_EMAIL_MARKETING = {
  badge: "Almost there",
  subtitle: "One quick confirmation — then a short setup.",
  bullets: [
    "Keeps your household account secure",
    "Link expires in 24 hours",
    "Next: sign in → short setup",
  ],
} as const;

export const VERIFY_EMAIL_NEXT_STEPS = [
  "Open the confirmation link in your email",
  "Sign in to your account",
  "Quick setup (~1 min)",
  "Open Overview",
] as const;
