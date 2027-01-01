/** Client PATCH for Cockpit Auth flags (registration, Turnstile, social, passkeys,
 * calm onboarding). */

export type OpsAuthFlagsPatch = {
  turnstileEnforced?: boolean | null;
  registrationEnabled?: boolean | null;
  socialLoginEnabled?: boolean | null;
  googleLoginEnabled?: boolean | null;
  appleLoginEnabled?: boolean | null;
  passkeysEnabled?: boolean | null;
  calmOnboardingEnabled?: boolean | null;
};

export async function patchOpsAuthFlags(
  flags: OpsAuthFlagsPatch,
): Promise<void> {
  const res = await fetch("/api/ops/platform-runtime-settings", {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ flags }),
  });
  if (!res.ok) {
    const payload = (await res.json().catch(() => null)) as {
      error?: string;
    } | null;
    throw new Error(payload?.error ?? "Could not update auth flags");
  }
}
