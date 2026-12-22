/**
 * Live probes for payment / Start9 infrastructure (BTCPay, StartTunnel, Electrs).
 * Trust: private CA via OPS_INFRA_CA_PEM is appended to Node root CAs (not replace-only).
 * Fail-soft: never throws out of the public builder. No secrets in results.
 */
import "server-only";

import http from "node:http";
import https from "node:https";
import net from "node:net";
import nodeTls from "node:tls";
import { URL } from "node:url";

import { getBtcpayBaseUrl } from "@/lib/billing/config";
import { logger } from "@/lib/logger";
import {
  buildInfraHealthReport,
  buildSkippedInfraTarget,
  isBlockedProbeHostname,
  normalizeOpsInfraCaPem,
  normalizeProbeBaseUrl,
  OPS_INFRA_TARGET_META,
  type OpsInfraHealthReport,
  type OpsInfraTargetResult,
  safeDisplayHostFromUrl,
  safeDisplayHostPort,
} from "@/lib/ops/infra-health-shared";

const PROBE_TIMEOUT_MS = 4_000;
const DEFAULT_ELECTRS_PORT = 50002;
/** Cap health-body parse so a huge response cannot pin the probe. */
const MAX_HEALTH_BODY_BYTES = 8_192;

type TlsProbeOpts = {
  /** Break-glass: skip all cert verification. */
  insecure: boolean;
  /** Start9 / private Electrum root CA PEM (public only). */
  caPem: string | null;
};

function flagEnabled(name: string, defaultValue = false): boolean {
  const value = process.env[name]?.trim().toLowerCase();
  if (!value) return defaultValue;
  return value === "true" || value === "1" || value === "yes";
}

function trimEnv(name: string): string | null {
  const value = process.env[name]?.trim();
  return value || null;
}

function isTlsInsecure(): boolean {
  return flagEnabled("OPS_INFRA_TLS_INSECURE", false);
}

function getOpsInfraCaPem(): string | null {
  return normalizeOpsInfraCaPem(process.env.OPS_INFRA_CA_PEM);
}

function isIpHostname(hostname: string): boolean {
  const h = hostname.trim().replace(/^\[|\]$/g, "");
  // IPv4
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(h)) return true;
  // IPv6 rough
  if (h.includes(":")) return true;
  return false;
}

/**
 * TLS options for HTTPS / Electrs probes.
 * - insecure → no verify
 * - caPem → trust private root; still verify chain
 * - IP hosts: skip hostname SAN check (Start9 certs often aren't issued for bare IPs)
 */
function buildTlsConnectOptions(
  hostname: string,
  probeTls: TlsProbeOpts,
): {
  rejectUnauthorized: boolean;
  ca?: string;
  servername?: string;
  checkServerIdentity?: () => undefined;
} {
  if (probeTls.insecure) {
    return { rejectUnauthorized: false };
  }
  const opts: {
    rejectUnauthorized: boolean;
    ca?: string;
    servername?: string;
    checkServerIdentity?: () => undefined;
  } = {
    rejectUnauthorized: true,
  };
  if (probeTls.caPem) {
    // Append private CA to Node defaults — `ca` alone replaces the trust store
    // and would break public LE hosts (e.g. pay.westara.io).
    opts.ca = [...nodeTls.rootCertificates, probeTls.caPem].join("\n");
  }
  if (isIpHostname(hostname)) {
    // Avoid DEP0123 + ALTNAME failures when probing by public IP
    opts.checkServerIdentity = () => undefined;
  } else {
    opts.servername = hostname;
  }
  return opts;
}

function parsePort(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const n = Number(raw);
  if (!Number.isFinite(n) || n < 1 || n > 65535) return fallback;
  return Math.trunc(n);
}

function hostFromProbeUrl(baseUrl: string): string | null {
  try {
    return new URL(baseUrl).hostname;
  } catch {
    return null;
  }
}

type HttpsProbeOk = {
  ok: true;
  statusCode: number;
  latencyMs: number;
  path: string;
  /** Optional truncated body for health JSON parse. */
  bodyText?: string;
};

type HttpsProbeFail = {
  ok: false;
  latencyMs: number;
  detail: string;
  statusCode: number | null;
  timedOut?: boolean;
  /** True when TLS handshake failed due to untrusted/self-signed cert. */
  certIssue?: boolean;
};

function isTlsCertError(err: unknown): boolean {
  const code =
    err && typeof err === "object" && "code" in err
      ? String((err as { code?: string }).code ?? "")
      : "";
  const message = err instanceof Error ? err.message : String(err ?? "");
  const lower = message.toLowerCase();
  return (
    code === "UNABLE_TO_VERIFY_LEAF_SIGNATURE" ||
    code === "CERT_HAS_EXPIRED" ||
    code === "DEPTH_ZERO_SELF_SIGNED_CERT" ||
    code === "SELF_SIGNED_CERT_IN_CHAIN" ||
    code === "ERR_TLS_CERT_ALTNAME_INVALID" ||
    lower.includes("self-signed") ||
    lower.includes("self signed") ||
    lower.includes("certificate")
  );
}

async function httpsProbe(
  baseUrl: string,
  path: string,
  method: "GET" | "HEAD",
  tls: TlsProbeOpts,
  options?: { captureBody?: boolean },
): Promise<HttpsProbeOk | HttpsProbeFail> {
  const started = Date.now();
  let url: URL;
  try {
    url = new URL(path, baseUrl.endsWith("/") ? baseUrl : `${baseUrl}/`);
  } catch {
    return {
      ok: false,
      latencyMs: 0,
      detail: "Invalid URL",
      statusCode: null,
    };
  }

  if (url.protocol !== "https:" && url.protocol !== "http:") {
    return {
      ok: false,
      latencyMs: 0,
      detail: "Only http(s) supported",
      statusCode: null,
    };
  }

  if (isBlockedProbeHostname(url.hostname)) {
    return {
      ok: false,
      latencyMs: 0,
      detail: "Host not allowed for probe",
      statusCode: null,
    };
  }

  const isHttps = url.protocol === "https:";
  const transport = isHttps ? https : http;
  const captureBody = Boolean(options?.captureBody) && method === "GET";
  const tlsOpts = isHttps
    ? buildTlsConnectOptions(url.hostname, tls)
    : { rejectUnauthorized: true };

  return new Promise((resolve) => {
    let settled = false;
    const finish = (result: HttpsProbeOk | HttpsProbeFail) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const req = transport.request(
      url,
      {
        method,
        timeout: PROBE_TIMEOUT_MS,
        ...tlsOpts,
        headers: {
          Accept: "application/json, text/plain, */*",
          "User-Agent": "WestaraOpsInfraHealth/1.0",
          Connection: "close",
        },
      },
      (res) => {
        const latencyMs = Date.now() - started;
        const statusCode = res.statusCode ?? 0;

        if (!captureBody) {
          res.resume();
          if (statusCode >= 200 && statusCode < 400) {
            finish({
              ok: true,
              statusCode,
              latencyMs,
              path: url.pathname + (url.search || ""),
            });
            return;
          }
          finish({
            ok: false,
            latencyMs,
            statusCode,
            detail: `HTTP ${statusCode}`,
          });
          return;
        }

        const chunks: Buffer[] = [];
        let total = 0;
        res.on("data", (chunk: Buffer | string) => {
          if (total >= MAX_HEALTH_BODY_BYTES) return;
          const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
          const room = MAX_HEALTH_BODY_BYTES - total;
          chunks.push(buf.subarray(0, room));
          total += Math.min(buf.length, room);
        });
        res.on("end", () => {
          const bodyText = Buffer.concat(chunks).toString("utf8");
          if (statusCode >= 200 && statusCode < 400) {
            finish({
              ok: true,
              statusCode,
              latencyMs,
              path: url.pathname + (url.search || ""),
              bodyText,
            });
            return;
          }
          finish({
            ok: false,
            latencyMs,
            statusCode,
            detail: `HTTP ${statusCode}`,
          });
        });
        res.on("error", () => {
          finish({
            ok: false,
            latencyMs: Date.now() - started,
            statusCode,
            detail: "Fetch failed",
          });
        });
      },
    );

    req.on("timeout", () => {
      req.destroy();
      finish({
        ok: false,
        latencyMs: Date.now() - started,
        statusCode: null,
        detail: `Timeout after ${PROBE_TIMEOUT_MS}ms`,
        timedOut: true,
      });
    });

    req.on("error", (err) => {
      const message = err instanceof Error ? err.message : "Request failed";
      const aborted =
        message.includes("timeout") || message.includes("Timeout");
      const certIssue = !aborted && isTlsCertError(err);
      finish({
        ok: false,
        latencyMs: Date.now() - started,
        statusCode: null,
        detail: aborted
          ? `Timeout after ${PROBE_TIMEOUT_MS}ms`
          : certIssue
            ? "TLS cert not trusted (set OPS_INFRA_CA_PEM to Start9 root CA, or OPS_INFRA_TLS_INSECURE=true)"
            : "Fetch failed",
        timedOut: aborted,
        certIssue,
      });
    });

    req.end();
  });
}

function parseBtcpayHealthSynchronized(
  bodyText: string | undefined,
): boolean | null {
  if (!bodyText?.trim()) return null;
  try {
    const parsed = JSON.parse(bodyText) as { synchronized?: unknown };
    if (typeof parsed.synchronized === "boolean") return parsed.synchronized;
    return null;
  } catch {
    return null;
  }
}

async function probeBtcpay(
  baseUrl: string,
  tls: TlsProbeOpts,
  checkedAt: string,
): Promise<OpsInfraTargetResult> {
  const meta = OPS_INFRA_TARGET_META.btcpay;
  const displayHost = safeDisplayHostFromUrl(baseUrl);

  const health = await httpsProbe(baseUrl, "/api/v1/health", "GET", tls, {
    captureBody: true,
  });
  if (health.ok) {
    const synchronized = parseBtcpayHealthSynchronized(health.bodyText);
    if (synchronized === false) {
      return {
        id: "btcpay",
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "warn",
        displayHost,
        latencyMs: health.latencyMs,
        lastCheckedAt: checkedAt,
        detail: `HTTPS ${health.statusCode} · /api/v1/health · not synchronized`,
      };
    }
    return {
      id: "btcpay",
      label: meta.label,
      priority: meta.priority,
      kind: meta.kind,
      status: "ok",
      displayHost,
      latencyMs: health.latencyMs,
      lastCheckedAt: checkedAt,
      detail:
        synchronized === true
          ? `HTTPS ${health.statusCode} · /api/v1/health · synchronized`
          : `HTTPS ${health.statusCode} · /api/v1/health`,
    };
  }

  // Do not cascade full timeouts (Cockpit worst-case was ~12s). One short fallback only.
  if (health.timedOut) {
    return {
      id: "btcpay",
      label: meta.label,
      priority: meta.priority,
      kind: meta.kind,
      status: "error",
      displayHost,
      latencyMs: health.latencyMs,
      lastCheckedAt: checkedAt,
      detail: health.detail,
    };
  }

  // Fallback once: some builds hide /api/v1/health — try root GET only.
  const getRoot = await httpsProbe(baseUrl, "/", "GET", tls);
  if (getRoot.ok) {
    return {
      id: "btcpay",
      label: meta.label,
      priority: meta.priority,
      kind: meta.kind,
      status: "ok",
      displayHost,
      latencyMs: getRoot.latencyMs,
      lastCheckedAt: checkedAt,
      detail: `HTTPS ${getRoot.statusCode} · / (health path unavailable)`,
    };
  }

  return {
    id: "btcpay",
    label: meta.label,
    priority: meta.priority,
    kind: meta.kind,
    status: "error",
    displayHost,
    latencyMs: getRoot.latencyMs || health.latencyMs,
    lastCheckedAt: checkedAt,
    detail:
      health.detail !== "Fetch failed"
        ? `Health: ${health.detail}`
        : getRoot.detail,
  };
}

async function probeHttpsTarget(
  id: "starttunnel",
  baseUrl: string,
  tls: TlsProbeOpts,
  checkedAt: string,
): Promise<OpsInfraTargetResult> {
  const meta = OPS_INFRA_TARGET_META[id];
  const displayHost = safeDisplayHostFromUrl(baseUrl);
  const result = await httpsProbe(baseUrl, "/", "GET", tls);

  if (result.ok) {
    return {
      id,
      label: meta.label,
      priority: meta.priority,
      kind: meta.kind,
      status: "ok",
      displayHost,
      latencyMs: result.latencyMs,
      lastCheckedAt: checkedAt,
      detail: `HTTPS ${result.statusCode} · /`,
    };
  }

  // 401/403 still means the host is up (auth wall).
  if (
    result.statusCode === 401 ||
    result.statusCode === 403 ||
    result.statusCode === 404
  ) {
    return {
      id,
      label: meta.label,
      priority: meta.priority,
      kind: meta.kind,
      status: "ok",
      displayHost,
      latencyMs: result.latencyMs,
      lastCheckedAt: checkedAt,
      detail: `HTTPS ${result.statusCode} · host reachable`,
    };
  }

  // Self-signed / untrusted cert: host is likely up; surface warn not hard error.
  if (result.certIssue && !tls.insecure) {
    return {
      id,
      label: meta.label,
      priority: meta.priority,
      kind: meta.kind,
      status: "warn",
      displayHost,
      latencyMs: result.latencyMs,
      lastCheckedAt: checkedAt,
      detail: result.detail,
    };
  }

  return {
    id,
    label: meta.label,
    priority: meta.priority,
    kind: meta.kind,
    status: "error",
    displayHost,
    latencyMs: result.latencyMs,
    lastCheckedAt: checkedAt,
    detail: result.detail,
  };
}

async function probeElectrsTls(
  host: string,
  port: number,
  tlsOpts: TlsProbeOpts,
  checkedAt: string,
): Promise<OpsInfraTargetResult> {
  const meta = OPS_INFRA_TARGET_META.electrs;
  const displayHost = safeDisplayHostPort(host, port);
  const started = Date.now();
  const connectTls = buildTlsConnectOptions(host, tlsOpts);

  return new Promise((resolve) => {
    let settled = false;
    const finish = (row: OpsInfraTargetResult) => {
      if (settled) return;
      settled = true;
      resolve(row);
    };

    const socket = nodeTls.connect(
      {
        host,
        port,
        timeout: PROBE_TIMEOUT_MS,
        ...connectTls,
      },
      () => {
        const latencyMs = Date.now() - started;
        socket.end();
        finish({
          id: "electrs",
          label: meta.label,
          priority: meta.priority,
          kind: meta.kind,
          status: "ok",
          displayHost,
          latencyMs,
          lastCheckedAt: checkedAt,
          detail: tlsOpts.caPem
            ? `TLS handshake ok · ${port} · private CA`
            : `TLS handshake ok · ${port}`,
        });
      },
    );

    socket.on("timeout", () => {
      socket.destroy();
      finish({
        id: "electrs",
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "error",
        displayHost,
        latencyMs: Date.now() - started,
        lastCheckedAt: checkedAt,
        detail: `Timeout after ${PROBE_TIMEOUT_MS}ms`,
      });
    });

    socket.on("error", (err) => {
      // Self-signed without CA / insecure → warn (host may be up).
      const certIssue = isTlsCertError(err);

      finish({
        id: "electrs",
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: certIssue && !tlsOpts.insecure ? "warn" : "error",
        displayHost,
        latencyMs: Date.now() - started,
        lastCheckedAt: checkedAt,
        detail: certIssue
          ? "TLS cert not trusted (set OPS_INFRA_CA_PEM to Start9 root CA, or OPS_INFRA_TLS_INSECURE=true)"
          : "TCP/TLS connect failed",
      });
    });
  });
}

/**
 * TCP-only fallback when TLS is not required (rare for Electrs SSL port).
 * Kept for hosts that listen plain TCP on the configured port.
 */
async function probeElectrsTcp(
  host: string,
  port: number,
  checkedAt: string,
): Promise<OpsInfraTargetResult> {
  const meta = OPS_INFRA_TARGET_META.electrs;
  const displayHost = safeDisplayHostPort(host, port);
  const started = Date.now();

  return new Promise((resolve) => {
    let settled = false;
    const finish = (row: OpsInfraTargetResult) => {
      if (settled) return;
      settled = true;
      resolve(row);
    };

    const socket = net.connect({ host, port }, () => {
      const latencyMs = Date.now() - started;
      socket.end();
      finish({
        id: "electrs",
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "ok",
        displayHost,
        latencyMs,
        lastCheckedAt: checkedAt,
        detail: `TCP connect ok · ${port}`,
      });
    });

    socket.setTimeout(PROBE_TIMEOUT_MS);
    socket.on("timeout", () => {
      socket.destroy();
      finish({
        id: "electrs",
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "error",
        displayHost,
        latencyMs: Date.now() - started,
        lastCheckedAt: checkedAt,
        detail: `Timeout after ${PROBE_TIMEOUT_MS}ms`,
      });
    });
    socket.on("error", () => {
      finish({
        id: "electrs",
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "error",
        displayHost,
        latencyMs: Date.now() - started,
        lastCheckedAt: checkedAt,
        detail: "TCP connect failed",
      });
    });
  });
}

function electrsUsePlainTcp(): boolean {
  // Default: TLS on Electrs SSL port. Opt into plain TCP only via env.
  return flagEnabled("OPS_INFRA_ELECTRS_PLAIN_TCP", false);
}

/**
 * Run all configured infrastructure probes in parallel.
 * Never throws — always returns a complete report.
 */
export async function runOpsInfraHealthProbes(): Promise<OpsInfraHealthReport> {
  const generatedAt = new Date().toISOString();
  const tlsInsecure = isTlsInsecure();
  const caPem = getOpsInfraCaPem();
  const tlsOpts: TlsProbeOpts = { insecure: tlsInsecure, caPem };

  try {
    const btcpayRaw = getBtcpayBaseUrl();
    const btcpayUrl = btcpayRaw ? normalizeProbeBaseUrl(btcpayRaw) : null;
    const starttunnelRaw = trimEnv("OPS_INFRA_STARTTUNNEL_URL");
    const starttunnelUrl = starttunnelRaw
      ? normalizeProbeBaseUrl(starttunnelRaw)
      : null;
    const electrsHost = trimEnv("OPS_INFRA_ELECTRS_HOST");
    const electrsPort = parsePort(
      trimEnv("OPS_INFRA_ELECTRS_PORT"),
      DEFAULT_ELECTRS_PORT,
    );

    const btcpayTask: Promise<OpsInfraTargetResult> = (() => {
      if (!btcpayRaw) {
        return Promise.resolve(
          buildSkippedInfraTarget("btcpay", "BTCPAY_URL not set"),
        );
      }
      if (!btcpayUrl) {
        return Promise.resolve({
          ...buildSkippedInfraTarget("btcpay", "Invalid BTCPAY_URL"),
          status: "error" as const,
          lastCheckedAt: generatedAt,
          detail: "Invalid BTCPAY_URL",
        });
      }
      const host = hostFromProbeUrl(btcpayUrl);
      if (host && isBlockedProbeHostname(host)) {
        return Promise.resolve({
          id: "btcpay" as const,
          label: OPS_INFRA_TARGET_META.btcpay.label,
          priority: OPS_INFRA_TARGET_META.btcpay.priority,
          kind: OPS_INFRA_TARGET_META.btcpay.kind,
          status: "error" as const,
          displayHost: safeDisplayHostFromUrl(btcpayUrl),
          latencyMs: null,
          lastCheckedAt: generatedAt,
          detail: "Host not allowed for probe",
        });
      }
      return probeBtcpay(btcpayUrl, tlsOpts, generatedAt);
    })();

    const starttunnelTask: Promise<OpsInfraTargetResult> = (() => {
      if (!starttunnelRaw) {
        return Promise.resolve(
          buildSkippedInfraTarget(
            "starttunnel",
            "OPS_INFRA_STARTTUNNEL_URL not set",
          ),
        );
      }
      if (!starttunnelUrl) {
        return Promise.resolve({
          id: "starttunnel" as const,
          label: OPS_INFRA_TARGET_META.starttunnel.label,
          priority: OPS_INFRA_TARGET_META.starttunnel.priority,
          kind: OPS_INFRA_TARGET_META.starttunnel.kind,
          status: "error" as const,
          displayHost: null,
          latencyMs: null,
          lastCheckedAt: generatedAt,
          detail: "Invalid OPS_INFRA_STARTTUNNEL_URL",
        });
      }
      return probeHttpsTarget(
        "starttunnel",
        starttunnelUrl,
        tlsOpts,
        generatedAt,
      );
    })();

    const electrsTask: Promise<OpsInfraTargetResult> = (() => {
      if (!electrsHost) {
        return Promise.resolve(
          buildSkippedInfraTarget("electrs", "Not used (Esplora)"),
        );
      }
      if (isBlockedProbeHostname(electrsHost)) {
        return Promise.resolve({
          id: "electrs" as const,
          label: OPS_INFRA_TARGET_META.electrs.label,
          priority: OPS_INFRA_TARGET_META.electrs.priority,
          kind: OPS_INFRA_TARGET_META.electrs.kind,
          status: "error" as const,
          displayHost: safeDisplayHostPort(electrsHost, electrsPort),
          latencyMs: null,
          lastCheckedAt: generatedAt,
          detail: "Host not allowed for probe",
        });
      }
      return electrsUsePlainTcp()
        ? probeElectrsTcp(electrsHost, electrsPort, generatedAt)
        : probeElectrsTls(electrsHost, electrsPort, tlsOpts, generatedAt);
    })();

    const tasks: Promise<OpsInfraTargetResult>[] = [
      btcpayTask,
      starttunnelTask,
      electrsTask,
    ];

    const settled = await Promise.allSettled(tasks);
    const targets: OpsInfraTargetResult[] = settled.map((result, index) => {
      if (result.status === "fulfilled") return result.value;
      const ids = ["btcpay", "starttunnel", "electrs"] as const;
      const id = ids[index] ?? "btcpay";
      const meta = OPS_INFRA_TARGET_META[id];
      logger.warn("ops.infra_health_probe.target_failed", {
        id,
        message:
          result.reason instanceof Error
            ? result.reason.message
            : "Unknown probe failure",
      });
      return {
        id,
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "error",
        displayHost: null,
        latencyMs: null,
        lastCheckedAt: generatedAt,
        detail: "Probe failed",
      };
    });

    // Stable catalog order
    const order = { btcpay: 0, starttunnel: 1, electrs: 2 } as const;
    targets.sort((a, b) => order[a.id] - order[b.id]);

    return buildInfraHealthReport({
      generatedAt,
      targets,
      tlsInsecure,
      customCa: Boolean(caPem),
    });
  } catch (err) {
    logger.error("ops.infra_health_probe.failed", {
      message: err instanceof Error ? err.message : "Unknown error",
    });
    // Surface error (not skipped) so Cockpit elevates when the runner itself fails.
    const fail = (
      id: "btcpay" | "starttunnel" | "electrs",
    ): OpsInfraTargetResult => {
      const meta = OPS_INFRA_TARGET_META[id];
      return {
        id,
        label: meta.label,
        priority: meta.priority,
        kind: meta.kind,
        status: "error",
        displayHost: null,
        latencyMs: null,
        lastCheckedAt: generatedAt,
        detail: "Probe runner failed",
      };
    };
    return buildInfraHealthReport({
      generatedAt,
      tlsInsecure,
      customCa: Boolean(caPem),
      targets: [fail("btcpay"), fail("starttunnel"), fail("electrs")],
    });
  }
}
