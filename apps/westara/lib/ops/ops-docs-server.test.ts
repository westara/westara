import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { opsDocCandidateAbsPaths, readOpsDoc } from "@/lib/ops/ops-docs-server";
import {
  OPS_DOC_IDS,
  OPS_DOCS,
  opsDocRepoPath,
} from "@/lib/ops/ops-docs-shared";

describe("ops-docs-server", () => {
  it("resolves files from apps/westara cwd and monorepo cwd", () => {
    const appCwd = process.cwd();
    const repoCwd = path.resolve(appCwd, "../..");

    for (const docId of OPS_DOC_IDS) {
      const file = OPS_DOCS[docId].file;
      const fromApp = opsDocCandidateAbsPaths(appCwd, file);
      const fromRepo = opsDocCandidateAbsPaths(repoCwd, file);
      expect(fromApp.some((abs) => existsSync(abs))).toBe(true);
      expect(fromRepo.some((abs) => existsSync(abs))).toBe(true);
    }
  });

  it("reads every allowlisted document", async () => {
    for (const docId of OPS_DOC_IDS) {
      const doc = await readOpsDoc(docId);
      expect(doc.docId).toBe(docId);
      expect(doc.path).toBe(opsDocRepoPath(docId));
      expect(doc.content.length).toBeGreaterThan(40);
      expect(doc.githubHref).toContain("/blob/main/");
    }
  });

  it("refuses parent-segment filenames", () => {
    expect(() =>
      opsDocCandidateAbsPaths(process.cwd(), "../secret.md"),
    ).toThrow(/Unsafe/);
  });
});
