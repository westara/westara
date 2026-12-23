import { describe, expect, it } from "vitest";

import {
  MCP_MEMBER_MASKED_NAME,
  projectMcpHouseholdMembers,
} from "@/lib/captain/mcp/mcp-household-members-shared";

function nameFor(displayName: string, email: string): string | undefined {
  return projectMcpHouseholdMembers({
    actorUserId: "me",
    members: [{ userId: "me", displayName, email, role: "owner" }],
  }).members[0]?.name;
}

describe("projectMcpHouseholdMembers", () => {
  it("shares the given name a person entered", () => {
    expect(nameFor("Mia Sommer", "m.s@example.com")).toBe("Mia");
  });

  // The app labels a nameless member with the part before the @. That is still
  // the address, and addresses do not leave.
  it("masks a label that was made from the mailbox", () => {
    expect(nameFor("Lena Koch", "lena.koch@example.com")).toBe(
      MCP_MEMBER_MASKED_NAME,
    );
    expect(nameFor("Info", "info@example.com")).toBe(MCP_MEMBER_MASKED_NAME);
  });

  it("masks a missing name, the marker and a raw address", () => {
    for (const name of ["", "You", "lena@example.com"]) {
      expect(nameFor(name, "lena@example.com")).toBe(MCP_MEMBER_MASKED_NAME);
    }
  });
});
