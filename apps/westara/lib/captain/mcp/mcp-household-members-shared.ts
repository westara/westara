/**
 * Public `list_household_members`.
 *
 * Westara does not store an ownership share. Family is a person filter,
 * not a split of one ledger. The share is therefore null. Email addresses
 * do not leave.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import { captainDisplayNameFromEmail } from "@/lib/captain/profile/user-display";
import { householdGivenName } from "@/lib/household/household-shared";
import type { HouseholdRole } from "@/lib/household/roles-shared";

export const MCP_MEMBER_MASKED_NAME = "Member";

export const MCP_MEMBER_SHARE_NOTE =
  "Westara does not store ownership shares. Family is a person filter, not a split of one ledger.";

export const MCP_MEMBER_SHARE_NOTE_DE =
  "Westara speichert keine Eigentumsanteile. Familie ist ein Personenfilter, keine Aufteilung eines gemeinsamen Ledgers.";

export type McpHouseholdMemberSource = {
  userId: string;
  displayName: string;
  email: string;
  role: HouseholdRole;
};

export type McpHouseholdMemberPublic = {
  id: string;
  name: string;
  role: HouseholdRole;
  isSelf: boolean;
  /** Always null. Westara has no ownership-share field. */
  ownershipShare: null;
};

function publicName(displayName: string, email: string): string {
  const name = givenDisplayName(displayName);
  // Without a name the app shows a label made from the mailbox. That is still
  // the person's address, so it never leaves the app.
  if (!name || (email && name === captainDisplayNameFromEmail(email))) {
    return MCP_MEMBER_MASKED_NAME;
  }
  const given = householdGivenName(name);
  const cleaned = redactIbanLikeTokens(given).replace(/\s+/g, " ").trim();
  if (!cleaned || cleaned.includes("@") || cleaned === email.trim()) {
    return MCP_MEMBER_MASKED_NAME;
  }
  return cleaned.slice(0, 40);
}

export function projectMcpHouseholdMembers(input: {
  actorUserId: string;
  members: readonly McpHouseholdMemberSource[];
  locale?: string | null;
}): {
  members: McpHouseholdMemberPublic[];
  note: string;
} {
  const members = input.members
    .map((row) => ({
      id: row.userId,
      name: publicName(row.displayName, row.email),
      role: row.role,
      isSelf: row.userId === input.actorUserId,
      ownershipShare: null as null,
    }))
    .sort(
      (a, b) =>
        Number(b.isSelf) - Number(a.isSelf) || a.name.localeCompare(b.name),
    );
  return {
    members,
    note: input.locale?.toLowerCase().startsWith("de")
      ? MCP_MEMBER_SHARE_NOTE_DE
      : MCP_MEMBER_SHARE_NOTE,
  };
}
