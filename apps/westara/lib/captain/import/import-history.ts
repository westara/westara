import "server-only";

import { and, desc, eq } from "drizzle-orm";

import { withUserDb } from "@/lib/db";
import { importJobs } from "@/lib/db/domain-schema";

import type { LastImportRecord } from "./import-last-shared";

/**
 * Latest completed import for this user. The wizard shows it when the
 * browser has no `captain:last-import` record.
 */
export async function getLatestCompletedImport(
  userId: string,
): Promise<LastImportRecord | null> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select({
        filename: importJobs.filename,
        rowsImported: importJobs.rowsImported,
        completedAt: importJobs.completedAt,
      })
      .from(importJobs)
      .where(
        and(eq(importJobs.userId, userId), eq(importJobs.status, "completed")),
      )
      .orderBy(desc(importJobs.completedAt))
      .limit(1);
    if (!row?.completedAt || !row.filename) return null;
    return {
      at: row.completedAt.toISOString(),
      fileName: row.filename,
      rowCount: row.rowsImported ?? undefined,
    };
  });
}
