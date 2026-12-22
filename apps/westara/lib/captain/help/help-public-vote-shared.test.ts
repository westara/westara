import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";

import {
  hashHelpPublicVoter,
  helpPublicVoteDecision,
} from "./help-public-vote-shared";

describe("helpPublicVoteDecision", () => {
  it("saves a first vote and a change under the cap", () => {
    expect(
      helpPublicVoteDecision({ alreadyVoted: false, createdThisHour: 0 }),
    ).toBe("save");
    expect(
      helpPublicVoteDecision({ alreadyVoted: true, createdThisHour: 40 }),
    ).toBe("save");
  });

  it("stops a new article once the hour cap is spent", () => {
    expect(
      helpPublicVoteDecision({ alreadyVoted: false, createdThisHour: 40 }),
    ).toBe("rate");
  });
});

describe("hashHelpPublicVoter", () => {
  it("is not an unsalted hash of the IP", () => {
    const ip = "203.0.113.10";
    const pepper = "test-pepper";
    const hashed = hashHelpPublicVoter(ip, pepper);
    const unsalted = createHash("sha256")
      .update(`help-public-vote:ip:${ip}`)
      .digest("hex");
    expect(hashed).toMatch(/^[0-9a-f]{64}$/);
    expect(hashed).not.toBe(unsalted);
    expect(hashHelpPublicVoter(ip, "other-pepper")).not.toBe(hashed);
  });
});
