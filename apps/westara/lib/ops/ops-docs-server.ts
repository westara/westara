import "server-only";

import {
  inAppDocCandidateAbsPaths,
  readInAppDocFile,
} from "@/lib/in-app-docs-server";
import {
  isSafeOpsDocFile,
  OPS_DOCS,
  type OpsDocId,
  opsDocGithubHref,
  opsDocRepoPath,
} from "@/lib/ops/ops-docs-shared";

export type OpsDocPayload = {
  docId: OpsDocId;
  label: string;
  path: string;
  githubHref: string;
  content: string;
};

/**
 * Candidate absolute paths for one docs/ file (generated copy + live tree).
 */
export function opsDocCandidateAbsPaths(cwd: string, file: string): string[] {
  if (!isSafeOpsDocFile(file)) {
    throw new Error("Unsafe ops doc path");
  }
  return inAppDocCandidateAbsPaths(cwd, `docs/${file}`);
}

/**
 * Read an allowlisted operator markdown file.
 * Paths outside the catalog never resolve (no user-controlled path join).
 */
export async function readOpsDoc(docId: OpsDocId): Promise<OpsDocPayload> {
  const def = OPS_DOCS[docId];
  if (!def) {
    throw new Error(`Unknown ops doc: ${docId}`);
  }

  const rel = opsDocRepoPath(docId);
  const content = await readInAppDocFile(rel);

  return {
    docId,
    label: def.label,
    path: rel,
    githubHref: opsDocGithubHref(rel),
    content,
  };
}
