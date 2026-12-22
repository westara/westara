import { describe, expect, it } from "vitest";

import {
  CAPTAIN_AVATAR_QUERY_ROOT,
  captainAvatarQueryKey,
} from "@/hooks/use-captain-avatar";

describe("captainAvatarQueryKey", () => {
  it("scopes cache entries by user id", () => {
    expect(captainAvatarQueryKey("user-a")).toEqual([
      CAPTAIN_AVATAR_QUERY_ROOT,
      "user-a",
    ]);
    expect(captainAvatarQueryKey("user-a")).not.toEqual(
      captainAvatarQueryKey("user-b"),
    );
  });
});
