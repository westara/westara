/**
 * Fail when migration journal `when` values are not strictly increasing,
 * or when any `when` is still in the future.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";

import { migrationJournalWhenErrors } from "../apps/westara/lib/db/migration-journal-when-shared.ts";
import { REPO_ROOT } from "./repo-paths.mts";

const journal = JSON.parse(
  readFileSync(
    join(REPO_ROOT, "apps/westara/db/migrations/meta/_journal.json"),
    "utf8",
  ),
) as { entries: { tag: string; when: number }[] };

const errors = migrationJournalWhenErrors(journal.entries, Date.now());
if (errors.length > 0) {
  for (const error of errors) console.error(error);
  process.exit(1);
}

console.log(
  `migration journal when: ${journal.entries.length} entries strictly increasing`,
);
