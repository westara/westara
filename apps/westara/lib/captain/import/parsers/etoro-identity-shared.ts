/** Shared eToro skip buckets + `etoro:` identity. Used by CSV and native connect. */

export type EtoroSkipReason = "cfd" | "leverage" | "copy" | "unmapped";

export type EtoroSkipCounts = Record<EtoroSkipReason, number>;

export function emptyEtoroSkipCounts(): EtoroSkipCounts {
  return { cfd: 0, leverage: 0, copy: 0, unmapped: 0 };
}

export const ETORO_EXTERNAL_REF_PREFIX = "etoro:";

export function isEtoroImportExternalRef(
  value: string | null | undefined,
): boolean {
  const raw = value?.trim() ?? "";
  return raw.startsWith(ETORO_EXTERNAL_REF_PREFIX);
}

export function etoroImportIdentity(input: {
  kind: "pos" | "div" | "cash";
  id: string;
  leg?: "open" | "close";
  date?: string;
  cashKind?: "deposit" | "withdrawal";
  amountMinor?: number;
}): string {
  const id = input.id.trim();
  if (input.kind === "pos") {
    const leg = input.leg ?? "close";
    return `etoro:pos:${id}:${leg}`;
  }
  if (input.kind === "div") {
    const date = input.date?.trim();
    return date ? `etoro:div:${id}:${date}` : `etoro:div:${id}`;
  }
  const cashKind = input.cashKind ?? "deposit";
  const date = input.date?.trim() || "unknown";
  const amount = Number.isFinite(input.amountMinor)
    ? String(input.amountMinor)
    : "0";
  return `etoro:cash:${cashKind}:${date}:${amount}`;
}
