/**
 * Allowlisted in-app docs (Ops sheets, plus private ones from
 * `in-app-docs-private-shared.ts`).
 * Repo markdown is SSOT. Production ships `.generated/in-app-docs/contents.json`
 * next to `in-app-docs-baked.ts` so Vercel serverless does not depend on NFT
 * tracing of the markdown copies (never `public/`).
 */

import path from "node:path";
import { privateInAppDocs } from "@/lib/in-app-docs-private-shared";
import { OPS_DOC_IDS, opsDocRepoPath } from "@/lib/ops/ops-docs-shared";

export const IN_APP_DOCS_GENERATED_DIR = ".generated";
export const IN_APP_DOCS_TREE = "in-app-docs";
/**
 * JSON map of repoPath → file text. Loaded via `new URL(..., import.meta.url)`
 * so Turbopack ships it without tsc parsing a 500KB object literal.
 */
export const IN_APP_DOCS_CONTENTS_JSON = "contents.json";

export type InAppDocKind = "ops" | "private";

export type InAppDocCatalogEntry = {
  kind: InAppDocKind;
  id: string;
  /** Repo-relative path (posix). */
  repoPath: string;
};

/** Repo-relative paths must stay inside the catalog — no `..` or absolute. */
export function isSafeInAppDocRel(rel: string): boolean {
  if (!rel || rel.startsWith("/") || rel.includes("\0")) return false;
  return rel.split(/[/\\]/).every((part) => part.length > 0 && part !== "..");
}

export function assertInsideTree(treeRoot: string, absolute: string): string {
  const root = path.resolve(treeRoot);
  const resolved = path.resolve(absolute);
  const rootWithSep = root.endsWith(path.sep) ? root : `${root}${path.sep}`;
  if (!resolved.startsWith(rootWithSep) && resolved !== root) {
    throw new Error("Refusing path outside allowlisted tree");
  }
  return resolved;
}

export function inAppDocsDestRoot(appRoot: string): string {
  return path.join(appRoot, IN_APP_DOCS_GENERATED_DIR, IN_APP_DOCS_TREE);
}

export function inAppDocsContentsJsonPath(destRoot: string): string {
  return path.join(destRoot, IN_APP_DOCS_CONTENTS_JSON);
}

export function renderBakedInAppDocsJson(
  contents: Record<string, string>,
): string {
  return `${JSON.stringify(contents)}\n`;
}

/**
 * Choose live filesystem vs the inlined bake.
 * Dev prefers the working tree so docs/ edits show without rebuild.
 * Production prefers the bake (Vercel serverless has no repo tree).
 */
export function pickInAppDocContent(opts: {
  repoPath: string;
  baked: Record<string, string>;
  fileContent: string | null;
  preferLiveFile: boolean;
}): string {
  if (opts.preferLiveFile && opts.fileContent !== null) {
    return opts.fileContent;
  }
  const baked = opts.baked[opts.repoPath];
  if (typeof baked === "string") {
    return baked;
  }
  if (opts.fileContent !== null) {
    return opts.fileContent;
  }
  throw new Error("In-app document unavailable");
}

/**
 * Unique allowlisted files to bake into the product app at build time.
 * Ops is listed first so a shared path (none today) keeps the ops id.
 * `includePrivate: false` is the public export's view (no Brand Lab).
 */
export function inAppDocCatalog(options?: {
  includePrivate?: boolean;
}): InAppDocCatalogEntry[] {
  const seen = new Set<string>();
  const out: InAppDocCatalogEntry[] = [];

  for (const id of OPS_DOC_IDS) {
    const repoPath = opsDocRepoPath(id);
    if (seen.has(repoPath)) continue;
    seen.add(repoPath);
    out.push({ kind: "ops", id, repoPath });
  }

  if (options?.includePrivate === false) return out;

  for (const { id, repoPath } of privateInAppDocs()) {
    if (seen.has(repoPath)) continue;
    seen.add(repoPath);
    out.push({ kind: "private", id, repoPath });
  }

  return out;
}
