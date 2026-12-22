import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

/** every net-worth/AUM reader uses getNetWorthFleetRows. */
const PATHS = [
  "lib/captain/reports/aum-report.ts",
  "lib/captain/ai/cfo-pack.ts",
  "lib/captain/ai/ai-tools.ts",
  "app/api/fleet/holdings/route.ts",
  "lib/captain/fleet/fleet-state.ts",
  "lib/captain/bridge/index.ts",
];

describe("S4-c net-worth paths", () => {
  it.each(PATHS)("%s reads the flag-gated net-worth rows", (path) => {
    const src = readFileSync(join(__dirname, "../../..", path), "utf8");
    expect(src).toContain("getNetWorthFleetRows");
    const direct = src.match(/getFleetRowsForLedger\(/g)?.length ?? 0;
    // fleet-state keeps the flag-off (main) branch only.
    expect(direct).toBe(path.endsWith("fleet-state.ts") ? 1 : 0);
  });
});
