import { existsSync, rmSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** Product app root (apps/westara) — always resolve from this file, not cwd. */
export const WESTARA_APP_ROOT = resolve(
  fileURLToPath(new URL(".", import.meta.url)),
  "..",
);

export const E2E_BUILD_MARKER = resolve(
  WESTARA_APP_ROOT,
  ".next/e2e-build.marker",
);
const BUILD_ID_PATH = resolve(WESTARA_APP_ROOT, ".next/BUILD_ID");
const STANDALONE_SERVER = resolve(
  WESTARA_APP_ROOT,
  ".next/standalone/server.js",
);
const STANDALONE_DIR = resolve(WESTARA_APP_ROOT, ".next/standalone");

/** True when a production standalone artifact is present. */
export function hasStandaloneBuildArtifact(): boolean {
  return existsSync(STANDALONE_SERVER);
}

/** True when ensure-e2e-build stamped the current .next output for Playwright. */
export function hasE2eBuildMarker(): boolean {
  return existsSync(E2E_BUILD_MARKER);
}

/** True when .next is safe to boot with `next start` during E2E. */
export function isE2eCompatibleBuild(): boolean {
  return (
    existsSync(BUILD_ID_PATH) &&
    hasE2eBuildMarker() &&
    !hasStandaloneBuildArtifact()
  );
}

/** Drop stale standalone output so `next start` never sees a mixed build. */
export function removeStandaloneArtifacts(): void {
  if (existsSync(STANDALONE_DIR)) {
    rmSync(STANDALONE_DIR, { recursive: true, force: true });
  }
}

export function writeE2eBuildMarker(): void {
  writeFileSync(E2E_BUILD_MARKER, `${Date.now()}\n`, "utf8");
}
