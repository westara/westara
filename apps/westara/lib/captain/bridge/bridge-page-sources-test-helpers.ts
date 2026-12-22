import { readFileSync } from "node:fs";
import path from "node:path";

/**
 * Übersicht and its two dashboards share one model (2026-12-20).
 * Source checks that guarded the one long page read all four files: what
 * the page carried now lives in one of them.
 */
export const BRIDGE_PAGE_SOURCE_FILES = [
  "app/(captain)/bridge/page.tsx",
  "app/(captain)/bridge/wealth/page.tsx",
  "app/(captain)/bridge/household/page.tsx",
  "lib/captain/bridge/bridge-page-model.ts",
  // Übersicht's setup and first steps, on both dashboards since 2026-12-21.
  "components/captain/bridge/bridge-home-sections.tsx",
] as const;

export function readBridgePageSources(root: string = process.cwd()): string {
  return BRIDGE_PAGE_SOURCE_FILES.map((file) =>
    readFileSync(path.join(root, file), "utf8"),
  ).join("\n");
}
