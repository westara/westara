import "server-only";

import { after } from "next/server";

import { logger } from "@/lib/logger";

/**
 * Run import work after responding to the client.
 * `after()` is reliable on Vercel; in local `next dev` it may never fire,
 * so development runs the job immediately on the same process.
 */
export function scheduleImportJob(work: () => Promise<void>): void {
  const run = () =>
    work().catch((err) => {
      logger.error("import.job.background_failed", {
        error: err instanceof Error ? err.message : String(err),
      });
    });

  if (process.env.NODE_ENV === "development") {
    void run();
    return;
  }

  after(run);
}
