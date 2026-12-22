import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  copyInAppDocs,
  IN_APP_DOC_UNPUBLISHED_PLACEHOLDER,
} from "@/lib/in-app-docs-copy";
import {
  inAppDocCatalog,
  inAppDocsContentsJsonPath,
} from "@/lib/in-app-docs-shared";
import { monorepoRoot } from "@/lib/monorepo-root";

describe("copyInAppDocs", () => {
  it("copies every allowlisted file into the dest tree", () => {
    const destRoot = mkdtempSync(path.join(os.tmpdir(), "in-app-docs-"));
    try {
      const catalog = inAppDocCatalog();
      const { files } = copyInAppDocs({
        repoRoot: monorepoRoot(),
        destRoot,
      });
      expect(files).toEqual(catalog.map((entry) => entry.repoPath));

      const repo = monorepoRoot();
      for (const rel of files) {
        const copied = readFileSync(path.join(destRoot, rel), "utf8");
        const sourcePath = path.join(repo, rel);
        const expected = existsSync(sourcePath)
          ? readFileSync(sourcePath, "utf8")
          : IN_APP_DOC_UNPUBLISHED_PLACEHOLDER;
        expect(copied).toBe(expected);
        expect(copied.length).toBeGreaterThan(40);
      }

      const manifest = JSON.parse(
        readFileSync(path.join(destRoot, "manifest.json"), "utf8"),
      ) as { count: number; files: string[] };
      expect(manifest.count).toBe(files.length);
      expect(manifest.files).toEqual(files);

      const baked = JSON.parse(
        readFileSync(inAppDocsContentsJsonPath(destRoot), "utf8"),
      ) as Record<string, string>;
      expect(Object.keys(baked)).toEqual(files);
      expect(baked["docs/support-runbook.md"]?.length).toBeGreaterThan(40);
    } finally {
      rmSync(destRoot, { recursive: true, force: true });
    }
  });

  it("bakes placeholders for missing ops docs only when allowMissingOpsDocs is enabled", () => {
    const emptyRepo = mkdtempSync(path.join(os.tmpdir(), "in-app-empty-repo-"));
    const destRoot = mkdtempSync(path.join(os.tmpdir(), "in-app-docs-oss-"));
    try {
      expect(() =>
        copyInAppDocs({
          repoRoot: emptyRepo,
          destRoot,
          allowMissingOpsDocs: false,
        }),
      ).toThrow();

      const { files } = copyInAppDocs({
        repoRoot: emptyRepo,
        destRoot,
        allowMissingOpsDocs: true,
        includePrivate: false,
      });
      expect(files.length).toBeGreaterThan(0);
      const baked = JSON.parse(
        readFileSync(inAppDocsContentsJsonPath(destRoot), "utf8"),
      ) as Record<string, string>;
      expect(baked["docs/ops.md"]).toBe(IN_APP_DOC_UNPUBLISHED_PLACEHOLDER);
    } finally {
      rmSync(emptyRepo, { recursive: true, force: true });
      rmSync(destRoot, { recursive: true, force: true });
    }
  });
});
