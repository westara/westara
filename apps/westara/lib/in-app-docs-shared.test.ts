import { existsSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";
import { privateInAppDocs } from "@/lib/in-app-docs-private-shared";
import {
  inAppDocCatalog,
  inAppDocsContentsJsonPath,
  inAppDocsDestRoot,
  isSafeInAppDocRel,
  pickInAppDocContent,
  renderBakedInAppDocsJson,
} from "@/lib/in-app-docs-shared";
import { monorepoRoot } from "@/lib/monorepo-root";
import { OPS_DOC_IDS, opsDocRepoPath } from "@/lib/ops/ops-docs-shared";

describe("in-app-docs-shared", () => {
  it("covers every ops and private catalog path exactly once", () => {
    const catalog = inAppDocCatalog();
    const byPath = new Map(catalog.map((entry) => [entry.repoPath, entry]));
    expect(byPath.size).toBe(catalog.length);

    for (const id of OPS_DOC_IDS) {
      expect(byPath.get(opsDocRepoPath(id))?.kind).toBe("ops");
    }
    for (const doc of privateInAppDocs()) {
      expect(byPath.has(doc.repoPath)).toBe(true);
    }
  });

  it("leaves private docs out of the export's view", () => {
    const publicView = inAppDocCatalog({ includePrivate: false });
    expect(publicView.every((entry) => entry.kind === "ops")).toBe(true);
    expect(publicView).toHaveLength(
      inAppDocCatalog().filter((entry) => entry.kind === "ops").length,
    );
  });

  it("keeps every catalog path inside the repo (and on disk in the private repo)", () => {
    const repo = monorepoRoot();
    const isPrivateRepo = privateInAppDocs().length > 0;
    for (const entry of inAppDocCatalog()) {
      expect(isSafeInAppDocRel(entry.repoPath)).toBe(true);
      if (isPrivateRepo) {
        expect(existsSync(path.join(repo, entry.repoPath))).toBe(true);
      }
    }
  });

  it("rejects parent-segment and absolute paths", () => {
    expect(isSafeInAppDocRel("../secret.md")).toBe(false);
    expect(isSafeInAppDocRel("docs/../../etc/passwd")).toBe(false);
    expect(isSafeInAppDocRel("/etc/passwd")).toBe(false);
    expect(isSafeInAppDocRel("docs/ops.md")).toBe(true);
    expect(isSafeInAppDocRel("docs/adr/0004-btc-watch-only.md")).toBe(true);
  });

  it("places the generated tree inside the product app", () => {
    expect(inAppDocsDestRoot("/tmp/westara")).toBe(
      path.join("/tmp/westara", ".generated", "in-app-docs"),
    );
    expect(
      inAppDocsContentsJsonPath("/tmp/westara/.generated/in-app-docs"),
    ).toBe(
      path.join("/tmp/westara", ".generated", "in-app-docs", "contents.json"),
    );
  });

  it("prefers live files in dev and the bake in production", () => {
    expect(
      pickInAppDocContent({
        repoPath: "docs/ops.md",
        baked: { "docs/ops.md": "baked" },
        fileContent: "live",
        preferLiveFile: true,
      }),
    ).toBe("live");
    expect(
      pickInAppDocContent({
        repoPath: "docs/ops.md",
        baked: { "docs/ops.md": "baked" },
        fileContent: "live",
        preferLiveFile: false,
      }),
    ).toBe("baked");
    expect(
      pickInAppDocContent({
        repoPath: "docs/ops.md",
        baked: { "docs/ops.md": "baked" },
        fileContent: null,
        preferLiveFile: false,
      }),
    ).toBe("baked");
    expect(() =>
      pickInAppDocContent({
        repoPath: "docs/ops.md",
        baked: {},
        fileContent: null,
        preferLiveFile: false,
      }),
    ).toThrow(/unavailable/);
  });

  it("renders a JSON map of repo path to file text", () => {
    const source = renderBakedInAppDocsJson({
      "docs/ops.md": "hello",
    });
    expect(JSON.parse(source)).toEqual({ "docs/ops.md": "hello" });
  });
});
