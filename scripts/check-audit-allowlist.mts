/**
 * Fail CI when new high/critical advisories appear outside security/audit-allowlist.json.
 *
 * Usage:
 *   pnpm audit:gate
 *   pnpm exec tsx scripts/check-audit-allowlist.mts
 */

import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import {
  type AuditAllowlistFile,
  auditFindingsConsistencyError,
  dedupeAuditFindings,
  findingsFromPnpmAuditJson,
  partitionAuditFindings,
} from "../apps/westara/lib/ops/audit-allowlist-shared";
import { REPO_ROOT } from "./repo-paths.mts";

const allowlistPath = resolve(REPO_ROOT, "security/audit-allowlist.json");

function loadAllowlist(): AuditAllowlistFile {
  const raw = JSON.parse(
    readFileSync(allowlistPath, "utf8"),
  ) as AuditAllowlistFile;
  if (raw.version !== 1 || !Array.isArray(raw.entries)) {
    throw new Error(`Invalid allowlist at ${allowlistPath}`);
  }
  return raw;
}

function runPnpmAuditJson(): unknown {
  const result = spawnSync("pnpm", ["audit", "--json"], {
    cwd: REPO_ROOT,
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
  });
  // pnpm audit exits non-zero when vulns exist — still parse stdout.
  const stdout = result.stdout || "";
  if (!stdout.trim()) {
    console.error(result.stderr || "pnpm audit produced no JSON");
    process.exit(2);
  }
  try {
    return JSON.parse(stdout);
  } catch {
    console.error("Failed to parse pnpm audit --json");
    console.error(stdout.slice(0, 500));
    process.exit(2);
  }
}

const allowlist = loadAllowlist();
const auditJson = runPnpmAuditJson();
const findings = findingsFromPnpmAuditJson(auditJson);

const consistencyError = auditFindingsConsistencyError(findings, auditJson);
if (consistencyError) {
  console.error(`[audit:gate] FAIL — ${consistencyError}`);
  process.exit(2);
}

const { blocking, allowed } = partitionAuditFindings(findings, allowlist);
const allowedUnique = dedupeAuditFindings(allowed);
const blockingUnique = dedupeAuditFindings(blocking);

console.log(
  `[audit:gate] high/critical findings: ${allowedUnique.length + blockingUnique.length} unique ` +
    `(allowed ${allowedUnique.length}, blocking ${blockingUnique.length}; raw ${findings.length})`,
);

if (allowedUnique.length > 0) {
  console.log("[audit:gate] allowlisted:");
  for (const f of allowedUnique) {
    console.log(`  - ${f.severity} ${f.package} ${f.ghsa ?? ""} — ${f.title}`);
  }
}

const criticalAllowed = allowedUnique.filter(
  (f) => f.severity.toLowerCase() === "critical",
);
if (criticalAllowed.length > 0) {
  console.warn(
    `[audit:gate] WARN — ${criticalAllowed.length} critical advisory(ies) are allowlisted (not fixed). Review before launch.`,
  );
  for (const f of criticalAllowed) {
    console.warn(`  - ${f.package} ${f.ghsa ?? ""} — ${f.title}`);
  }
}

if (!allowlist.enforceHighAndCritical) {
  console.warn("[audit:gate] enforceHighAndCritical=false — soft mode");
  process.exit(0);
}

if (blockingUnique.length === 0) {
  console.log("[audit:gate] ok — no unapproved high/critical advisories");
  process.exit(0);
}

console.error("[audit:gate] FAIL — unapproved high/critical advisories:");
for (const f of blockingUnique) {
  console.error(
    `  - ${f.severity} ${f.package} ${f.ghsa ?? "(no ghsa)"} — ${f.title}`,
  );
  if (f.url) console.error(`    ${f.url}`);
}
console.error(
  `\nTo accept after review, add a GHSA entry to ${allowlistPath} with reason + acceptedAt.`,
);
process.exit(1);
