#!/usr/bin/env node
/**
 * Auto release version. Plain Node, no deps; the tag job, next.config.ts and the
 * Start9 package build all run it.
 *   next     next tag to create (seeds v1.1.0 when none >= 1.1.0 exists)
 *   plan     "<sha> <tag> [<prev tag>]" per untagged first-parent commit up to
 *            [sha] (default HEAD), oldest first: the tags the tag job creates
 *   resolve  version this commit ships as (no "v"); empty + exit 1 if unknown.
 *            Logs "[release-version] <v> (source: ...)" to stderr.
 *   tagged   exit 0 when HEAD already carries a release tag
 * Scheme: patch runs 0-150, then x.y.150 -> x.(y+1).0. Floor is 1.1.0 (Start9
 * already runs it), so v1.0.0 is never a base. Start9 package version: <resolve>:0.
 */
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const TAG_RE = /^v(\d+)\.(\d+)\.(\d+)$/;
const VERSION_RE = /^\d+\.\d+\.\d+(?:-(?:beta|rc)\.\d+)?$/;
const FLOOR = [1, 1, 0];
export const MAX_PATCH = 150;

/** @returns {number[] | null} [major, minor, patch] for a vX.Y.Z tag >= 1.1.0. */
export function parseReleaseTag(tag) {
  const m = TAG_RE.exec(String(tag).trim());
  if (!m) return null;
  const v = [Number(m[1]), Number(m[2]), Number(m[3])];
  return compare(v, FLOOR) >= 0 ? v : null;
}

function compare(a, b) {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/** Highest qualifying tag as [major, minor, patch], or null. */
export function latestRelease(tags) {
  let best = null;
  for (const tag of tags) {
    const v = parseReleaseTag(tag);
    if (v && (!best || compare(v, best) > 0)) best = v;
  }
  return best;
}

/** Next [major, minor, patch] after `base`. */
function bumpParts([major, minor, patch]) {
  return patch >= MAX_PATCH ? [major, minor + 1, 0] : [major, minor, patch + 1];
}

/** Next version string after `base` ([maj, min, patch]). */
export function bumpRelease(base) {
  return bumpParts(base).join(".");
}

/** Next version for a tag list; no qualifying tag seeds from 1.1.0 -> 1.1.1. */
export function nextReleaseVersion(tags) {
  return bumpRelease(latestRelease(tags) ?? FLOOR);
}

const STAMP_PATH = fileURLToPath(
  new URL("release-version.stamp", import.meta.url),
);

/** Version the OSS export stamped next to this script (no .git there), or null. */
function readStamp() {
  try {
    const v = readFileSync(STAMP_PATH, "utf8").trim().replace(/^v/, "");
    return VERSION_RE.test(v) ? v : null;
  } catch {
    return null;
  }
}

const lines = (out) => out.split("\n").filter(Boolean);

function git(...args) {
  return lines(
    execFileSync("git", args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }),
  );
}

const tagName = (v) => `v${v.join(".")}`;

/**
 * Release tags still to create so every first-parent commit up to `sha` has one,
 * oldest first: [{ sha, tag, prev }]. `prev` is the tag before it (empty on the
 * very first run). A commit that already carries a release tag is skipped and
 * restarts the count from its tag. With no qualifying tag at all only `sha`
 * gets the seed version (v1.1.1).
 * @param {(...args: string[]) => string[]} run
 * @param {string} [sha]
 * @returns {{ sha: string, tag: string, prev: string }[]}
 */
export function planReleaseTags(run, sha = "HEAD") {
  const base = latestRelease(run("tag", "--merged", sha));
  if (!base) return [{ sha, tag: tagName(bumpParts(FLOOR)), prev: "" }];
  return planFrom(run, sha, base);
}

function planFrom(run, sha, base) {
  const plan = [];
  let cur = base;
  for (const commit of run(
    "rev-list",
    "--first-parent",
    "--reverse",
    `${tagName(base)}..${sha}`,
  )) {
    const own = latestRelease(run("tag", "--points-at", commit));
    if (own) {
      cur = own;
      continue;
    }
    const prev = tagName(cur);
    cur = bumpParts(cur);
    plan.push({ sha: commit, tag: tagName(cur), prev });
  }
  return plan;
}

const isShallow = (run) =>
  run("rev-parse", "--is-shallow-repository")[0] === "true";

/** Best-effort fetch: short timeout, never throws, never prompts. */
function fetchQuiet(args, timeout) {
  try {
    execFileSync("git", ["fetch", ...args], {
      stdio: "ignore",
      timeout,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    });
  } catch {
    // Offline, no origin, timeout: the caller falls back.
  }
}

/** Best-effort `git ls-remote`: short timeout, never prompts; throws on failure. */
function lsRemoteQuiet(args, timeout) {
  return lines(
    execFileSync("git", ["ls-remote", ...args], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
      timeout,
      env: { ...process.env, GIT_TERMINAL_PROMPT: "0" },
    }),
  );
}

/**
 * Remote lookup for clones without usable tags (Vercel: shallow, no tags, no
 * credentials after the clone). Tags come from `ls-remote --tags` (annotated
 * tags list a peeled `^{}` line with the commit). A release tag on the built
 * commit wins; an untagged tip of origin/main gets the next version (the tag
 * job assigns it right after the push); anything else is unknown.
 * @param {Record<string, string | undefined>} env
 * @param {(args: string[], timeoutMs: number) => string[]} lsRemote
 * @param {(...args: string[]) => string[]} run
 * @returns {string | null}
 */
function resolveFromRemote(env, lsRemote, run) {
  const sha =
    env.VERCEL_GIT_COMMIT_SHA?.trim() || run("rev-parse", "HEAD")[0]?.trim();
  if (!sha) return null;
  const targets = ["origin"];
  const token = (env.GITHUB_TOKEN || env.GH_TOKEN || "").trim();
  const owner = env.VERCEL_GIT_REPO_OWNER?.trim();
  const slug = env.VERCEL_GIT_REPO_SLUG?.trim();
  if (token && owner && slug) {
    targets.push(
      `https://x-access-token:${token}@github.com/${owner}/${slug}.git`,
    );
  }
  for (const target of targets) {
    let refs;
    let head;
    try {
      refs = lsRemote(["--tags", target], REMOTE_MS);
      head = lsRemote([target, "refs/heads/main"], REMOTE_MS);
    } catch {
      continue;
    }
    /** @type {Map<string, string>} tag -> commit (peeled wins over the tag object) */
    const commits = new Map();
    for (const line of refs) {
      const [id, ref] = line.split(/\s+/);
      const m = /^refs\/tags\/(.+?)(\^\{\})?$/.exec(ref ?? "");
      if (!id || !m) continue;
      if (m[2] || !commits.has(m[1])) commits.set(m[1], id);
    }
    const onSha = latestRelease(
      [...commits].filter(([, id]) => id === sha).map(([tag]) => tag),
    );
    if (onSha) return onSha.join(".");
    const mainTip = head[0]?.split(/\s+/)[0];
    if (mainTip && mainTip === sha) {
      return bumpRelease(latestRelease([...commits.keys()]) ?? FLOOR);
    }
    return null;
  }
  return null;
}

const REMOTE_MS = 15_000;
const TAGS_FETCH_MS = 20_000;
const UNSHALLOW_FETCH_MS = 60_000;

/** Which step answered the last resolveReleaseVersion call (for the build log). */
let lastSource = "";

/**
 * Version this commit ships as: env override, tag on HEAD, else latest reachable
 * tag + one patch step per first-parent commit since it (what the tag job will
 * assign, also when that commit's own tag run was skipped). Full clone without
 * any tag: the seed (1.1.1). Shallow clone without a reachable tag: fetch tags,
 * then unshallow (both best effort), then ask the remote (`ls-remote`, see
 * resolveFromRemote); still unknown -> null. No git -> null.
 * @param {Record<string, string | undefined>} [env]
 * @param {(...args: string[]) => string[]} [run]
 * @param {(args: string[], timeoutMs: number) => void} [fetchGit]
 * @param {(args: string[], timeoutMs: number) => string[]} [lsRemote]
 * @param {() => string | null} [stamp] version stamped by the OSS export; used
 *   only when env and git give nothing (the exported tree has no .git)
 * @returns {string | null}
 */
export function resolveReleaseVersion(
  env = process.env,
  run = git,
  fetchGit = fetchQuiet,
  lsRemote = lsRemoteQuiet,
  stamp = readStamp,
) {
  lastSource = "";
  const found = (version, source) => {
    lastSource = source;
    return version;
  };
  const override = env.WESTARA_VERSION?.trim().replace(/^v/, "");
  if (override && VERSION_RE.test(override)) return found(override, "env");
  const once = () => {
    const onHead = latestRelease(run("tag", "--points-at", "HEAD"));
    if (onHead) return onHead.join(".");
    const base = latestRelease(run("tag", "--merged", "HEAD"));
    if (!base) return null;
    const plan = planFrom(run, "HEAD", base);
    return plan.length ? plan[plan.length - 1].tag.slice(1) : base.join(".");
  };
  try {
    let version = once();
    if (version) return found(version, "local tags");
    if (isShallow(run)) {
      fetchGit(["--tags", "--quiet", "origin"], TAGS_FETCH_MS);
      version = once();
      if (version) return found(version, "fetched tags");
      if (isShallow(run)) {
        fetchGit(
          ["--unshallow", "--tags", "--quiet", "origin"],
          UNSHALLOW_FETCH_MS,
        );
        version = once();
        if (version) return found(version, "unshallow");
      }
      if (isShallow(run)) {
        version = resolveFromRemote(env, lsRemote, run);
        if (version) return found(version, "ls-remote");
        const stamped = stamp();
        return stamped ? found(stamped, "stamp") : null;
      }
    }
    return found(bumpRelease(FLOOR), "seed");
  } catch {
    const stamped = stamp();
    return stamped ? found(stamped, "stamp") : null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const cmd = process.argv[2];
  if (cmd === "next") {
    console.log(`v${nextReleaseVersion(git("tag", "--list", "v*"))}`);
  } else if (cmd === "resolve") {
    const version = resolveReleaseVersion();
    if (!version) {
      console.error(
        "[release-version] unresolved, using the checked-in fallback",
      );
      process.exit(1);
    }
    console.error(`[release-version] ${version} (source: ${lastSource})`);
    console.log(version);
  } else if (cmd === "plan") {
    for (const { sha, tag, prev } of planReleaseTags(git, process.argv[3])) {
      console.log(`${sha} ${tag} ${prev}`.trimEnd());
    }
  } else if (cmd === "tagged") {
    process.exit(latestRelease(git("tag", "--points-at", "HEAD")) ? 0 : 1);
  } else {
    console.error(
      "Usage: release-version.mjs next | resolve | plan [sha] | tagged",
    );
    process.exit(2);
  }
}
