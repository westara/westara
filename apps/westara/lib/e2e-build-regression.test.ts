import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { monorepoRoot } from "./monorepo-root";

const root = monorepoRoot();

const ensureE2eBuildSource = readFileSync(
  path.join(root, "scripts/ensure-e2e-build.mts"),
  "utf8",
);
const startE2eSource = readFileSync(
  path.join(root, "scripts/start-e2e.mts"),
  "utf8",
);
const nextConfigSource = readFileSync(
  path.join(root, "apps/westara/next.config.ts"),
  "utf8",
);
const navigationSource = readFileSync(
  path.join(root, "apps/westara/e2e/helpers/navigation.ts"),
  "utf8",
);

describe("E2E build regressions", () => {
  it("stamps a non-standalone build marker after ensure-e2e-build", () => {
    expect(ensureE2eBuildSource).toContain("SKIP_STANDALONE_OUTPUT");
    expect(ensureE2eBuildSource).toContain("writeE2eBuildMarker");
    expect(ensureE2eBuildSource).toContain("removeStandaloneArtifacts");
    expect(ensureE2eBuildSource).toContain("isE2eCompatibleBuild");
    expect(ensureE2eBuildSource).toContain("WESTARA_APP_ROOT");
    expect(ensureE2eBuildSource).toContain("--filter");
  });

  it("boots E2E via next start only when the marker is present", () => {
    expect(startE2eSource).toContain("isE2eCompatibleBuild");
    expect(startE2eSource).toContain('"next", "start"');
    expect(startE2eSource).toContain("WESTARA_ROOT");
    expect(startE2eSource).toContain("SKIP_STANDALONE_OUTPUT");
    expect(startE2eSource).not.toContain("standalone/server.js");
  });

  it("disables Next gzip for E2E next start (16.3 drain-listener leak)", () => {
    expect(nextConfigSource).toContain("E2E_SKIP_RATE_LIMITS");
    expect(nextConfigSource).toContain("compress: false");
    expect(startE2eSource).toContain('"-H", "0.0.0.0"');
    expect(navigationSource).toContain("ERR_CONNECTION_REFUSED");
    expect(navigationSource).toContain("isRetryablePlaywrightGotoError");
  });
});
