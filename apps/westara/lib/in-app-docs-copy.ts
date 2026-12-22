/**
 * Copy allowlisted in-app docs into the product app (build artifact).
 * Used by `scripts/generate-in-app-docs.mts` and Vitest — not a runtime reader.
 */

import {
  existsSync,
  mkdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";

import { privateInAppDocs } from "@/lib/in-app-docs-private-shared";
import {
  assertInsideTree,
  inAppDocCatalog,
  inAppDocsContentsJsonPath,
  isSafeInAppDocRel,
  renderBakedInAppDocsJson,
} from "@/lib/in-app-docs-shared";

const MAX_DOC_BYTES = 1_500_000;

export const IN_APP_DOC_UNPUBLISHED_PLACEHOLDER =
  "# Not published\n\nThis document is part of Westara's internal operations handbook and is not included in the open-source repository.\n";

export type CopyInAppDocsResult = {
  destRoot: string;
  files: string[];
};

export function copyInAppDocs(opts: {
  repoRoot: string;
  destRoot: string;
  /**
   * Public open-source builds omit private ops handbooks from `docs/` rather
   * than committing stub files. Defaults to true when private docs are empty.
   */
  allowMissingOpsDocs?: boolean;
  includePrivate?: boolean;
}): CopyInAppDocsResult {
  const repoRoot = path.resolve(opts.repoRoot);
  const destRoot = path.resolve(opts.destRoot);
  const allowMissingOpsDocs =
    opts.allowMissingOpsDocs ?? privateInAppDocs().length === 0;
  const catalog = inAppDocCatalog({ includePrivate: opts.includePrivate });

  rmSync(destRoot, { recursive: true, force: true });
  mkdirSync(destRoot, { recursive: true });

  const files: string[] = [];
  const contents: Record<string, string> = {};
  for (const entry of catalog) {
    if (!isSafeInAppDocRel(entry.repoPath)) {
      throw new Error(`Unsafe in-app doc path: ${entry.repoPath}`);
    }

    const src = assertInsideTree(repoRoot, path.join(repoRoot, entry.repoPath));
    const dest = assertInsideTree(
      destRoot,
      path.join(destRoot, entry.repoPath),
    );

    let text: string;
    if (!existsSync(src) && allowMissingOpsDocs && entry.kind === "ops") {
      text = IN_APP_DOC_UNPUBLISHED_PLACEHOLDER;
    } else {
      const stat = statSync(src);
      if (!stat.isFile()) {
        throw new Error(`In-app doc is not a file: ${entry.repoPath}`);
      }
      if (stat.size > MAX_DOC_BYTES) {
        throw new Error(`In-app doc too large: ${entry.repoPath}`);
      }
      text = readFileSync(src, "utf8");
    }

    mkdirSync(path.dirname(dest), { recursive: true });
    writeFileSync(dest, text, "utf8");
    files.push(entry.repoPath);
    contents[entry.repoPath] = text;
  }

  writeFileSync(
    path.join(destRoot, "manifest.json"),
    `${JSON.stringify(
      {
        files,
        count: files.length,
      },
      null,
      2,
    )}\n`,
    "utf8",
  );
  writeFileSync(
    inAppDocsContentsJsonPath(destRoot),
    renderBakedInAppDocsJson(contents),
    "utf8",
  );

  return { destRoot, files };
}
