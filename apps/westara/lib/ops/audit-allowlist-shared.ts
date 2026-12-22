/**
 * Pure audit allowlist matching for CI (roadmap Phase 1.4).
 * Allow by GHSA id (preferred) and/or npm package name.
 */

export type AuditAllowlistEntry = {
  /** GitHub advisory id e.g. GHSA-xxxx — preferred key. */
  ghsa?: string;
  /** Package name when GHSA is missing from the feed. */
  package?: string;
  /** Human reason; required for reviewability. */
  reason: string;
  /** ISO date when accepted (YYYY-MM-DD). */
  acceptedAt: string;
  /** Optional owner / revisit date. */
  revisitAt?: string;
};

export type AuditFinding = {
  severity: string;
  package: string;
  title: string;
  ghsa?: string;
  url?: string;
};

export type AuditAllowlistFile = {
  version: 1;
  /** When true, high+critical outside allowlist fail the gate. */
  enforceHighAndCritical: boolean;
  entries: AuditAllowlistEntry[];
};

export function isHighOrCritical(severity: string): boolean {
  const s = severity.toLowerCase();
  return s === "high" || s === "critical";
}

export function findingAllowlistKey(finding: AuditFinding): string {
  if (finding.ghsa?.trim()) return `ghsa:${finding.ghsa.trim().toUpperCase()}`;
  return `pkg:${finding.package}`;
}

export function isFindingAllowlisted(
  finding: AuditFinding,
  entries: AuditAllowlistEntry[],
): boolean {
  const ghsa = finding.ghsa?.trim().toUpperCase();
  for (const entry of entries) {
    if (ghsa && entry.ghsa?.trim().toUpperCase() === ghsa) return true;
    if (
      !ghsa &&
      entry.package &&
      entry.package === finding.package &&
      !entry.ghsa
    ) {
      return true;
    }
  }
  return false;
}

export function partitionAuditFindings(
  findings: AuditFinding[],
  allowlist: AuditAllowlistFile,
): {
  blocking: AuditFinding[];
  allowed: AuditFinding[];
  ignoredSeverity: AuditFinding[];
} {
  const blocking: AuditFinding[] = [];
  const allowed: AuditFinding[] = [];
  const ignoredSeverity: AuditFinding[] = [];

  for (const f of findings) {
    if (!isHighOrCritical(f.severity)) {
      ignoredSeverity.push(f);
      continue;
    }
    if (isFindingAllowlisted(f, allowlist.entries)) {
      allowed.push(f);
    } else {
      blocking.push(f);
    }
  }

  return { blocking, allowed, ignoredSeverity };
}

/** Map pnpm audit --json advisories object into findings. */
export function findingsFromPnpmAuditJson(raw: unknown): AuditFinding[] {
  if (!raw || typeof raw !== "object") return [];
  const advisories = (raw as { advisories?: Record<string, unknown> })
    .advisories;
  if (!advisories || typeof advisories !== "object") return [];

  const out: AuditFinding[] = [];
  for (const value of Object.values(advisories)) {
    if (!value || typeof value !== "object") continue;
    const a = value as {
      severity?: string;
      module_name?: string;
      title?: string;
      github_advisory_id?: string;
      url?: string;
    };
    if (!a.module_name || !a.severity) continue;
    out.push({
      severity: a.severity,
      package: a.module_name,
      title: a.title ?? a.module_name,
      ghsa: a.github_advisory_id,
      url: a.url,
    });
  }
  return out;
}

/** High+critical counts from pnpm audit metadata (null if metadata missing). */
export function highCriticalCountFromAuditMetadata(
  raw: unknown,
): number | null {
  if (!raw || typeof raw !== "object") return null;
  const meta = (raw as { metadata?: { vulnerabilities?: unknown } }).metadata;
  const vulns = meta?.vulnerabilities;
  if (!vulns || typeof vulns !== "object") return null;
  const v = vulns as Record<string, unknown>;
  const high = typeof v.high === "number" ? v.high : 0;
  const critical = typeof v.critical === "number" ? v.critical : 0;
  return high + critical;
}

/**
 * Detect false-green: metadata claims high/critical vulns but advisories
 * did not parse into findings (pnpm format drift).
 * Returns an error message or null if consistent.
 */
export function auditFindingsConsistencyError(
  findings: AuditFinding[],
  raw: unknown,
): string | null {
  const metaCount = highCriticalCountFromAuditMetadata(raw);
  if (metaCount == null) return null;
  const findingCount = findings.filter((f) =>
    isHighOrCritical(f.severity),
  ).length;
  if (metaCount > 0 && findingCount === 0) {
    return (
      `pnpm audit metadata reports ${metaCount} high/critical vulnerabilities ` +
      "but no advisories were parsed — refuse false-green (check pnpm audit --json format)"
    );
  }
  return null;
}

/** Dedupe by GHSA (or package+title) for quieter CI logs. */
export function dedupeAuditFindings(findings: AuditFinding[]): AuditFinding[] {
  const seen = new Set<string>();
  const out: AuditFinding[] = [];
  for (const f of findings) {
    const key = f.ghsa?.trim().toUpperCase() || `${f.package}|${f.title}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(f);
  }
  return out;
}
