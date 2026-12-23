import { describe, expect, it } from "vitest";

import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import {
  captainInitials,
  resolveCaptainDisplayName,
  storedCaptainDisplayName,
} from "@/lib/captain/profile/user-display";

describe("a person without a name yet", () => {
  const nameless = {
    displayName: "You",
    name: null,
    email: "lena.koch@example.com",
  };

  it("shows a label from the mailbox inside the app", () => {
    expect(resolveCaptainDisplayName(nameless)).toBe("Lena Koch");
    expect(captainInitials(nameless.email, "You")).toBe("LK");
  });

  it("is stored and greeted without it", () => {
    expect(storedCaptainDisplayName(nameless)).toBe("You");
    expect(givenDisplayName(storedCaptainDisplayName(nameless))).toBe("");
  });

  it("uses the real name as soon as there is one", () => {
    const named = { ...nameless, displayName: " Lena K. " };
    expect(resolveCaptainDisplayName(named)).toBe("Lena K.");
    expect(storedCaptainDisplayName(named)).toBe("Lena K.");
    expect(resolveCaptainDisplayName({ ...nameless, name: "Lena" })).toBe(
      "Lena",
    );
  });
});
