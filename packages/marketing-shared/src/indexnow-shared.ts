/**
 * IndexNow submission body, changed-URL mapping, and the ping POST helper.
 * Mapping helpers do not read env or call the network. postIndexNowSubmission
 * is the only function that talks to api.indexnow.org.
 */

import { marketingIndexableSitemapPaths } from "./locale-path-shared";
import {
  MARKETING_SITEMAP_ENTRIES,
  marketingIndexablePaths,
  marketingSeoUrl,
} from "./seo-shared";

export const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

/** Exact Vercel environment name (en dash, U+2013). */
export const INDEXNOW_PRODUCTION_MARKETING_ENVIRONMENT =
  "Production \u2013 westara-marketing";

export const INDEXNOW_FETCH_TIMEOUT_MS = 10_000;

/**
 * True for the marketing Production environment only.
 * Must stay in sync with the job `if:` in indexnow-production.yml
 * (`startsWith(..., 'Production') && endsWith(..., 'westara-marketing')`).
 */
export function isIndexNowProductionMarketingEnvironment(
  environment: string | null | undefined,
): boolean {
  return (
    typeof environment === "string" &&
    environment.startsWith("Production") &&
    environment.endsWith("westara-marketing")
  );
}

export function isIndexNowAcceptedStatus(status: number): boolean {
  return status === 200 || status === 202;
}

export type IndexNowHttpPingResult = {
  ok: boolean;
  status?: number;
  skipped?: string;
};

/** Map a fetch status or rejection to the fail-soft ping result. */
export function indexNowResultFromFetch(input: {
  status?: number;
  error?: unknown;
}): IndexNowHttpPingResult {
  if (input.error != null || input.status == null) {
    return { ok: false, skipped: "fetch" };
  }
  return {
    ok: isIndexNowAcceptedStatus(input.status),
    status: input.status,
  };
}

export function indexNowFetchRequestInit(
  body: IndexNowSubmission,
): RequestInit {
  return {
    method: "POST",
    headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(INDEXNOW_FETCH_TIMEOUT_MS),
  };
}

/** POST a previously built submission. Never logs the key or URLs. */
export async function postIndexNowSubmission(
  body: IndexNowSubmission,
  fetchImpl: typeof fetch = fetch,
): Promise<IndexNowHttpPingResult> {
  try {
    const response = await fetchImpl(
      INDEXNOW_ENDPOINT,
      indexNowFetchRequestInit(body),
    );
    return indexNowResultFromFetch({ status: response.status });
  } catch (error) {
    return indexNowResultFromFetch({ error });
  }
}

/** Roots that can change a westara.io URL. Same set as the marketing ignore-build. */
export const INDEXNOW_WATCHED_ROOTS = [
  "apps/marketing-web/",
  "packages/marketing-shared/",
  "packages/brand-shared/",
  "packages/entitlements-shared/",
] as const;

const TEST_FILE_RE = /\.test\.(ts|tsx|mts)$/;
const APP_PAGE_RE = /^apps\/marketing-web\/app\/(?:(.+)\/)?page\.tsx$/;
const PUBLIC_KEY_FILE_RE =
  /^apps\/marketing-web\/public\/[A-Za-z0-9-]{8,128}\.txt$/;

/** IndexNow keys are 8–128 characters: letters, digits, and dashes. */
export function isIndexNowKey(
  value: string | null | undefined,
): value is string {
  return !!value && /^[A-Za-z0-9-]{8,128}$/.test(value);
}

export function indexNowKeyPath(key: string): string | null {
  if (!isIndexNowKey(key)) return null;
  return `/${key}.txt`;
}

export type IndexNowSubmission = {
  host: string;
  key: string;
  keyLocation: string;
  urlList: string[];
};

/** Null when the key is missing or the URL list is empty. */
export function buildIndexNowSubmission(input: {
  host: string;
  key: string | null | undefined;
  keyLocation: string;
  urlList: readonly string[];
}): IndexNowSubmission | null {
  if (!isIndexNowKey(input.key)) return null;
  const urlList = input.urlList.filter((url) => url.startsWith("https://"));
  if (!input.host || !input.keyLocation || urlList.length === 0) return null;
  return {
    host: input.host,
    key: input.key,
    keyLocation: input.keyLocation,
    urlList,
  };
}

/**
 * Ping only a production publish. Preview, local, and a missing key do not.
 */
export function indexNowPingAllowed(input: {
  vercelEnv: string | null | undefined;
  key: string | null | undefined;
}): boolean {
  return input.vercelEnv === "production" && isIndexNowKey(input.key);
}

function normalizeRepoPath(file: string): string {
  return file.replace(/\\/g, "/").replace(/^\.\//, "");
}

export function isIndexNowWatchedPath(file: string): boolean {
  const path = normalizeRepoPath(file);
  return INDEXNOW_WATCHED_ROOTS.some((root) => path.startsWith(root));
}

function isIndexNowTestFile(file: string): boolean {
  return TEST_FILE_RE.test(normalizeRepoPath(file));
}

function isCommittedIndexNowKeyFile(file: string): boolean {
  return PUBLIC_KEY_FILE_RE.test(normalizeRepoPath(file));
}

function sitemapPathsForBarePath(bare: string): string[] {
  const entry = MARKETING_SITEMAP_ENTRIES.find((item) => item.path === bare);
  if (!entry) return [];
  return [...marketingIndexableSitemapPaths(entry.path, entry.page)];
}

function pathsForAppPage(file: string): string[] | null {
  const match = APP_PAGE_RE.exec(normalizeRepoPath(file));
  if (!match) return null;
  const bare = match[1] ? `/${match[1]}` : "/";
  return sitemapPathsForBarePath(bare);
}

/**
 * Indexable westara.io paths (relative) touched by a git path list.
 * Unmapped marketing files fall back to every indexable path.
 * A key-file-only change pings the homepage so IndexNow can fetch the key.
 * Non-marketing and test files do not add URLs.
 */
export function marketingIndexNowPathsForGitFiles(
  files: readonly string[],
): string[] {
  const paths = new Set<string>();
  let hasUnmappedMarketing = false;
  let keyOnly = false;

  for (const file of files) {
    const path = normalizeRepoPath(file);
    if (isIndexNowTestFile(path) || !isIndexNowWatchedPath(path)) continue;
    if (isCommittedIndexNowKeyFile(path)) {
      keyOnly = true;
      continue;
    }
    const fromPage = pathsForAppPage(path);
    if (fromPage) {
      for (const item of fromPage) paths.add(item);
      continue;
    }
    hasUnmappedMarketing = true;
  }

  if (hasUnmappedMarketing) {
    return [...marketingIndexablePaths()];
  }
  if (paths.size === 0 && keyOnly) {
    return ["/"];
  }
  return [...paths];
}

export function marketingIndexNowUrlsForGitFiles(
  files: readonly string[],
  origin: string,
): string[] {
  return marketingIndexNowPathsForGitFiles(files).map((path) =>
    marketingSeoUrl(origin, path),
  );
}

/** Keep only https URLs that are already in the indexable marketing set. */
export function filterIndexNowUrlList(input: {
  urlList: readonly string[];
  origin: string;
}): string[] {
  const allowed = new Set(
    marketingIndexablePaths().map((path) =>
      marketingSeoUrl(input.origin, path),
    ),
  );
  const seen = new Set<string>();
  const out: string[] = [];
  for (const url of input.urlList) {
    if (!allowed.has(url) || seen.has(url)) continue;
    seen.add(url);
    out.push(url);
  }
  return out;
}

export function indexNowHostFromOrigin(origin: string): string | null {
  try {
    const host = new URL(origin).host;
    return host || null;
  } catch {
    return null;
  }
}
