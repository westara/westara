import "server-only";

/**
 * Esplora tip probe. Leaf so Ops runtime settings can call it without
 * importing the Esplora client (that client reads platform policy).
 */

const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;

async function readCappedText(res: Response): Promise<string> {
  const declared = Number(res.headers.get("content-length"));
  if (Number.isFinite(declared) && declared > MAX_RESPONSE_BYTES) {
    await res.body?.cancel();
    throw new Error("ESPLORA_RESPONSE_TOO_LARGE");
  }
  if (!res.body) return "";
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_RESPONSE_BYTES) {
      await reader.cancel();
      throw new Error("ESPLORA_RESPONSE_TOO_LARGE");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Probe Esplora tip height (used by Ops save + platform health).
 * HTTPS base only — no credentials.
 */
export type EsploraTipProbe =
  | { ok: true; tipHeight: number; tipTime: string | null }
  | { ok: false; message: string };

/**
 * Latest block from `GET /blocks` (height + unix timestamp).
 * Null when the body is not a block list.
 */
export function parseEsploraBlocksTip(
  payload: unknown,
): { tipHeight: number; tipTime: string | null } | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;
  const head = payload[0];
  if (!head || typeof head !== "object") return null;
  const row = head as { height?: unknown; timestamp?: unknown };
  const height =
    typeof row.height === "number"
      ? row.height
      : typeof row.height === "string"
        ? Number(row.height)
        : Number.NaN;
  if (!Number.isFinite(height)) return null;
  const ts =
    typeof row.timestamp === "number"
      ? row.timestamp
      : typeof row.timestamp === "string"
        ? Number(row.timestamp)
        : Number.NaN;
  const tipTime =
    Number.isFinite(ts) && ts > 0
      ? new Date(ts > 10_000_000_000 ? ts : ts * 1000).toISOString()
      : null;
  return { tipHeight: height, tipTime };
}

export async function probeEsploraTipHeight(
  baseUrl: string,
  timeoutMs = 6_000,
): Promise<EsploraTipProbe> {
  const base = baseUrl.replace(/\/+$/, "");
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/blocks/tip/height`, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: controller.signal,
      cache: "no-store",
      redirect: "manual",
    });
    if (res.status >= 300 && res.status < 400) {
      await res.body?.cancel();
      return { ok: false, message: "Indexer redirected the tip probe" };
    }
    if (!res.ok) {
      return {
        ok: false,
        message: `Indexer returned HTTP ${res.status} on tip probe`,
      };
    }
    try {
      const blocksRes = await fetch(`${base}/blocks`, {
        method: "GET",
        headers: { Accept: "application/json" },
        signal: controller.signal,
        cache: "no-store",
        redirect: "manual",
      });
      if (blocksRes.ok && blocksRes.status < 300) {
        const parsed = parseEsploraBlocksTip(
          JSON.parse(await readCappedText(blocksRes)) as unknown,
        );
        if (parsed) {
          await res.body?.cancel();
          return { ok: true, ...parsed };
        }
      } else {
        await blocksRes.body?.cancel();
      }
    } catch {
      // Height already answered. Time is optional.
    }
    const tip = JSON.parse(await readCappedText(res)) as unknown;
    const n =
      typeof tip === "number"
        ? tip
        : typeof tip === "string"
          ? Number(tip)
          : Number.NaN;
    if (!Number.isFinite(n)) {
      return { ok: false, message: "Indexer tip response was not a number" };
    }
    return { ok: true, tipHeight: n, tipTime: null };
  } catch (err) {
    const aborted =
      err instanceof Error &&
      (err.name === "AbortError" || /aborted/i.test(err.message));
    return {
      ok: false,
      message: aborted
        ? "Indexer tip probe timed out"
        : "Indexer tip probe failed (network or unreachable host)",
    };
  } finally {
    clearTimeout(timer);
  }
}
