/** Client-safe household invite helpers for Bridge mini-flow. */

import { captainFetchResult } from "@/lib/api/captain-fetch-shared";
import type { InviteRole } from "@/lib/household/roles-shared";

export type HouseholdInviteClientResult =
  | { ok: true }
  | {
      ok: false;
      error: string;
      status?: number;
      field?: "email";
      requestId?: string;
    };

/** Calm, actionable copy for invite failures — Bridge + Household settings. */
export function mapHouseholdInviteClientError(
  status: number,
  apiMessage?: string,
): string {
  const message = apiMessage?.trim();
  const normalized = message?.toLowerCase() ?? "";

  if (normalized.includes("pending invite already exists")) {
    return "You already sent an invite to this email — check Household settings.";
  }
  if (normalized.includes("already a member")) {
    return "This person is already in your household.";
  }
  if (status === 403) {
    return (
      message ||
      "Partner invites need the Family plan — open Household → Usage to upgrade."
    );
  }
  if (status === 404) {
    return "We could not find your household — refresh the page and try again.";
  }
  if (status === 429) {
    return "Too many invites right now — wait a moment and try again.";
  }
  if (status >= 500) {
    return "Something went wrong sending the invite — try again in a moment.";
  }
  return message || "Could not send invite — check the email and try again.";
}

export async function sendHouseholdInviteClient(
  email: string,
  role: InviteRole = "member",
): Promise<HouseholdInviteClientResult> {
  const trimmed = email.trim();
  if (!trimmed) {
    return {
      ok: false,
      error: "Enter your partner's email.",
      field: "email",
    };
  }

  const result = await captainFetchResult("/api/settings/household/invites", {
    method: "POST",
    body: JSON.stringify({ email: trimmed, role }),
  });

  if (!result.ok) {
    return {
      ok: false,
      error: mapHouseholdInviteClientError(result.status, result.error),
      status: result.status,
      field: "email",
      requestId: result.requestId,
    };
  }

  return { ok: true };
}
