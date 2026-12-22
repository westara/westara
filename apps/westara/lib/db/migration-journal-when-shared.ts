/**
 * Migration journal `when` values must increase, and none may sit in the future.
 * Pairwise sorts hide equal timestamps, so this walks the journal in file order.
 */

export type MigrationJournalWhenEntry = {
  tag: string;
  when: number;
};

export function migrationJournalWhenErrors(
  entries: readonly MigrationJournalWhenEntry[],
  nowMs: number,
): string[] {
  const errors: string[] = [];
  for (let index = 0; index < entries.length; index += 1) {
    const entry = entries[index];
    if (!Number.isFinite(entry.when)) {
      errors.push(`${entry.tag}: when is not a finite timestamp`);
      continue;
    }
    if (index > 0) {
      const previous = entries[index - 1];
      if (!(entry.when > previous.when)) {
        errors.push(
          `${entry.tag}: when ${entry.when} is not strictly after ${previous.tag} ${previous.when}`,
        );
      }
    }
    if (entry.when > nowMs) {
      errors.push(
        `${entry.tag}: when ${entry.when} is in the future relative to the previous`,
      );
    }
  }
  return errors;
}
