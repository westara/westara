import { describe, expect, it } from "vitest";

import {
  ACCEPTED_EDITED_HASHES,
  matchMigrationJournal,
} from "../../../../scripts/check-migration-drift-match";

/** Recorded pre-#277 hash of 0197_drop_braiins.sql (5033da5ec^). */
const ACCEPTED_0197 = ACCEPTED_EDITED_HASHES["0197_drop_braiins"]?.[0] ?? "";
const CURRENT_0197 = "a1".repeat(32);
const CURRENT_OTHER = "b2".repeat(32);
const UNKNOWN = "c3".repeat(32);

describe("matchMigrationJournal", () => {
  it("records exactly the comment-only #277 hash for 0197", () => {
    expect(ACCEPTED_EDITED_HASHES).toEqual({
      "0197_drop_braiins": [
        "9ad49d15df8f4ce8f97f7cb66c5ae48f2c361dd4e8a51fe8cc7af735939e0fae",
      ],
    });
  });

  it("counts a tag applied when the current file hash is applied", () => {
    const result = matchMigrationJournal({
      entries: [{ tag: "0197_drop_braiins" }],
      currentHashByTag: { "0197_drop_braiins": CURRENT_0197 },
      appliedHashes: [CURRENT_0197],
    });

    expect(result.present).toEqual(["0197_drop_braiins"]);
    expect(result.missing).toEqual([]);
    expect(result.orphans).toEqual([]);
  });

  it("counts a tag applied when only the accepted old hash is applied", () => {
    const result = matchMigrationJournal({
      entries: [{ tag: "0197_drop_braiins" }],
      currentHashByTag: { "0197_drop_braiins": CURRENT_0197 },
      appliedHashes: [ACCEPTED_0197],
    });

    expect(result.present).toEqual(["0197_drop_braiins"]);
    expect(result.missing).toEqual([]);
    expect(result.orphans).toEqual([]);
  });

  it("reports drift when the applied hash is unknown", () => {
    const result = matchMigrationJournal({
      entries: [{ tag: "0197_drop_braiins" }],
      currentHashByTag: { "0197_drop_braiins": CURRENT_0197 },
      appliedHashes: [UNKNOWN],
    });

    expect(result.present).toEqual([]);
    expect(result.missing).toEqual(["0197_drop_braiins"]);
    expect(result.orphans).toEqual([UNKNOWN]);
  });

  it("does not apply one tag's allowlist to another tag", () => {
    const result = matchMigrationJournal({
      entries: [{ tag: "0197_drop_braiins" }, { tag: "0200_other" }],
      currentHashByTag: {
        "0197_drop_braiins": CURRENT_0197,
        "0200_other": CURRENT_OTHER,
      },
      appliedHashes: [ACCEPTED_0197],
    });

    expect(result.present).toEqual(["0197_drop_braiins"]);
    expect(result.missing).toEqual(["0200_other"]);
    expect(result.orphans).toEqual([]);
  });
});
