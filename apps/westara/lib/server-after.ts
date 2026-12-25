import "server-only";

import { after } from "next/server";

import { logger } from "@/lib/logger";

/**
 * Schedule non-blocking server work after the response finishes (Next.js `after()`).
 * Falls back to an unawaited microtask in dev/tests/scripts where `after()` is unavailable.
 */
export function scheduleServerAfter(
  label: string,
  fn: () => Promise<unknown> | unknown,
): void {
  const run = async () => {
    try {
      await fn();
    } catch (error) {
      logger.warn("server.after_failed", {
        label,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  };

  if (process.env.NODE_ENV === "development") {
    void run();
    return;
  }

  try {
    after(run);
  } catch {
    void run();
  }
}
