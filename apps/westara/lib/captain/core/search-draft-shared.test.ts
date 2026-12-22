import { describe, expect, it } from "vitest";

import {
  captainSearchSource,
  replaceShallowLocationSearch,
} from "@/lib/captain/core/search-draft-shared";

describe("captainSearchSource", () => {
  it("follows the draft when the captain is not composing", () => {
    expect(captainSearchSource("apple", false, "app")).toBe("apple");
  });

  it("keeps the pre-composition text while an IME syllable is open", () => {
    expect(captainSearchSource("apぷ", true, "ap")).toBe("ap");
  });

  it("falls back to the draft when a composition starts with nothing frozen", () => {
    expect(captainSearchSource("a", true, null)).toBe("a");
  });
});

describe("replaceShallowLocationSearch", () => {
  it("sets and clears one param without dropping the others", () => {
    expect(
      replaceShallowLocationSearch(
        "https://westara.local/log?accounts=a1&query=old#row",
        (params) => {
          params.set("query", "apple");
        },
      ),
    ).toBe("/log?accounts=a1&query=apple#row");
  });

  it("returns null when the mutation does not change the URL", () => {
    expect(
      replaceShallowLocationSearch(
        "https://westara.local/help?q=tax",
        (params) => {
          params.set("q", "tax");
        },
      ),
    ).toBeNull();
  });

  it("drops the query string when the last param is removed", () => {
    expect(
      replaceShallowLocationSearch(
        "https://westara.local/help?q=tax",
        (params) => {
          params.delete("q");
        },
      ),
    ).toBe("/help");
  });
});
