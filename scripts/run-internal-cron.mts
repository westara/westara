/**
 * Runs the background jobs of a self-hosted install.
 *
 *   node scripts/run-internal-cron.mjs      (inside the image, bundled)
 *
 * A second process next to the app. It calls http://127.0.0.1:PORT, or
 * INTERNAL_CRON_BASE_URL when the app is another container. Needs
 * INTERNAL_CRON_ENABLED=true and the app's CRON_SECRET. What runs when:
 * apps/westara/lib/cron/internal-loop.ts.
 */

import { setTimeout as sleep } from "node:timers/promises";

import {
  createInternalCronLoop,
  isAppReady,
  readInternalCronSettings,
} from "../apps/westara/lib/cron/internal-loop.ts";

const TICK_MS = 15_000;
const READY_RETRY_MS = 5_000;

function log(message: string): void {
  console.log(`[cron] ${new Date().toISOString()} ${message}`);
}

const settings = readInternalCronSettings(process.env);
if ("off" in settings) {
  log("INTERNAL_CRON_ENABLED is not true, so no jobs run.");
  process.exit(0);
}
if ("problem" in settings) {
  log(settings.problem);
  process.exit(1);
}

// As the container's first process, Node ignores these unless handled.
for (const signal of ["SIGTERM", "SIGINT"] as const) {
  process.on(signal, () => process.exit(0));
}

for (const { path, onlyWhen } of settings.skipped) {
  log(`${path} is off (${onlyWhen}).`);
}

if (!(await isAppReady(settings, { fetch }))) {
  log("Waiting for the app to be ready…");
  do {
    await sleep(READY_RETRY_MS);
  } while (!(await isAppReady(settings, { fetch })));
}

log(
  `Started: ${settings.jobs.length} jobs, daily times in ${settings.timeZone}.`,
);
const loop = createInternalCronLoop(settings, { fetch, log }, new Date());
for (;;) {
  loop.tick(new Date());
  await sleep(TICK_MS);
}
