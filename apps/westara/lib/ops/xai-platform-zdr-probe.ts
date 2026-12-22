import "server-only";

import type { OpsXaiZdrProbeResult } from "@/lib/ops/xai-platform-zdr-probe-shared";

const INFERENCE_API_BASE = "https://api.x.ai";
const PROBE_TIMEOUT_MS = 8_000;

function parseZeroDataRetentionHeader(res: Response): boolean | null {
  const raw = res.headers.get("x-zero-data-retention");
  if (raw == null) return null;
  const normalized = raw.trim().toLowerCase();
  if (normalized === "true") return true;
  if (normalized === "false") return false;
  return null;
}

/**
 * Minimal inference call to detect `x-zero-data-retention` on the platform key.
 * Never log or return the API key.
 */
export async function probeXaiZeroDataRetentionHeader(
  apiKey: string,
): Promise<OpsXaiZdrProbeResult> {
  const key = apiKey.trim();
  if (!key) {
    return {
      ok: false,
      headerPresent: null,
      httpStatus: null,
      message: "Platform inference key not configured",
    };
  }

  try {
    const res = await fetch(`${INFERENCE_API_BASE}/v1/models`, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${key}`,
        Accept: "application/json",
      },
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
      cache: "no-store",
    });

    const headerPresent = parseZeroDataRetentionHeader(res);
    const httpOk = res.status >= 200 && res.status < 300;

    if (!httpOk) {
      const authRejected = res.status === 401 || res.status === 403;
      return {
        ok: false,
        headerPresent: null,
        httpStatus: res.status,
        message: authRejected
          ? "Key rejected"
          : `Inference API returned ${res.status}`,
      };
    }

    if (headerPresent !== true) {
      return {
        ok: false,
        headerPresent,
        httpStatus: res.status,
        message:
          headerPresent === false
            ? "x-zero-data-retention is false"
            : "x-zero-data-retention was not on this response",
      };
    }

    return {
      ok: true,
      headerPresent: true,
      httpStatus: res.status,
      message: null,
    };
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Could not reach xAI inference API";
    return {
      ok: false,
      headerPresent: null,
      httpStatus: null,
      message,
    };
  }
}
