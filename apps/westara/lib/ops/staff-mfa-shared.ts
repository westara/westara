/** Client-safe staff MFA status labels. */

export type StaffMfaStatus = "disabled" | "pending" | "enabled";

export function staffMfaStatusLabel(status: StaffMfaStatus): string {
  switch (status) {
    case "enabled":
      return "Enabled";
    case "pending":
      return "Setup pending";
    default:
      return "Not set up";
  }
}
