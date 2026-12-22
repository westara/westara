/**
 * Pure parsers for eToro public-API payloads. No fetch, no secrets.
 */

export type EtoroInstrumentMeta = {
  instrumentId: number;
  symbol?: string;
  displayName?: string;
  name?: string;
  isin?: string;
  instrumentType?: string;
  assetType?: string;
};

export function etoroIsoDateOnly(
  raw: string | Date | null | undefined,
): string | null {
  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString().slice(0, 10);
  }
  if (typeof raw !== "string") return null;
  const iso = raw.trim().slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : null;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

export function parseEtoroInstrumentTypes(
  payload: unknown,
): Map<number, string> {
  const out = new Map<number, string>();
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.instrumentTypes)
      ? root.instrumentTypes
      : [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const id = Number(row.instrumentTypeID ?? row.instrumentTypeId);
    const name = String(
      row.instrumentTypeDescription ?? row.instrumentType ?? "",
    ).trim();
    if (Number.isFinite(id) && id > 0 && name) out.set(id, name);
  }
  return out;
}

export function parseEtoroInstrumentDisplay(
  payload: unknown,
  typeNames: Map<number, string> = new Map(),
): Map<number, EtoroInstrumentMeta> {
  const out = new Map<number, EtoroInstrumentMeta>();
  const root = asRecord(payload);
  const list = Array.isArray(payload)
    ? payload
    : Array.isArray(root?.instrumentDisplayDatas)
      ? root.instrumentDisplayDatas
      : Array.isArray(root?.items)
        ? root.items
        : [];
  for (const item of list) {
    const row = asRecord(item);
    if (!row) continue;
    const id = Number(
      row.instrumentID ?? row.instrumentId ?? row.internalInstrumentId,
    );
    if (!Number.isFinite(id) || id <= 0) continue;
    const typeId = Number(row.instrumentTypeID ?? row.instrumentTypeId);
    const typeName =
      (Number.isFinite(typeId) ? typeNames.get(typeId) : undefined) ??
      (typeof row.instrumentType === "string"
        ? row.instrumentType
        : undefined) ??
      (typeof row.internalAssetClassName === "string"
        ? row.internalAssetClassName
        : undefined);
    const symbol = String(
      row.symbolFull ?? row.internalSymbolFull ?? row.symbol ?? "",
    ).trim();
    const name = String(
      row.instrumentDisplayName ?? row.displayname ?? row.name ?? symbol,
    ).trim();
    const isin = String(row.isin ?? "").trim();
    out.set(id, {
      instrumentId: id,
      symbol: symbol || undefined,
      displayName: name || undefined,
      name: name || undefined,
      isin: isin || undefined,
      instrumentType: typeName,
      assetType: typeName,
    });
  }
  return out;
}
