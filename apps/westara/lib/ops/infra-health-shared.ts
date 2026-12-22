/**
 * Pure Ops payment / Start9 infrastructure health shapes.
 * No I/O, no secrets — probe results are safe metadata only.
 */

import { fetchOpsReport } from "@/lib/ops/ops-query-shared";
import type { OpsHealthStatus } from "@/lib/ops/platform-health-shared";

/** React Query key for GET /api/ops/infra-health (client + shell prefetch). */
export const OPS_INFRA_HEALTH_QUERY_KEY = ["ops-infra-health"] as const;

/**
 * Payment infra page tabs — Stripe card rail vs Bitcoin (hosts + BTCPay).
 * URL: `/ops/infra?tab=stripe|bitcoin` (default stripe).
 */
export const OPS_INFRA_PAGE_TABS = ["stripe", "bitcoin"] as const;
export type OpsInfraPageTab = (typeof OPS_INFRA_PAGE_TABS)[number];

export function parseOpsInfraPageTab(
  value: string | null | undefined,
): OpsInfraPageTab {
  if (value === "bitcoin" || value === "btcpay") return "bitcoin";
  return "stripe";
}

/** Fixed probe catalog — client never supplies target URLs. */
export const OPS_INFRA_TARGET_IDS = [
  "btcpay",
  "starttunnel",
  "electrs",
] as const;

export type OpsInfraTargetId = (typeof OPS_INFRA_TARGET_IDS)[number];

export type OpsInfraTargetPriority = "critical" | "high" | "medium";

export type OpsInfraProbeKind = "https" | "tcp_tls";

/** Per-target probe outcome (includes skipped when env not set). */
export type OpsInfraProbeStatus = OpsHealthStatus | "skipped";

export type OpsInfraTargetResult = {
  id: OpsInfraTargetId;
  label: string;
  priority: OpsInfraTargetPriority;
  kind: OpsInfraProbeKind;
  status: OpsInfraProbeStatus;
  /** Safe host label for operators (no credentials). */
  displayHost: string | null;
  latencyMs: number | null;
  lastCheckedAt: string | null;
  /** Short operator-safe detail — never secrets. */
  detail: string;
};

export type OpsInfraHealthReport = {
  generatedAt: string;
  /** Overall stack posture for Cockpit (skipped targets ignored). */
  status: OpsHealthStatus;
  detail: string;
  targets: OpsInfraTargetResult[];
  /** True when at least one target was actually probed (not skipped). */
  anyProbed: boolean;
  /** True when TLS verification was relaxed via env (break-glass). */
  tlsInsecure: boolean;
  /**
   * True when OPS_INFRA_CA_PEM is set (Start9 / private Electrum root CA).
   * Never includes the PEM itself.
   */
  customCa: boolean;
};

export type OpsInfraHealthQueryData = { report: OpsInfraHealthReport };

export async function fetchOpsInfraHealthQuery(): Promise<OpsInfraHealthQueryData> {
  return fetchOpsReport<OpsInfraHealthReport>("/api/ops/infra-health");
}

export const OPS_INFRA_TARGET_META: Record<
  OpsInfraTargetId,
  {
    label: string;
    priority: OpsInfraTargetPriority;
    kind: OpsInfraProbeKind;
  }
> = {
  btcpay: {
    label: "BTCPay Server",
    priority: "critical",
    kind: "https",
  },
  starttunnel: {
    label: "StartTunnel",
    priority: "high",
    kind: "https",
  },
  electrs: {
    label: "Electrs / Fulcrum",
    priority: "medium",
    kind: "tcp_tls",
  },
};

export function opsInfraProbeStatusLabel(status: OpsInfraProbeStatus): string {
  if (status === "ok") return "OK";
  if (status === "warn") return "Warn";
  if (status === "error") return "Error";
  // Env not configured — not a failure (overall stays ok when all skipped).
  return "Not set";
}

export type BitcoinTlsVerifyPosture = {
  /** Status-list finding. Null when local dev should stay quiet. */
  finding: { id: string; title: string; detail: string } | null;
  /** True when an otherwise-ok host pill should become a warning. */
  elevatesHost: boolean;
  /** Muted snapshot suffix. Null when the finding already states the fact. */
  snapshotNote: string | null;
};

/**
 * Local `next dev` may set OPS_INFRA_TLS_INSECURE for a self-signed Start9 box.
 * Any other runtime still warns: probes are not checking the certificate.
 */
export function bitcoinTlsVerifyPosture(input: {
  tlsInsecure: boolean;
  /** `process.env.NODE_ENV` of this server. */
  nodeEnv: string | undefined;
}): BitcoinTlsVerifyPosture {
  if (!input.tlsInsecure) {
    return { finding: null, elevatesHost: false, snapshotNote: null };
  }
  if (input.nodeEnv === "development") {
    return {
      finding: null,
      elevatesHost: false,
      snapshotNote: "TLS verify off (local)",
    };
  }
  return {
    finding: {
      id: "tls-insecure",
      title: "TLS verify is off",
      detail:
        "Set OPS_INFRA_CA_PEM and clear OPS_INFRA_TLS_INSECURE. Probes are not checking the certificate.",
    },
    elevatesHost: true,
    snapshotNote: null,
  };
}

/**
 * Catalog importance — never health language.
 * “Critical/High/Medium” read as fail status next to the green OK dot.
 */
export function opsInfraPriorityLabel(
  priority: OpsInfraTargetPriority,
): string {
  if (priority === "critical") return "Core";
  if (priority === "high") return "Secondary";
  return "Optional";
}

/**
 * Worst status among non-skipped targets.
 * All skipped → ok (nothing configured to fail).
 */
export function deriveInfraOverallStatus(
  targets: readonly Pick<OpsInfraTargetResult, "status">[],
): OpsHealthStatus {
  let hasError = false;
  let hasWarn = false;
  let anyActive = false;
  for (const t of targets) {
    if (t.status === "skipped") continue;
    anyActive = true;
    if (t.status === "error") hasError = true;
    else if (t.status === "warn") hasWarn = true;
  }
  if (!anyActive) return "ok";
  if (hasError) return "error";
  if (hasWarn) return "warn";
  return "ok";
}

/** Cockpit / attention detail line from target outcomes. */
export function formatInfraOverallDetail(
  targets: readonly Pick<
    OpsInfraTargetResult,
    "id" | "label" | "status" | "latencyMs"
  >[],
): string {
  const active = targets.filter((t) => t.status !== "skipped");
  if (active.length === 0) {
    return "No payment infra targets configured";
  }

  const errors = active.filter((t) => t.status === "error");
  if (errors.length > 0) {
    const names = errors.map((t) => t.label).join(", ");
    return errors.length === 1
      ? `${names} unreachable`
      : `${errors.length} systems down · ${names}`;
  }

  const warns = active.filter((t) => t.status === "warn");
  if (warns.length > 0) {
    const names = warns.map((t) => t.label).join(", ");
    return warns.length === 1
      ? `${names} degraded`
      : `${warns.length} systems degraded · ${names}`;
  }

  const labels = active.map((t) => {
    if (t.latencyMs != null) return `${shortInfraLabel(t.id)} ${t.latencyMs}ms`;
    return shortInfraLabel(t.id);
  });
  return labels.join(" · ");
}

function shortInfraLabel(id: OpsInfraTargetId): string {
  if (id === "btcpay") return "BTCPay";
  if (id === "starttunnel") return "StartTunnel";
  return "Electrs";
}

/** Build a skipped target row (env not set). */
export function buildSkippedInfraTarget(
  id: OpsInfraTargetId,
  detail: string,
): OpsInfraTargetResult {
  const meta = OPS_INFRA_TARGET_META[id];
  return {
    id,
    label: meta.label,
    priority: meta.priority,
    kind: meta.kind,
    status: "skipped",
    displayHost: null,
    latencyMs: null,
    lastCheckedAt: null,
    detail,
  };
}

/**
 * Ensure probe bases have a scheme. Bare `host:port` is invalid for `new URL()`.
 */
export function normalizeProbeBaseUrl(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)) {
    return trimmed.replace(/\/$/, "");
  }
  return `https://${trimmed.replace(/\/$/, "")}`;
}

/** Block loopback / cloud-metadata hosts — env-driven probes must not hit them. */
export function isBlockedProbeHostname(hostname: string): boolean {
  const h = hostname
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "");
  if (!h) return true;
  if (
    h === "localhost" ||
    h === "0.0.0.0" ||
    h === "127.0.0.1" ||
    h === "::1" ||
    h === "metadata.google.internal" ||
    h === "metadata" ||
    h === "169.254.169.254"
  ) {
    return true;
  }
  // Link-local
  if (h.startsWith("169.254.")) return true;
  return false;
}

/**
 * Strip credentials and path noise for operator display.
 * Never returns userinfo from a URL.
 */
export function safeDisplayHostFromUrl(
  raw: string | null | undefined,
): string | null {
  const trimmed = raw?.trim();
  if (!trimmed) return null;
  try {
    const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const u = new URL(withScheme);
    const host = u.hostname;
    if (!host) return null;
    const port =
      u.port && u.port !== "443" && u.port !== "80" ? `:${u.port}` : "";
    return `${host}${port}`;
  } catch {
    // Bare host:port — strip anything that looks like userinfo
    const withoutUser = trimmed.includes("@")
      ? (trimmed.split("@").pop() ?? trimmed)
      : trimmed;
    const cleaned = withoutUser.replace(/^https?:\/\//i, "").split("/")[0];
    return cleaned?.trim() || null;
  }
}

export function safeDisplayHostPort(
  host: string | null | undefined,
  port: number | null | undefined,
): string | null {
  const h = host?.trim();
  if (!h) return null;
  // Reject userinfo-shaped hosts
  if (h.includes("@") || h.includes("/")) {
    return safeDisplayHostFromUrl(h);
  }
  if (port != null && Number.isFinite(port) && port > 0) {
    return `${h}:${port}`;
  }
  return h;
}

/** Map probe status to Cockpit OpsHealthStatus (skipped → ok). */
export function infraProbeStatusToOpsHealth(
  status: OpsInfraProbeStatus,
): OpsHealthStatus {
  if (status === "skipped" || status === "ok") return "ok";
  return status;
}

export function buildInfraHealthReport(input: {
  generatedAt: string;
  targets: readonly OpsInfraTargetResult[];
  tlsInsecure?: boolean;
  customCa?: boolean;
}): OpsInfraHealthReport {
  const targets = [...input.targets];
  const status = deriveInfraOverallStatus(targets);
  const detail = formatInfraOverallDetail(targets);
  const anyProbed = targets.some((t) => t.status !== "skipped");
  return {
    generatedAt: input.generatedAt,
    status,
    detail,
    targets,
    anyProbed,
    tlsInsecure: Boolean(input.tlsInsecure),
    customCa: Boolean(input.customCa),
  };
}

/** Redacted audit metadata from a probe report. */
export function infraHealthProbeAuditMetadata(
  report: OpsInfraHealthReport,
): Record<string, unknown> {
  return {
    status: report.status,
    anyProbed: report.anyProbed,
    tlsInsecure: report.tlsInsecure,
    customCa: report.customCa,
    targets: report.targets.map((t) => ({
      id: t.id,
      status: t.status,
      latencyMs: t.latencyMs,
    })),
  };
}

/**
 * Normalize a PEM from env (Vercel often stores newlines as `\n` literals).
 * Accepts only public certificate blocks — never private keys.
 */
export function normalizeOpsInfraCaPem(
  raw: string | null | undefined,
): string | null {
  if (!raw?.trim()) return null;
  let pem = raw.trim();
  // Unwrap accidental surrounding quotes
  if (
    (pem.startsWith('"') && pem.endsWith('"')) ||
    (pem.startsWith("'") && pem.endsWith("'"))
  ) {
    pem = pem.slice(1, -1).trim();
  }
  // Vercel / dotenv style escaped newlines
  if (pem.includes("\\n") && !pem.includes("\n")) {
    pem = pem.replace(/\\n/g, "\n");
  }
  if (!pem.includes("BEGIN CERTIFICATE")) return null;
  // Refuse private keys if someone pasted the wrong file
  if (/BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/i.test(pem)) return null;
  return pem.endsWith("\n") ? pem : `${pem}\n`;
}
