/**
 * Pure connection card state. No DB and no vendor calls.
 */

import {
  CONNECTION_PROVIDERS,
  type ConnectionAvailability,
  type ConnectionProviderId,
  connectionProviderById,
  isConnectionProviderId,
} from "@/lib/captain/connections/connection-provider-registry-shared";

export const CONNECTION_RECONSENT_WARN_DAYS = 14;

/** Fixed clock for dev fixtures and screenshots. */
export const CONNECTION_PREVIEW_NOW = "2026-10-04T12:00:00.000Z";

const DAY_MS = 86_400_000;

export const CONNECTION_PREVIEW_STEPS = [
  "about",
  "consent",
  "success",
  "error",
  "reconsent",
] as const;

export type ConnectionPreviewStep = (typeof CONNECTION_PREVIEW_STEPS)[number];

export const CONNECTION_PREVIEW_FIXTURES = [
  "idle",
  "connected",
  "error",
  "reconsent",
  "gallery",
] as const;

export type ConnectionPreviewFixture =
  (typeof CONNECTION_PREVIEW_FIXTURES)[number];

export type ConnectionCardAction =
  | "connect"
  | "connected"
  | "coming"
  | "unavailable"
  | "error"
  | "import";

export type ConnectionSnapshot = {
  connected: boolean;
  accountCount: number;
  lastSyncedAt: string | null;
  errorCount: number;
  reconsentDueAt: string | null;
  consentExpired: boolean;
};

export type ConnectionStatusPart =
  | { kind: "lastSync"; at: string }
  | { kind: "accounts"; count: number }
  | { kind: "errors"; count: number }
  | { kind: "reconsent"; days: number };

export type ConnectionAisStatusRow = {
  id: string;
  provider?: string | null;
  status: string;
  accountId?: string | null;
  lastSyncedAt?: string | null;
  accessExpiresAt?: string | null;
  lastError?: string | null;
  disconnectScheduledAt?: string | null;
};

export type ConnectionBrokerStatusRow = {
  id: string;
  accountId?: string | null;
  status?: string | null;
  lastSyncedAt?: string | null;
  lastError?: string | null;
  cashShell?: boolean;
};

export type ConnectionCatalogEntry = {
  id: ConnectionProviderId;
  availability: ConnectionAvailability;
  connectOffered: boolean;
  action: ConnectionCardAction;
  snapshot: ConnectionSnapshot;
  /** AIS connection ids, or broker account ids. Empty when nothing to manage. */
  targetIds: readonly string[];
};

export type ConnectionCatalogInput = {
  finapi: {
    entitled: boolean;
    connectProviders: readonly string[];
    rows: readonly ConnectionAisStatusRow[];
  };
  banksapi: {
    rows: readonly ConnectionAisStatusRow[];
  };
  etoro: {
    connectOffered: boolean;
    rows: readonly ConnectionBrokerStatusRow[];
    /** The list rejected. The card must not look like an empty depot. */
    listFailed?: boolean;
  };
  ibkr: {
    rows: readonly ConnectionBrokerStatusRow[];
    /** Flex token sheet. CSV import stays available when this is off. */
    connectOffered?: boolean;
    listFailed?: boolean;
  };
};

const AIS_LIVE = new Set(["linked", "expired", "error"]);

export function emptyConnectionSnapshot(): ConnectionSnapshot {
  return {
    connected: false,
    accountCount: 0,
    lastSyncedAt: null,
    errorCount: 0,
    reconsentDueAt: null,
    consentExpired: false,
  };
}

function timeMs(iso: string | null | undefined): number | null {
  if (!iso) return null;
  const value = new Date(iso).getTime();
  return Number.isNaN(value) ? null : value;
}

export function reconsentDaysRemaining(
  dueAt: string | null | undefined,
  now: Date,
): number | null {
  const due = timeMs(dueAt);
  if (due == null) return null;
  const ms = due - now.getTime();
  if (ms < 0) return Math.min(-1, Math.ceil(ms / DAY_MS));
  return Math.ceil(ms / DAY_MS);
}

export function resolveConnectionCardAction(input: {
  availability: ConnectionAvailability;
  connected: boolean;
  connectOffered: boolean;
  errorCount?: number;
  /** Shipped file import, used when a live session is not offered. */
  fileImport?: boolean;
  /** No live API. The card must not say soon. */
  liveLinkClosed?: boolean;
}): ConnectionCardAction {
  if (input.connected && (input.errorCount ?? 0) > 0) return "error";
  if (input.connected) return "connected";
  if (input.connectOffered) return "connect";
  if (input.fileImport) return "import";
  if (input.liveLinkClosed) return "unavailable";
  if (input.availability === "coming") return "coming";
  if (!input.connectOffered) return "unavailable";
  return "connect";
}

export function connectionStatusParts(
  snapshot: ConnectionSnapshot,
  now: Date,
  warnDays = CONNECTION_RECONSENT_WARN_DAYS,
): ConnectionStatusPart[] {
  if (!snapshot.connected) return [];
  const parts: ConnectionStatusPart[] = [];
  if (timeMs(snapshot.lastSyncedAt) != null && snapshot.lastSyncedAt) {
    parts.push({ kind: "lastSync", at: snapshot.lastSyncedAt });
  }
  if (snapshot.accountCount > 0) {
    parts.push({ kind: "accounts", count: snapshot.accountCount });
  }
  if (snapshot.errorCount > 0) {
    parts.push({ kind: "errors", count: snapshot.errorCount });
  }
  let days = reconsentDaysRemaining(snapshot.reconsentDueAt, now);
  if (snapshot.consentExpired && (days == null || days > 0)) days = -1;
  if (days != null && days <= warnDays) {
    parts.push({ kind: "reconsent", days });
  }
  return parts;
}

export function connectionFlowStepForSnapshot(
  snapshot: ConnectionSnapshot,
  parts: readonly ConnectionStatusPart[],
): "success" | "error" | "reconsent" {
  if (snapshot.errorCount > 0) return "error";
  if (parts.some((part) => part.kind === "reconsent")) return "reconsent";
  return "success";
}

function latestIso(
  values: readonly (string | null | undefined)[],
): string | null {
  let best: { iso: string; ms: number } | null = null;
  for (const iso of values) {
    const ms = timeMs(iso);
    if (ms == null || !iso) continue;
    if (!best || ms > best.ms) best = { iso, ms };
  }
  return best?.iso ?? null;
}

function earliestIso(
  values: readonly (string | null | undefined)[],
): string | null {
  let best: { iso: string; ms: number } | null = null;
  for (const iso of values) {
    const ms = timeMs(iso);
    if (ms == null || !iso) continue;
    if (!best || ms < best.ms) best = { iso, ms };
  }
  return best?.iso ?? null;
}

export function snapshotFromAisRows(
  rows: readonly ConnectionAisStatusRow[],
  provider: string,
): { snapshot: ConnectionSnapshot; targetIds: string[] } {
  const live = rows.filter(
    (row) =>
      row.provider === provider &&
      AIS_LIVE.has(row.status) &&
      !row.disconnectScheduledAt,
  );
  if (live.length === 0) {
    return { snapshot: emptyConnectionSnapshot(), targetIds: [] };
  }
  return {
    snapshot: {
      connected: true,
      accountCount: live.length,
      lastSyncedAt: latestIso(live.map((row) => row.lastSyncedAt)),
      errorCount: live.filter((row) => row.status === "error").length,
      reconsentDueAt: earliestIso(live.map((row) => row.accessExpiresAt)),
      consentExpired: live.some((row) => row.status === "expired"),
    },
    targetIds: live.map((row) => row.id),
  };
}

export function snapshotFromBrokerRows(
  rows: readonly ConnectionBrokerStatusRow[],
): { snapshot: ConnectionSnapshot; targetIds: string[] } {
  const live = rows.filter(
    (row) => row.status != null && row.status !== "disconnected",
  );
  if (live.length === 0) {
    return { snapshot: emptyConnectionSnapshot(), targetIds: [] };
  }
  const accountIds = [
    ...new Set(
      live
        .map((row) => row.accountId?.trim() || row.id)
        .filter((id) => id.length > 0),
    ),
  ];
  return {
    snapshot: {
      connected: true,
      accountCount: accountIds.length,
      lastSyncedAt: latestIso(live.map((row) => row.lastSyncedAt)),
      errorCount: live.filter((row) => row.status === "error").length,
      reconsentDueAt: null,
      consentExpired: false,
    },
    targetIds: accountIds,
  };
}

function failedListView(): {
  snapshot: ConnectionSnapshot;
  targetIds: string[];
} {
  return {
    snapshot: {
      ...emptyConnectionSnapshot(),
      connected: true,
      errorCount: 1,
    },
    targetIds: [],
  };
}

function entryFor(
  id: ConnectionProviderId,
  connectOffered: boolean,
  viewed: { snapshot: ConnectionSnapshot; targetIds: string[] },
  hints?: {
    fileImport?: boolean;
    liveLinkClosed?: boolean;
  },
): ConnectionCatalogEntry {
  const definition = connectionProviderById(id);
  const availability = definition?.availability ?? "coming";
  return {
    id,
    availability,
    connectOffered,
    action: resolveConnectionCardAction({
      availability,
      connected: viewed.snapshot.connected,
      connectOffered,
      errorCount: viewed.snapshot.errorCount,
      fileImport: hints?.fileImport,
      liveLinkClosed: hints?.liveLinkClosed,
    }),
    snapshot: viewed.snapshot,
    targetIds: viewed.targetIds,
  };
}

export function buildConnectionCatalog(
  input: ConnectionCatalogInput,
): ConnectionCatalogEntry[] {
  const finapiOffered =
    input.finapi.entitled && input.finapi.connectProviders.includes("finapi");
  return [
    entryFor(
      "finapi",
      finapiOffered,
      snapshotFromAisRows(input.finapi.rows, "finapi"),
    ),
    entryFor(
      "banksapi",
      false,
      snapshotFromAisRows(input.banksapi.rows, "banksapi"),
    ),
    entryFor(
      "etoro",
      input.etoro.connectOffered,
      input.etoro.listFailed
        ? failedListView()
        : snapshotFromBrokerRows(input.etoro.rows),
    ),
    entryFor(
      "ibkr",
      input.ibkr.connectOffered === true,
      input.ibkr.listFailed
        ? failedListView()
        : snapshotFromBrokerRows(input.ibkr.rows),
      { fileImport: true },
    ),
    // CSV is the shipped path. The live link stays closed, so the button
    // is "not available" rather than a soon label.
    entryFor(
      "robinhood",
      false,
      {
        snapshot: emptyConnectionSnapshot(),
        targetIds: [],
      },
      { liveLinkClosed: true },
    ),
  ];
}

export function fallbackConnectionCatalog(input: {
  entitled: boolean;
  connectProviders: readonly string[];
  aisRows: readonly ConnectionAisStatusRow[];
}): ConnectionCatalogEntry[] {
  return buildConnectionCatalog({
    finapi: {
      entitled: input.entitled,
      connectProviders: input.connectProviders,
      rows: input.aisRows,
    },
    banksapi: { rows: input.aisRows },
    etoro: { connectOffered: false, rows: [] },
    ibkr: { rows: [] },
  });
}

function isPreviewStep(value: string): value is ConnectionPreviewStep {
  return (CONNECTION_PREVIEW_STEPS as readonly string[]).includes(value);
}

function isPreviewFixture(value: string): value is ConnectionPreviewFixture {
  return (CONNECTION_PREVIEW_FIXTURES as readonly string[]).includes(value);
}

export function parseConnectionPreview(params: {
  get(name: string): string | null;
}): { id: ConnectionProviderId; step: ConnectionPreviewStep } | null {
  const raw = params.get("connectionPreview")?.trim() ?? "";
  const sep = raw.indexOf(":");
  if (sep <= 0) return null;
  const id = raw.slice(0, sep);
  const step = raw.slice(sep + 1);
  if (!isConnectionProviderId(id) || !isPreviewStep(step)) return null;
  return { id, step };
}

export function parseConnectionFixture(params: {
  get(name: string): string | null;
}): ConnectionPreviewFixture | null {
  const raw = params.get("connectionFixture")?.trim() ?? "";
  return isPreviewFixture(raw) ? raw : null;
}

export function connectionPreviewSnapshot(
  fixture: ConnectionPreviewFixture,
): ConnectionSnapshot {
  if (fixture === "idle" || fixture === "gallery")
    return emptyConnectionSnapshot();
  if (fixture === "connected") {
    return {
      connected: true,
      accountCount: 2,
      lastSyncedAt: "2026-10-04T09:30:00.000Z",
      errorCount: 0,
      reconsentDueAt: null,
      consentExpired: false,
    };
  }
  if (fixture === "error") {
    return {
      connected: true,
      accountCount: 1,
      lastSyncedAt: "2026-10-03T09:30:00.000Z",
      errorCount: 1,
      reconsentDueAt: null,
      consentExpired: false,
    };
  }
  return {
    connected: true,
    accountCount: 2,
    lastSyncedAt: "2026-09-01T09:30:00.000Z",
    errorCount: 0,
    reconsentDueAt: "2026-10-10T12:00:00.000Z",
    consentExpired: false,
  };
}

/**
 * One screen of the states captains actually see.
 * Synthetic only. Does not start a session.
 */
export function applyConnectionStateGallery(
  entries: readonly ConnectionCatalogEntry[],
): ConnectionCatalogEntry[] {
  const connected = connectionPreviewSnapshot("connected");
  const errored = connectionPreviewSnapshot("error");
  const idle = emptyConnectionSnapshot();
  return entries.map((entry) => {
    if (entry.id === "finapi") {
      return {
        ...entry,
        action: "connected" as const,
        connectOffered: true,
        snapshot: connected,
        targetIds: [],
      };
    }
    if (entry.id === "banksapi") {
      return {
        ...entry,
        action: "coming" as const,
        snapshot: idle,
        targetIds: [],
      };
    }
    if (entry.id === "etoro") {
      return {
        ...entry,
        action: "connect" as const,
        connectOffered: true,
        snapshot: idle,
        targetIds: [],
      };
    }
    if (entry.id === "ibkr") {
      return {
        ...entry,
        action: "import" as const,
        connectOffered: false,
        snapshot: idle,
        targetIds: [],
      };
    }
    return {
      ...entry,
      action: "error" as const,
      snapshot: errored,
      targetIds: [],
    };
  });
}

/** Dev overlay. Synthetic ids only. eToro never grows a PSD2 re-consent date. */
export function applyConnectionFixture(
  entries: readonly ConnectionCatalogEntry[],
  fixture: ConnectionPreviewFixture,
): ConnectionCatalogEntry[] {
  if (fixture === "gallery") return applyConnectionStateGallery(entries);
  const base = connectionPreviewSnapshot(fixture);
  return entries.map((entry) => {
    if (entry.id !== "finapi" && entry.id !== "etoro") return entry;
    const definition = connectionProviderById(entry.id);
    if (!definition) return entry;
    const snapshot: ConnectionSnapshot =
      entry.id === "etoro"
        ? { ...base, reconsentDueAt: null, consentExpired: false }
        : base;
    return {
      ...entry,
      snapshot,
      action: resolveConnectionCardAction({
        availability: definition.availability,
        connected: snapshot.connected,
        connectOffered: entry.connectOffered,
        errorCount: snapshot.errorCount,
      }),
      targetIds: [],
    };
  });
}

export function connectionProviderOrder(): readonly ConnectionProviderId[] {
  return CONNECTION_PROVIDERS.map((row) => row.id);
}
