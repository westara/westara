import { describe, expect, it } from "vitest";
import { migrationJournalWhenErrors } from "@/lib/db/migration-journal-when-shared";
import journal from "../../db/migrations/meta/_journal.json";

const NOW = 1_791_832_989_380;

describe("migrationJournalWhenErrors", () => {
  it("rejects an equal when", () => {
    const errors = migrationJournalWhenErrors(
      [
        { tag: "a", when: 10 },
        { tag: "b", when: 10 },
      ],
      NOW,
    );
    expect(errors.some((error) => error.includes("not strictly after"))).toBe(
      true,
    );
  });

  it("rejects a decrease", () => {
    const errors = migrationJournalWhenErrors(
      [
        { tag: "a", when: 20 },
        { tag: "b", when: 19 },
      ],
      NOW,
    );
    expect(errors).toHaveLength(1);
    expect(errors[0]).toContain("not strictly after");
  });

  it("rejects a when in the future relative to the previous", () => {
    const errors = migrationJournalWhenErrors(
      [
        { tag: "a", when: 10 },
        { tag: "b", when: NOW + 1 },
      ],
      NOW,
    );
    expect(errors).toEqual([
      `b: when ${NOW + 1} is in the future relative to the previous`,
    ]);
  });

  it("accepts the committed journal at a clock after the last when", () => {
    const entries = (journal as { entries: { tag: string; when: number }[] })
      .entries;
    const lastWhen = entries[entries.length - 1]?.when ?? 0;
    expect(migrationJournalWhenErrors(entries, lastWhen + 1)).toEqual([]);
  });
});
