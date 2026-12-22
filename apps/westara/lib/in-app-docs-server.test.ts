import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { privateInAppDocs } from "@/lib/in-app-docs-private-shared";
import { inAppDocCandidateAbsPaths } from "@/lib/in-app-docs-server";
import { inAppDocCatalog } from "@/lib/in-app-docs-shared";

describe("in-app-docs-server", () => {
  it("resolves live files from apps/westara cwd and monorepo cwd", () => {
    const appCwd = process.cwd();
    const repoCwd = path.resolve(appCwd, "../..");

    for (const entry of inAppDocCatalog()) {
      const fromApp = inAppDocCandidateAbsPaths(appCwd, entry.repoPath);
      const fromRepo = inAppDocCandidateAbsPaths(repoCwd, entry.repoPath);
      expect(fromApp.some((abs) => existsSync(abs))).toBe(true);
      expect(fromRepo.some((abs) => existsSync(abs))).toBe(true);
      expect(
        fromApp.some((abs) => abs.includes(`${path.sep}.generated${path.sep}`)),
      ).toBe(true);
    }
  });

  it("refuses parent-segment repo paths", () => {
    expect(() =>
      inAppDocCandidateAbsPaths(process.cwd(), "../secret.md"),
    ).toThrow(/Unsafe/);
  });

  it("ships allowlisted docs through the generated contents JSON", async () => {
    const bakedSource = readFileSync(
      path.join(process.cwd(), "lib", "in-app-docs-baked.ts"),
      "utf8",
    );
    expect(bakedSource).toContain("../.generated/in-app-docs/contents.json");
    expect(bakedSource).toContain("import.meta.url");
    expect(bakedSource).toContain("new URL(");

    const { BAKED_IN_APP_DOCS } = await import("@/lib/in-app-docs-baked");
    expect(
      BAKED_IN_APP_DOCS["docs/support-runbook.md"]?.length,
    ).toBeGreaterThan(40);
    if (privateInAppDocs().length > 0) {
      expect(BAKED_IN_APP_DOCS["docs/brand/README.md"]?.length).toBeGreaterThan(
        40,
      );
    }
  });
});
