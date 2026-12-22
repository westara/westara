/**
 * Ops Bitcoin XBT indexer check. Pure report — no fetch, no zpub, no balance.
 * A block height is not proof. The address lookup is the call a scan needs.
 */

export const XBT_INDEXER_PROBE_ADDRESS =
  "bc1qw508d6qejxtdg4y5r3zarvary0c5xw7kv8f3t4";

export type XbtIndexerHopOutcome =
  | "answered"
  | "tip_only"
  | "timeout"
  | "http"
  | "unreachable";

export type XbtIndexerHop = {
  host: string;
  outcome: XbtIndexerHopOutcome;
  /** Address-lookup time when the host returned a list. */
  latencyMs: number | null;
  tipHeight: number | null;
  httpStatus: number | null;
};

export type XbtIndexerProbe = {
  ok: boolean;
  /** Host that returned an address list. Null when none did. */
  answeringHost: string | null;
  hops: XbtIndexerHop[];
  generatedAt: string;
};

const HOP_OUTCOMES = new Set<XbtIndexerHopOutcome>([
  "answered",
  "tip_only",
  "timeout",
  "http",
  "unreachable",
]);

function hopHost(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  if (!host || host.length > 253 || /[\s/]/.test(host)) return null;
  return host;
}

export function parseXbtIndexerProbe(raw: unknown): XbtIndexerProbe | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as {
    ok?: unknown;
    answeringHost?: unknown;
    hops?: unknown;
    generatedAt?: unknown;
  };
  if (!Array.isArray(body.hops)) return null;
  const hops: XbtIndexerHop[] = [];
  for (const row of body.hops) {
    if (!row || typeof row !== "object") return null;
    const hop = row as {
      host?: unknown;
      outcome?: unknown;
      latencyMs?: unknown;
      tipHeight?: unknown;
      httpStatus?: unknown;
    };
    const host = hopHost(hop.host);
    if (!host || typeof hop.outcome !== "string") return null;
    if (!HOP_OUTCOMES.has(hop.outcome as XbtIndexerHopOutcome)) return null;
    hops.push({
      host,
      outcome: hop.outcome as XbtIndexerHopOutcome,
      latencyMs:
        typeof hop.latencyMs === "number" && Number.isFinite(hop.latencyMs)
          ? hop.latencyMs
          : null,
      tipHeight:
        typeof hop.tipHeight === "number" && Number.isFinite(hop.tipHeight)
          ? hop.tipHeight
          : null,
      httpStatus:
        typeof hop.httpStatus === "number" && Number.isInteger(hop.httpStatus)
          ? hop.httpStatus
          : null,
    });
  }
  const answering =
    typeof body.answeringHost === "string" ? hopHost(body.answeringHost) : null;
  return {
    ok: body.ok === true && answering != null,
    answeringHost: answering,
    hops,
    generatedAt: typeof body.generatedAt === "string" ? body.generatedAt : "",
  };
}

export function xbtIndexerHopLine(
  hop: XbtIndexerHop,
  locale: "en" | "de",
): string {
  const de = locale === "de";
  const ms =
    hop.latencyMs != null
      ? de
        ? `${hop.latencyMs} ms`
        : `${hop.latencyMs} ms`
      : null;
  switch (hop.outcome) {
    case "answered":
      return de
        ? `${hop.host} hat die Adressabfrage beantwortet${ms ? ` · ${ms}` : ""}`
        : `${hop.host} answered the address lookup${ms ? ` · ${ms}` : ""}`;
    case "tip_only":
      return de
        ? `${hop.host} nannte die Blockhöhe und schwieg bei der Adressabfrage · übersprungen`
        : `${hop.host} gave a block height, then did not answer an address lookup · skipped`;
    case "timeout":
      return de
        ? `${hop.host} hat nicht rechtzeitig geantwortet`
        : `${hop.host} did not answer in time`;
    case "http":
      return de
        ? `${hop.host} antwortete mit HTTP ${hop.httpStatus ?? "—"}`
        : `${hop.host} returned HTTP ${hop.httpStatus ?? "—"}`;
    default:
      return de
        ? `${hop.host} war nicht erreichbar`
        : `${hop.host} could not be reached`;
  }
}

export function xbtIndexerProbeSummary(
  probe: XbtIndexerProbe,
  locale: "en" | "de",
): string {
  const de = locale === "de";
  if (probe.ok && probe.answeringHost) {
    return de
      ? `${probe.answeringHost} beantwortet eine Adressabfrage. Ein zpub-Abgleich kann einen Bestand buchen.`
      : `${probe.answeringHost} answers an address lookup. A zpub sync can book a balance.`;
  }
  const tipOnly = probe.hops.some((hop) => hop.outcome === "tip_only");
  if (tipOnly && probe.hops.every((hop) => hop.outcome !== "answered")) {
    return de
      ? "Kein Bitcoin-XBT-Host hat eine Adressabfrage beantwortet. Die Blockhöhe allein bucht keinen Bestand."
      : "No Bitcoin XBT host answered an address lookup. A block height alone does not book a balance.";
  }
  return de
    ? "Kein Bitcoin-XBT-Host hat geantwortet. Ein zpub-Abgleich kann keinen Bestand buchen."
    : "No Bitcoin XBT host answered. A zpub sync cannot book a balance.";
}
