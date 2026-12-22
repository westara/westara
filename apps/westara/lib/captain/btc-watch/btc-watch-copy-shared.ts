/**
 * Pure EN/DE copy for Bitcoin watch-only UI.
 * Short, plain, Captain-calm — no walls of text.
 */

import type { BtcWalletChain } from "@/lib/captain/accounts/btc-wallet-chain-shared";
import { btcWatchErrorCode } from "@/lib/captain/btc-watch/btc-watch-observability-shared";
import {
  BTC_WATCH_BALANCE_PARTIAL_MESSAGE,
  BTC_WATCH_PARTIAL_SYNC_MESSAGE,
} from "@/lib/captain/btc-watch/btc-watch-shared";

export type BtcWatchCopy = {
  sectionTitle: string;
  statusNotConnected: string;
  statusConnected: string;
  statusError: string;
  connectCta: string;
  syncNow: string;
  disconnect: string;
  fingerprint: string;
  lastSynced: string;
  balance: string;
  indexerPlatform: string;
  indexerXbt: string;
  indexerCustom: (host: string) => string;
  sheetEyebrowBitcoin: string;
  sheetEyebrowXbt: string;
  /** One-line safety under sheet title */
  neverSeed: string;
  pasteZpub: string;
  /** Single quiet helper under the field */
  zpubHelper: string;
  zpubHelperXbt: string;
  advancedOtherKeys: string;
  advancedToggle: string;
  customIndexerToggle: string;
  customIndexerUrl: string;
  scriptTypeLabel: string;
  scriptNative: string;
  scriptNested: string;
  scriptLegacy: string;
  previewAddresses: string;
  preview: string;
  confirm: string;
  cancel: string;
  indexerLabel: string;
  toastConnected: string;
  toastDisconnected: string;
  toastDisconnectedWiped: (n: number) => string;
  toastSynced: (imported: number) => string;
  toastSyncedPartial: (imported: number) => string;
  toastSyncFailed: string;
  toastConnectFailed: string;
  errorEncryption: string;
  errorMigration: string;
  errorForbidden: string;
  errorIndexer: string;
  /** Custom Esplora URL invalid / missing */
  errorIndexerUrl: string;
  errorIndexerXbt: string;
  /** Connect saved the zpub; the first scan did not book a balance. */
  connectedScanFailedXbt: string;
  /** Generic hard sync failure — never show raw machine codes */
  lastErrorGeneric: string;
  lastErrorStale: string;
  lastErrorBusy: string;
  lastErrorDisabled: string;
  /** Soft multi-tick history resume */
  partialHistory: string;
  /** Soft multi-tick balance resume */
  partialBalance: string;
  loading: string;
  /** Status GET failed — do not imply disconnected. */
  statusLoadFailed: string;
  /** Retry after status probe failure. */
  statusRetry: string;
  neverSynced: string;
  /** Disconnect confirm dialog */
  disconnectTitle: string;
  disconnectDescription: string;
  /** Wipe option inside disconnect dialog (default off). */
  wipeImportsLabel: string;
  wipeImportsHint: string;
  replaceLedgerLabel: string;
  replaceLedgerLabelXbt: string;
};

export type BtcWatchLastErrorDisplay = {
  text: string;
  /** soft = muted partial; hard = amber error */
  severity: "soft" | "hard";
};

export function buildBtcWatchCopy(locale: "en" | "de"): BtcWatchCopy {
  if (locale === "de") {
    return {
      sectionTitle: "Watch-only",
      statusNotConnected: "Nicht verbunden",
      statusConnected: "Verbunden",
      statusError: "Fehler",
      connectCta: "zpub verbinden",
      syncNow: "Abgleichen",
      disconnect: "Trennen",
      fingerprint: "Fingerabdruck",
      lastSynced: "Zuletzt",
      balance: "Saldo",
      indexerPlatform: "Plattform",
      indexerXbt: "Bitcoin XBT",
      indexerCustom: (host) => host,
      sheetEyebrowBitcoin: "Bitcoin BTC",
      sheetEyebrowXbt: "Bitcoin XBT",
      neverSeed: "Nur zpub — niemals Seed oder privaten Schlüssel.",
      pasteZpub: "zpub",
      zpubHelper: "Sparrow, Electrum, BlueWallet oder Ledger · nur Bitcoin",
      zpubHelperXbt: "Sparrow oder Electrum · Bitcoin auf der Blake2b-Chain",
      advancedOtherKeys: "xpub / ypub",
      advancedToggle: "Erweitert",
      customIndexerToggle: "Eigener Esplora",
      customIndexerUrl: "https://…/api",
      scriptTypeLabel: "Skript",
      scriptNative: "Native SegWit (bc1q)",
      scriptNested: "Nested SegWit",
      scriptLegacy: "Legacy",
      previewAddresses: "Empfang",
      preview: "Prüfen",
      confirm: "Verbinden",
      cancel: "Abbrechen",
      indexerLabel: "Indexer",
      toastConnected: "Verbunden",
      toastDisconnected: "Getrennt",
      toastDisconnectedWiped: (n) =>
        n > 0
          ? `Getrennt · ${n} Chain-Import${n === 1 ? "" : "e"} aus dem Verlauf entfernt`
          : "Getrennt",
      toastSynced: (n) => (n > 0 ? `Abgleich · ${n} neu` : "Abgleich fertig"),
      toastSyncedPartial: (n) =>
        n > 0 ? `Große Wallet · ${n} · läuft weiter` : "Abgleich läuft weiter",
      toastSyncFailed: "Abgleich fehlgeschlagen",
      toastConnectFailed: "Verbinden fehlgeschlagen",
      errorEncryption:
        "Verschlüsselung fehlt (INTEGRATION_SECRETS_KEY). Ohne Schlüssel speichern wir keinen zpub.",
      errorMigration:
        "Datenbank-Migration fehlt (0083–0086). Lokal: pnpm db:migrate · Produktion: Deploy mit migrate.",
      errorForbidden: "Nur Leserecht — Verbinden nicht erlaubt.",
      errorIndexer:
        "Bitcoin BTC ist ausgelastet. Kurz warten, dann erneut abgleichen.",
      errorIndexerXbt:
        "Bitcoin XBT hat nicht geantwortet. Kurz warten, dann erneut abgleichen.",
      connectedScanFailedXbt:
        "Verbunden. Bitcoin XBT hat nicht geantwortet, der Bestand steht noch nicht in der Tabelle. Abgleichen.",
      errorIndexerUrl:
        "Eigene Esplora-URL ungültig oder fehlt. Unter Erweitert prüfen.",
      lastErrorGeneric: "Abgleich fehlgeschlagen — erneut versuchen.",
      lastErrorStale: "Verbindung veraltet — erneut abgleichen.",
      lastErrorBusy: "Abgleich läuft bereits — kurz warten.",
      lastErrorDisabled: "Watch-only-Abgleich ist deaktiviert.",
      partialHistory:
        "Große Wallet — Historie läuft beim nächsten Abgleich weiter.",
      partialBalance:
        "Große Wallet — Saldo läuft beim nächsten Abgleich weiter.",
      loading: "Laden…",
      statusLoadFailed: "Status konnte nicht geladen werden.",
      statusRetry: "Erneut versuchen",
      neverSynced: "Noch kein Abgleich",
      disconnectTitle: "Watch-only trennen?",
      disconnectDescription:
        "Die zpub-Verbindung wird entfernt. Der Verlauf bleibt standardmäßig erhalten.",
      wipeImportsLabel: "Chain-Importe aus dem Verlauf löschen",
      wipeImportsHint:
        "Nur Empfang/Ausgabe von der Chain. Manuelle Buchungen bleiben.",
      replaceLedgerLabel: "Bestehenden Bitcoin BTC-Verlauf ersetzen",
      replaceLedgerLabelXbt: "Bestehenden Bitcoin XBT-Verlauf ersetzen",
    };
  }

  return {
    sectionTitle: "Watch-only",
    statusNotConnected: "Not connected",
    statusConnected: "Connected",
    statusError: "Error",
    connectCta: "Connect zpub",
    syncNow: "Sync",
    disconnect: "Disconnect",
    fingerprint: "Fingerprint",
    lastSynced: "Synced",
    balance: "Balance",
    indexerPlatform: "Platform",
    indexerXbt: "Bitcoin XBT",
    indexerCustom: (host) => host,
    sheetEyebrowBitcoin: "Bitcoin BTC",
    sheetEyebrowXbt: "Bitcoin XBT",
    neverSeed: "zpub only — never a seed or private key.",
    pasteZpub: "zpub",
    zpubHelper: "Sparrow, Electrum, BlueWallet, or Ledger · Bitcoin only",
    zpubHelperXbt: "Sparrow or Electrum · Bitcoin on the Blake2b Chain",
    advancedOtherKeys: "xpub / ypub",
    advancedToggle: "Advanced",
    customIndexerToggle: "Custom Esplora",
    customIndexerUrl: "https://…/api",
    scriptTypeLabel: "Script",
    scriptNative: "Native SegWit (bc1q)",
    scriptNested: "Nested SegWit",
    scriptLegacy: "Legacy",
    previewAddresses: "Receive",
    preview: "Check",
    confirm: "Connect",
    cancel: "Cancel",
    indexerLabel: "Indexer",
    toastConnected: "Connected",
    toastDisconnected: "Disconnected",
    toastDisconnectedWiped: (n) =>
      n > 0
        ? `Disconnected · removed ${n} chain import${n === 1 ? "" : "s"} from Activity`
        : "Disconnected",
    toastSynced: (n) => (n > 0 ? `Synced · ${n} new` : "Synced"),
    toastSyncedPartial: (n) =>
      n > 0 ? `Large wallet · ${n} · continuing` : "Sync continuing",
    toastSyncFailed: "Sync failed",
    toastConnectFailed: "Could not connect",
    errorEncryption:
      "Encryption is not configured (INTEGRATION_SECRETS_KEY). We never store a zpub without it.",
    errorMigration:
      "Database is missing watch-only migrations (0083–0086). Local: pnpm db:migrate · Production: deploy with migrate.",
    errorForbidden: "Read-only access — connect is not allowed.",
    errorIndexer: "Bitcoin BTC is busy. Wait a moment, then Sync.",
    errorIndexerXbt: "Bitcoin XBT did not answer. Wait a moment, then Sync.",
    connectedScanFailedXbt:
      "Connected. Bitcoin XBT did not answer, so the balance is not in the table yet. Use Sync.",
    errorIndexerUrl:
      "Custom Esplora URL is missing or invalid. Check Advanced.",
    lastErrorGeneric: "Sync failed — try Sync again.",
    lastErrorStale: "Connection is out of date — try Sync again.",
    lastErrorBusy: "Sync already running — wait a moment.",
    lastErrorDisabled: "Watch-only sync is turned off.",
    partialHistory: "Large wallet — history continues on next Sync.",
    partialBalance: "Large wallet — balance continues on next Sync.",
    loading: "Loading…",
    statusLoadFailed: "Could not load watch-only status.",
    statusRetry: "Try again",
    neverSynced: "Not synced yet",
    disconnectTitle: "Disconnect watch-only?",
    disconnectDescription:
      "The zpub connection will be removed. Activity history is kept by default.",
    wipeImportsLabel: "Also delete chain imports from Activity",
    wipeImportsHint: "On-chain receive/spend only. Manual entries stay.",
    replaceLedgerLabel: "Replace existing Bitcoin BTC history",
    replaceLedgerLabelXbt: "Replace existing Bitcoin XBT history",
  };
}

function watchIndexerError(copy: BtcWatchCopy, chain: BtcWalletChain): string {
  return chain === "xbt" ? copy.errorIndexerXbt : copy.errorIndexer;
}

/** Connect-sheet lines that follow the account chain. The sheet does not ask again. */
export type BtcWatchConnectVoice = {
  eyebrow: string;
  helper: string;
  replaceLedger: string;
  platformIndexer: string;
};

export function btcWatchConnectVoice(
  copy: BtcWatchCopy,
  chain: BtcWalletChain,
): BtcWatchConnectVoice {
  if (chain === "xbt") {
    return {
      eyebrow: copy.sheetEyebrowXbt,
      helper: copy.zpubHelperXbt,
      replaceLedger: copy.replaceLedgerLabelXbt,
      platformIndexer: copy.indexerXbt,
    };
  }
  return {
    eyebrow: copy.sheetEyebrowBitcoin,
    helper: copy.zpubHelper,
    replaceLedger: copy.replaceLedgerLabel,
    platformIndexer: copy.indexerPlatform,
  };
}

/**
 * Custom host when the captain typed one. Otherwise the chain's platform indexer.
 * A host-only string (no scheme) is shown as typed.
 */
export function btcWatchIndexerCaption(
  copy: BtcWatchCopy,
  chain: BtcWalletChain,
  customUrl: string | null | undefined,
): string {
  const fallback = btcWatchConnectVoice(copy, chain).platformIndexer;
  const raw = customUrl?.trim() ?? "";
  if (!raw) return fallback;
  try {
    const host = new URL(raw).host;
    if (host) return copy.indexerCustom(host);
  } catch {
    return copy.indexerCustom(raw);
  }
  return fallback;
}

/**
 * Map persisted `last_error` (machine code or soft English constant) to hub UI.
 * Never surface SCREAMING_SNAKE codes to captains.
 */
export function mapBtcWatchLastError(
  lastError: string | null | undefined,
  copy: BtcWatchCopy,
  chain: BtcWalletChain = "bitcoin",
): BtcWatchLastErrorDisplay | null {
  const raw = lastError?.trim() ?? "";
  if (!raw) return null;

  if (raw === BTC_WATCH_PARTIAL_SYNC_MESSAGE) {
    return { text: copy.partialHistory, severity: "soft" };
  }
  if (raw === BTC_WATCH_BALANCE_PARTIAL_MESSAGE) {
    return { text: copy.partialBalance, severity: "soft" };
  }

  const code = btcWatchErrorCode(raw);
  switch (code) {
    case "INDEXER_UNRELIABLE":
      return { text: watchIndexerError(copy, chain), severity: "hard" };
    case "INDEXER_URL":
      return { text: copy.errorIndexerUrl, severity: "hard" };
    case "ENCRYPTION":
    case "DECRYPT":
      return { text: copy.errorEncryption, severity: "hard" };
    case "STALE_CONNECTION":
      return { text: copy.lastErrorStale, severity: "hard" };
    case "SYNC_IN_PROGRESS":
      return { text: copy.lastErrorBusy, severity: "soft" };
    case "BTC_WATCH_DISABLED":
      return { text: copy.lastErrorDisabled, severity: "hard" };
    case "CONNECTION_NOT_FOUND":
    case "SYNC_FAILED":
    case "UNKNOWN":
      return { text: copy.lastErrorGeneric, severity: "hard" };
    default:
      break;
  }

  // Any other machine-style code — never show raw.
  if (/^[A-Z][A-Z0-9_]{2,}$/.test(raw)) {
    return { text: copy.lastErrorGeneric, severity: "hard" };
  }

  // Legacy free-text (keep short); otherwise generic.
  if (raw.length <= 120) {
    return { text: raw, severity: "hard" };
  }
  return { text: copy.lastErrorGeneric, severity: "hard" };
}

/** Map server connect/sync errors to calm localized copy. */
export function mapBtcWatchClientError(
  serverMessage: string | undefined,
  status: number,
  copy: BtcWatchCopy,
  chain: BtcWalletChain = "bitcoin",
): string {
  const raw = (serverMessage ?? "").trim();
  const m = raw.toLowerCase();
  if (status === 403 || m.includes("read-only") || m.includes("read only")) {
    return copy.errorForbidden;
  }

  // Machine codes + known soft partials (never toast raw SCREAMING_SNAKE).
  if (
    raw === BTC_WATCH_PARTIAL_SYNC_MESSAGE ||
    raw === BTC_WATCH_BALANCE_PARTIAL_MESSAGE ||
    /^[A-Z][A-Z0-9_]{2,}$/.test(raw)
  ) {
    return (
      mapBtcWatchLastError(raw, copy, chain)?.text ?? copy.lastErrorGeneric
    );
  }

  // Migration 503 must win over generic 503 → encryption (both use 503 server-side)
  if (
    m.includes("migration") ||
    m.includes("0083") ||
    m.includes("0085") ||
    m.includes("0086") ||
    m.includes("does not exist") ||
    m.includes("btc_watch_connections") ||
    m.includes("sync_lease") ||
    m.includes("scan_receive_cursor")
  ) {
    return copy.errorMigration;
  }
  if (
    m.includes("encryption") ||
    m.includes("integration_secrets") ||
    m.includes("plaintext") ||
    m.includes("encrypt")
  ) {
    return copy.errorEncryption;
  }
  if (status === 503) {
    // Unknown 503: prefer encryption hint (most common prod gap)
    return copy.errorEncryption;
  }
  if (
    status === 502 ||
    m.includes("indexer") ||
    m.includes("esplora") ||
    m.includes("rate-limited") ||
    m.includes("indexer_unreliable")
  ) {
    return watchIndexerError(copy, chain);
  }
  if (raw) return raw;
  return copy.toastConnectFailed;
}
