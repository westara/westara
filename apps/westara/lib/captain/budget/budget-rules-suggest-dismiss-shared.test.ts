import { describe, expect, it } from "vitest";

import {
  dismissRuleSuggestion,
  isRuleSuggestionDismissed,
  readSuggestDismissals,
  type SuggestDismissStorage,
} from "@/lib/captain/budget/budget-rules-suggest-dismiss-shared";

function memory(): SuggestDismissStorage & { raw: Map<string, string> } {
  const raw = new Map<string, string>();
  return {
    raw,
    getItem: (key) => raw.get(key) ?? null,
    setItem: (key, value) => {
      raw.set(key, value);
    },
  };
}

const DAY = 24 * 60 * 60 * 1000;
const start = new Date("2026-01-01T00:00:00.000Z");

describe("declined rule suggestions", () => {
  it("hides a fresh Nein", () => {
    const storage = memory();
    dismissRuleSuggestion(storage, "owner-a", "rewe", "expense", start);
    expect(
      isRuleSuggestionDismissed(storage, "owner-a", "rewe", "expense", start),
    ).toBe(true);
  });

  it("stays hidden on day 89", () => {
    const storage = memory();
    dismissRuleSuggestion(storage, "owner-a", "rewe", "expense", start);
    const day89 = new Date(start.getTime() + 89 * DAY);
    expect(
      isRuleSuggestionDismissed(storage, "owner-a", "rewe", "expense", day89),
    ).toBe(true);
  });

  it("shows the suggestion again on day 91", () => {
    const storage = memory();
    dismissRuleSuggestion(storage, "owner-a", "rewe", "expense", start);
    const day91 = new Date(start.getTime() + 91 * DAY);
    expect(
      isRuleSuggestionDismissed(storage, "owner-a", "rewe", "expense", day91),
    ).toBe(false);
  });

  it("ignores another owner's key", () => {
    const storage = memory();
    dismissRuleSuggestion(storage, "owner-a", "rewe", "expense", start);
    expect(
      isRuleSuggestionDismissed(storage, "owner-b", "rewe", "expense", start),
    ).toBe(false);
  });

  it("prunes an expired entry on read", () => {
    const storage = memory();
    dismissRuleSuggestion(storage, "owner-a", "rewe", "expense", start);
    const day91 = new Date(start.getTime() + 91 * DAY);
    expect(readSuggestDismissals(storage, "owner-a", day91)).toEqual({});
    const stored = storage.raw.get("westara.rules.suggestDismiss.v1:owner-a");
    expect(stored).toBe("{}");
  });
});
