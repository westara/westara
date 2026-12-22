export type StaffMfaGateResult = "ok" | "setup_required" | "verify_required";

/** Pure gate — DB `mfaEnabled` must be checked server-side; JWT alone is not enough. */
export function resolveStaffMfaGateFromState(input: {
  mfaEnabled: boolean;
  jwtVerified: boolean;
}): StaffMfaGateResult {
  if (!input.mfaEnabled) return "setup_required";
  if (!input.jwtVerified) return "verify_required";
  return "ok";
}

export function staffMfaGateErrorMessage(
  gate: Exclude<StaffMfaGateResult, "ok">,
): string {
  return gate === "setup_required"
    ? "MFA setup required"
    : "MFA verification required";
}
