/** Client-safe result for Ops ZDR header probe — no secrets. */

export type OpsXaiZdrProbeResult = {
  ok: boolean;
  headerPresent: boolean | null;
  httpStatus: number | null;
  message: string | null;
};

export type XaiZdrProbeTone = "ok" | "warn" | "error";

export type XaiZdrProbePresentation = {
  tone: XaiZdrProbeTone;
  label: string;
  detail: string;
};

function withHttpStatus(detail: string, httpStatus: number | null): string {
  if (httpStatus == null) return detail;
  return `${detail} HTTP ${httpStatus}.`;
}

/** Operator copy for the live header probe. Never include the API key. */
export function presentXaiZdrProbe(
  result: OpsXaiZdrProbeResult,
): XaiZdrProbePresentation {
  if (result.ok && result.headerPresent === true) {
    return {
      tone: "ok",
      label: "ZDR on",
      detail: withHttpStatus(
        "x-zero-data-retention is true.",
        result.httpStatus,
      ),
    };
  }
  if (result.headerPresent === false) {
    return {
      tone: "error",
      label: "ZDR off",
      detail: withHttpStatus(
        "x-zero-data-retention is false. Zero data retention is off for the team that owns this key.",
        result.httpStatus,
      ),
    };
  }
  if (
    result.httpStatus != null &&
    result.httpStatus >= 200 &&
    result.httpStatus < 300
  ) {
    return {
      tone: "warn",
      label: "No header",
      detail: withHttpStatus(
        "x-zero-data-retention was not on this response. ZDR is on only when that header is true.",
        result.httpStatus,
      ),
    };
  }
  return {
    tone: "error",
    label: "Not checked",
    detail: result.message ?? "Could not read the ZDR header.",
  };
}
