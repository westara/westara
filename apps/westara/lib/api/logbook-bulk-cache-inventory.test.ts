/**
 * Mutation-commit: bulk logbook writes must expire fleet/bridge tags
 * the same way single-row create/patch/delete do.
 */

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

const CACHE_HELPER = "revalidateFleetBridgeCachesForActorAndOwner";

describe("logbook bulk mutation-commit inventory", () => {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const apiRoot = path.resolve(here, "../../app/api/logbook");

  it.each([
    "transactions/bulk-delete/route.ts",
    "transactions/bulk-patch/route.ts",
    "restore/route.ts",
  ])("%s calls revalidateFleetBridgeCachesForActorAndOwner", (rel) => {
    const text = readFileSync(path.join(apiRoot, rel), "utf8");
    expect(text).toContain(CACHE_HELPER);
  });
});
