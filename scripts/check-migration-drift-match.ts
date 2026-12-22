/**
 * Journal-to-applied hash matching for check-migration-drift.
 * No database. A tag is applied when its current file hash, or one recorded
 * historical hash for that same tag, is present in __drizzle_migrations.
 */

/**
 * Sha256 of a migration file that was edited after Drizzle stored the original
 * hash. Each list accepts exactly that edit for that tag and nothing else.
 */
export const ACCEPTED_EDITED_HASHES: Record<string, readonly string[]> = {
  // #277 comment-only edit. Hash of 0197_drop_braiins.sql at 5033da5ec^.
  "0197_drop_braiins": [
    "9ad49d15df8f4ce8f97f7cb66c5ae48f2c361dd4e8a51fe8cc7af735939e0fae",
  ],
};

export type MigrationJournalTag = {
  tag: string;
};

export type MigrationJournalMatch = {
  /** Tags whose current or accepted hash is in the applied set. */
  present: string[];
  /** Tags with neither hash applied — journal drift for those tags. */
  missing: string[];
  /** Applied hashes that match no journal tag's current or accepted hash. */
  orphans: string[];
};

function hashesForTag(
  tag: string,
  currentHashByTag: Readonly<Record<string, string>>,
  acceptedEditedHashes: Readonly<Record<string, readonly string[]>>,
): string[] {
  const hashes: string[] = [];
  const current = currentHashByTag[tag];
  if (current) hashes.push(current);
  for (const hash of acceptedEditedHashes[tag] ?? []) {
    if (!hashes.includes(hash)) hashes.push(hash);
  }
  return hashes;
}

/** Classify journal tags against applied __drizzle_migrations hashes. */
export function matchMigrationJournal(input: {
  entries: readonly MigrationJournalTag[];
  currentHashByTag: Readonly<Record<string, string>>;
  appliedHashes: readonly string[];
  acceptedEditedHashes?: Readonly<Record<string, readonly string[]>>;
}): MigrationJournalMatch {
  const accepted = input.acceptedEditedHashes ?? ACCEPTED_EDITED_HASHES;
  const applied = new Set(input.appliedHashes);
  const known = new Set<string>();
  const present: string[] = [];
  const missing: string[] = [];

  for (const entry of input.entries) {
    const candidates = hashesForTag(
      entry.tag,
      input.currentHashByTag,
      accepted,
    );
    for (const hash of candidates) known.add(hash);
    if (candidates.some((hash) => applied.has(hash))) present.push(entry.tag);
    else missing.push(entry.tag);
  }

  return {
    present,
    missing,
    orphans: input.appliedHashes.filter((hash) => !known.has(hash)),
  };
}
