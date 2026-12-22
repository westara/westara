/**
 * Server: resolve public legal identity + probe marketing legal pages.
 * Metadata only — no secrets, no tenant data.
 */
import "server-only";

import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  marketingLegalHrefs,
  resolveMarketingLegalBaseOrigin,
} from "@captain/marketing-shared";

import { getResolvedLegalOperator } from "@/lib/ops/legal-operator-store";
import {
  buildLegalPostureReport,
  imprintHtmlHasProviderSignal,
  type OpsLegalPagePath,
  type OpsLegalPageProbe,
  type OpsLegalPostureReport,
  privacyHtmlHasSignal,
  termsHtmlHasSignal,
} from "@/lib/ops/legal-posture-shared";

const PROBE_TIMEOUT_MS = 4_000;

export function resolveLegalMarketingOrigin(): string {
  return resolveMarketingLegalBaseOrigin({
    marketingSiteUrl: process.env.MARKETING_SITE_URL,
    publicMarketingSiteUrl: process.env.NEXT_PUBLIC_MARKETING_SITE_URL,
    productPublicOrigin:
      process.env.NEXTAUTH_URL?.trim() || process.env.AUTH_URL?.trim() || "",
    nodeEnv: process.env.NODE_ENV,
  });
}

function signalForPath(path: OpsLegalPagePath, html: string): boolean {
  if (path === "/imprint") return imprintHtmlHasProviderSignal(html);
  if (path === "/privacy") return privacyHtmlHasSignal(html);
  return termsHtmlHasSignal(html);
}

async function probeLegalPage(
  origin: string,
  path: OpsLegalPagePath,
): Promise<OpsLegalPageProbe> {
  const url = `${origin.replace(/\/$/, "")}${path}`;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), PROBE_TIMEOUT_MS);

  try {
    const res = await fetch(url, {
      method: "GET",
      redirect: "follow",
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "WestaraOpsLegalPosture/1.0",
      },
      cache: "no-store",
    });
    const statusCode = res.status;
    const okHttp = res.ok;
    let body = "";
    try {
      body = await res.text();
    } catch {
      body = "";
    }
    // Cap parse work
    const snippet = body.slice(0, 120_000);
    const hasExpectedSignal = okHttp && signalForPath(path, snippet);
    const ok = okHttp && hasExpectedSignal;
    return {
      path,
      url,
      ok,
      statusCode,
      hasExpectedSignal,
      detail: ok
        ? `${statusCode} · content signal ok`
        : okHttp
          ? `${statusCode} · missing expected legal signal`
          : statusCode
            ? `HTTP ${statusCode}`
            : "Request failed",
    };
  } catch (err) {
    const aborted =
      err instanceof Error &&
      (err.name === "AbortError" || err.message.includes("abort"));
    return {
      path,
      url,
      ok: false,
      statusCode: null,
      hasExpectedSignal: false,
      detail: aborted ? `Timeout after ${PROBE_TIMEOUT_MS}ms` : "Fetch failed",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function probePublicLegalPages(
  marketingOrigin: string,
): Promise<OpsLegalPageProbe[]> {
  const paths: OpsLegalPagePath[] = ["/imprint", "/privacy", "/terms"];
  return Promise.all(
    paths.map((path) => probeLegalPage(marketingOrigin, path)),
  );
}

/**
 * Full legal posture for Ops Platform + cockpit attention.
 * Safe to call from platform-health (parallel probes ~4s cap).
 */
export async function buildOpsLegalPostureReport(): Promise<OpsLegalPostureReport> {
  const generatedAt = new Date().toISOString();
  const resolved = await getResolvedLegalOperator();
  const marketingOrigin = resolveLegalMarketingOrigin();
  const links = marketingLegalHrefs(marketingOrigin);
  const probes = await probePublicLegalPages(marketingOrigin);

  return buildLegalPostureReport({
    generatedAt,
    operator: resolved.operator,
    source: resolved.source,
    marketingOrigin,
    links,
    probes,
  });
}

/** Unit-test helper: identity without network. */
export function buildOpsLegalPostureReportOffline(): OpsLegalPostureReport {
  const generatedAt = new Date().toISOString();
  const marketingOrigin = resolveLegalMarketingOrigin();
  const links = marketingLegalHrefs(marketingOrigin);
  return buildLegalPostureReport({
    generatedAt,
    operator: DEFAULT_MARKETING_LEGAL_OPERATOR,
    source: "defaults",
    marketingOrigin,
    links,
    probes: [],
  });
}

/** Expose default for docs/tests. */
export { DEFAULT_MARKETING_LEGAL_OPERATOR };
