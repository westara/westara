import "server-only";

import { promises as fs } from "node:fs";
import path from "node:path";

import { BAKED_IN_APP_DOCS } from "@/lib/in-app-docs-baked";
import {
  assertInsideTree,
  IN_APP_DOCS_GENERATED_DIR,
  IN_APP_DOCS_TREE,
  isSafeInAppDocRel,
  pickInAppDocContent,
} from "@/lib/in-app-docs-shared";
import { monorepoRoot } from "@/lib/monorepo-root";

const MAX_DOC_BYTES = 1_500_000;

/**
 * Candidate absolute paths for one allowlisted repo-relative file.
 *
 * Live monorepo path first so `pnpm dev` always reads the working tree.
 * Generated copies under `.generated/in-app-docs` remain for standalone
 * `next start`. Vercel serverless does not receive those copies — Next 16
 * Turbopack never applies `outputFileTracingIncludes` — so production
 * reads `BAKED_IN_APP_DOCS` (JSON shipped via `new URL` + import.meta.url).
 */
export function inAppDocCandidateAbsPaths(
  cwd: string,
  repoPath: string,
): string[] {
  if (!isSafeInAppDocRel(repoPath)) {
    throw new Error("Unsafe in-app doc path");
  }

  const generatedInApp = path.join(
    cwd,
    IN_APP_DOCS_GENERATED_DIR,
    IN_APP_DOCS_TREE,
  );
  const generatedFromRepo = path.join(
    /* turbopackIgnore: true */ cwd,
    "apps",
    "westara",
    IN_APP_DOCS_GENERATED_DIR,
    IN_APP_DOCS_TREE,
  );
  const liveRoot = monorepoRoot(cwd);

  return [
    assertInsideTree(liveRoot, path.join(liveRoot, repoPath)),
    assertInsideTree(generatedInApp, path.join(generatedInApp, repoPath)),
    assertInsideTree(generatedFromRepo, path.join(generatedFromRepo, repoPath)),
  ];
}

async function readInAppDocFromFilesystem(repoPath: string): Promise<string> {
  const candidates = inAppDocCandidateAbsPaths(process.cwd(), repoPath);
  let lastErr: unknown;
  for (const absolute of candidates) {
    try {
      const stat = await fs.stat(absolute);
      if (!stat.isFile()) continue;
      if (stat.size > MAX_DOC_BYTES) {
        throw new Error("Document too large");
      }
      return await fs.readFile(absolute, "utf8");
    } catch (err) {
      if (err instanceof Error && err.message === "Document too large") {
        throw err;
      }
      lastErr = err;
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error("In-app document unavailable");
}

export async function readInAppDocFile(repoPath: string): Promise<string> {
  if (!isSafeInAppDocRel(repoPath)) {
    throw new Error("Unsafe in-app doc path");
  }

  let fileContent: string | null = null;
  try {
    fileContent = await readInAppDocFromFilesystem(repoPath);
  } catch (err) {
    if (err instanceof Error && err.message === "Document too large") {
      throw err;
    }
  }

  const content = pickInAppDocContent({
    repoPath,
    baked: BAKED_IN_APP_DOCS,
    fileContent,
    preferLiveFile: process.env.NODE_ENV !== "production",
  });
  if (Buffer.byteLength(content, "utf8") > MAX_DOC_BYTES) {
    throw new Error("Document too large");
  }
  return content;
}
