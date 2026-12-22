/**
 * BTC Indexer page copy and staff formatting.
 * Ops runs in German and English only. Counts and numeric dates stay European
 * for both (`de-DE`). Month-free timestamps so the two languages share one order.
 */

import {
  formatOpsEuNumber,
  type OpsStaffLocale,
  opsStaffLocale,
} from "@/lib/ops/ops-staff-locale-shared";
import {
  buildOpsBtcWatchTips,
  type OpsBtcWatchPlatformSummary,
  type OpsBtcWatchTip,
} from "@/lib/ops/platform-health-shared";

export { formatOpsEuNumber, type OpsStaffLocale, opsStaffLocale };

export function opsBtcWatchPageStatus(
  summary: OpsBtcWatchPlatformSummary,
): "ok" | "warn" | "error" {
  const findings = buildOpsBtcWatchTips(summary).filter(
    (tip) => tip.severity !== "info",
  );
  if (
    summary.status === "error" ||
    findings.some((tip) => tip.severity === "action")
  ) {
    return "error";
  }
  if (summary.status === "warn" || findings.length > 0) return "warn";
  return "ok";
}

/** `24.10.2026, 14:05` in the browser zone. Same order in English and German. */
export function formatOpsEuropeanWhen(iso: string | null | undefined): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("de-DE", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatOpsStaffAgo(
  iso: string | null | undefined,
  locale: OpsStaffLocale,
  nowMs: number = Date.now(),
): string {
  if (!iso) return "—";
  const ms = nowMs - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) {
    return locale === "de" ? "gerade eben" : "just now";
  }
  const minutes = Math.round(ms / 60_000);
  if (minutes < 1) return locale === "de" ? "gerade eben" : "just now";
  if (minutes < 60) {
    return locale === "de" ? `vor ${minutes} Min.` : `${minutes}m ago`;
  }
  const hours = Math.round(minutes / 60);
  if (hours < 36) {
    return locale === "de" ? `vor ${hours} Std.` : `${hours}h ago`;
  }
  const days = Math.round(hours / 24);
  return locale === "de" ? `vor ${days} T.` : `${days}d ago`;
}

export type OpsBtcIndexerCopy = {
  headerDescription: string;
  refresh: string;
  refreshing: string;
  loading: string;
  loadErrorTitle: string;
  empty: string;
  noAction: string;
  syncOffNote: string;
  pillOk: string;
  pillWarn: string;
  pillError: string;
  indexerTitle: string;
  indexerDescription: string;
  probe: string;
  probeXbt: string;
  checkXbt: string;
  checkingXbt: string;
  checkXbtFailed: string;
  reachable: string;
  answers: string;
  tipOnly: string;
  blockHeightOnly: string;
  probeFailed: string;
  notProbed: string;
  host: string;
  source: string;
  sourceOps: string;
  sourceEnv: string;
  sourceDefault: string;
  sync: string;
  on: string;
  off: string;
  encrypt: string;
  encryptReady: string;
  encryptMissing: string;
  captainUrls: string;
  tipLabel: string;
  lastBlock: string;
  tipTimeAria: string;
  controlsTitle: string;
  controlsDescription: string;
  save: string;
  saving: string;
  saved: string;
  usingDefaults: string;
  esploraLabel: string;
  xbtEsploraLabel: string;
  xbtHint: string;
  effectiveOps: string;
  effectiveEnv: string;
  effectiveDefault: string;
  clearOverride: string;
  clearHint: string;
  ignoredOps: string;
  ignoredEnv: string;
  syncEnabled: string;
  captainIndexer: string;
  maxAccounts: string;
  maxAccountsHint: string;
  syncBudget: string;
  syncBudgetHint: string;
  pace: string;
  paceHint: string;
  choiceInherit: string;
  choiceOn: string;
  choiceOff: string;
  onOps: string;
  offOps: string;
  inherit: string;
  effectiveOn: string;
  effectiveOff: string;
  radarTitle: string;
  radarDescription: string;
  connections: string;
  active: string;
  users: string;
  lastSuccess: string;
  never: string;
  neverDetail: string;
  noConnectionsYet: string;
  errorRow: string;
  partialRow: string;
  staleRow: string;
  neverRow: string;
  inflightRow: string;
  disconnectedRow: string;
  errorNote: string;
  partialNote: string;
  staleNote: string;
  neverNote: string;
  inflightNote: string;
  disconnectedNote: string;
  causes: string;
  failoverTitle: string;
  failover: readonly string[];
  cron: string;
  marketData: string;
  paymentInfra: string;
};

const EN: OpsBtcIndexerCopy = {
  headerDescription:
    "Esplora for Bitcoin BTC and Bitcoin XBT, plus watch-only sync. No zpubs, addresses, or balances.",
  refresh: "Refresh",
  refreshing: "Refreshing…",
  loading: "Loading BTC indexer…",
  loadErrorTitle: "Could not load the BTC indexer",
  empty: "This deployment did not report a BTC indexer.",
  noAction: "No action",
  syncOffNote: "Sync is off. Cron skips.",
  pillOk: "OK",
  pillWarn: "Warn",
  pillError: "Error",
  indexerTitle: "Indexer",
  indexerDescription:
    "Live probes, sync, and keys. URLs and pace are under Controls.",
  probe: "Bitcoin BTC",
  probeXbt: "Bitcoin XBT",
  checkXbt: "Check Bitcoin XBT",
  checkingXbt: "Checking…",
  checkXbtFailed: "Could not check Bitcoin XBT. Try again.",
  reachable: "Reachable",
  answers: "Answers",
  tipOnly: "Tip only",
  blockHeightOnly: "Block height",
  probeFailed: "Probe failed",
  notProbed: "Not probed",
  host: "Host",
  source: "Source",
  sourceOps: "Ops override",
  sourceEnv: "BTC_ESPLORA_URL",
  sourceDefault: "mempool.space",
  sync: "Sync",
  on: "On",
  off: "Off",
  encrypt: "Wallet encryption key",
  encryptReady: "Ready — zpubs stay encrypted",
  encryptMissing: "Missing — a zpub cannot be stored",
  captainUrls: "Captain Esplora URLs",
  tipLabel: "Latest block",
  lastBlock: "Last block",
  tipTimeAria: "Last block time",
  controlsTitle: "Controls",
  controlsDescription:
    "Two Esplora bases, sync, and pace. An env hard-off still wins.",
  save: "Save",
  saving: "Saving…",
  saved: "Saved",
  usingDefaults: "Using defaults",
  esploraLabel: "Bitcoin BTC Esplora base URL",
  xbtEsploraLabel: "Bitcoin XBT Esplora base URL",
  xbtHint:
    "BLAKE2b only. A timeout, a dropped socket, or HTTP 5xx tries mempool.guide, then mempool.kilombino.com. A block height is not enough. Never Bitcoin BTC.",
  effectiveOps: "In effect · Ops",
  effectiveEnv: "In effect · env",
  effectiveDefault: "In effect · default",
  clearOverride: "Clear override",
  clearHint:
    "Clear stays a draft until Save. A new URL is tip-probed. An unchanged override skips the probe. Private and LAN hosts are blocked.",
  ignoredOps: "Ignored Ops override",
  ignoredEnv: "Ignored env override",
  syncEnabled: "Sync enabled",
  captainIndexer: "Captain custom indexer",
  maxAccounts: "Max accounts / user",
  maxAccountsHint: "Cap on watch-only wallets per captain.",
  syncBudget: "Sync budget (ms)",
  syncBudgetHint:
    "How long one cron tick may run before it stops and resumes later.",
  pace: "Esplora pace (ms)",
  paceHint: "Pause between Esplora calls.",
  choiceInherit: "Default",
  choiceOn: "On",
  choiceOff: "Off",
  onOps: "On (Ops)",
  offOps: "Off (Ops)",
  inherit: "Env / default",
  effectiveOn: "Effective on",
  effectiveOff: "Effective off",
  radarTitle: "Watch-only",
  radarDescription: "Counts only. A row above zero says what it means.",
  connections: "Connections",
  active: "Active",
  users: "Users",
  lastSuccess: "Last full success",
  never: "Never",
  neverDetail: "No full balance sync has finished.",
  noConnectionsYet: "No connections yet",
  errorRow: "Errors",
  partialRow: "Partial",
  staleRow: "Stale",
  neverRow: "Never finished",
  inflightRow: "In flight",
  disconnectedRow: "Disconnected",
  errorNote:
    "Hard fail. The captain syncs or reconnects on Accounts → BTC wallet. Ops cannot open the wallet.",
  partialNote:
    "Large wallet still scanning. The next hourly cron continues. Not a failure.",
  staleNote: "No attempt in 3h. Check Jobs → Bitcoin watch-only sync.",
  neverNote:
    "No full balance yet. The captain can sync now on Accounts → BTC wallet.",
  inflightNote: "A sync lease is held. Wait for this run to finish.",
  disconnectedNote: "The captain disconnected. Not a sync failure.",
  causes: "Error causes",
  failoverTitle: "Failover and kill",
  failover: [
    "Bitcoin URL order: Controls, then BTC_ESPLORA_URL, then mempool.space.",
    "Bitcoin XBT URL order: Controls, then XBT_ESPLORA_URL, then xbt.westara.io. A timeout, a dropped socket, or HTTP 5xx tries mempool.guide, then mempool.kilombino.com. A 4xx or a bad 2xx stays put. SHA-256 failover does not apply. A Bitcoin XBT block height is not a Bitcoin BTC height.",
    "Custom indexer uses the switch in Controls. A captain URL stays HTTPS and encrypted.",
    "Kill with BTC_WATCH_SYNC_ENABLED=false or Sync off. zpubs stay encrypted with INTEGRATION_SECRETS_KEY.",
    "Fulcrum, Electrum, and Tor .onion are not supported.",
    "Ops cannot open a wallet or paste a zpub.",
  ],
  cron: "Cron hourly by day, 22:00 and 01:00 UTC at night",
  marketData: "Market data",
  paymentInfra: "Payment infra",
};

const DE: OpsBtcIndexerCopy = {
  headerDescription:
    "Esplora für Bitcoin BTC und Bitcoin XBT, plus Watch-only-Sync. Keine zpubs, Adressen oder Bestände.",
  refresh: "Aktualisieren",
  refreshing: "Aktualisiert…",
  loading: "BTC-Indexer wird geladen…",
  loadErrorTitle: "BTC-Indexer konnte nicht geladen werden",
  empty: "Diese Installation hat keinen BTC-Indexer gemeldet.",
  noAction: "Keine Aktion",
  syncOffNote: "Sync ist aus. Der Cron überspringt.",
  pillOk: "OK",
  pillWarn: "Hinweis",
  pillError: "Fehler",
  indexerTitle: "Indexer",
  indexerDescription:
    "Live-Proben, Sync und Schlüssel. URLs und Tempo stehen unter Steuerung.",
  probe: "Bitcoin BTC",
  probeXbt: "Bitcoin XBT",
  checkXbt: "Bitcoin XBT prüfen",
  checkingXbt: "Prüft…",
  checkXbtFailed: "Bitcoin XBT konnte nicht geprüft werden. Erneut versuchen.",
  reachable: "Erreichbar",
  answers: "Antwortet",
  tipOnly: "Nur Blockhöhe",
  blockHeightOnly: "Blockhöhe",
  probeFailed: "Probe fehlgeschlagen",
  notProbed: "Nicht geprüft",
  host: "Host",
  source: "Quelle",
  sourceOps: "Ops-Override",
  sourceEnv: "BTC_ESPLORA_URL",
  sourceDefault: "mempool.space",
  sync: "Sync",
  on: "An",
  off: "Aus",
  encrypt: "Wallet-Verschlüsselungsschlüssel",
  encryptReady: "Bereit — zpubs bleiben verschlüsselt",
  encryptMissing: "Fehlt — ein zpub kann nicht gespeichert werden",
  captainUrls: "Captain-Esplora-URLs",
  tipLabel: "Letzter Block",
  lastBlock: "Letzter Block",
  tipTimeAria: "Zeit des letzten Blocks",
  controlsTitle: "Steuerung",
  controlsDescription:
    "Zwei Esplora-Basen, Sync und Tempo. Ein Env-Hard-off gewinnt trotzdem.",
  save: "Speichern",
  saving: "Speichert…",
  saved: "Gespeichert",
  usingDefaults: "Standardwerte",
  esploraLabel: "Bitcoin-BTC-Esplora-Basis-URL",
  xbtEsploraLabel: "Bitcoin-XBT-Esplora-Basis-URL",
  xbtHint:
    "Nur BLAKE2b. Timeout, abgebrochene Verbindung oder HTTP 5xx probiert mempool.guide, dann mempool.kilombino.com. Die Blockhöhe allein reicht nicht. Nie Bitcoin BTC.",
  effectiveOps: "Wirkt · Ops",
  effectiveEnv: "Wirkt · Env",
  effectiveDefault: "Wirkt · Standard",
  clearOverride: "Override leeren",
  clearHint:
    "Leeren gilt erst nach Speichern. Eine neue URL wird per Tip-Probe geprüft. Eine unveränderte URL überspringt die Probe. Private Hosts und LAN-Hosts sind blockiert.",
  ignoredOps: "Ops-Override verworfen",
  ignoredEnv: "Env-Override verworfen",
  syncEnabled: "Sync an",
  captainIndexer: "Eigener Captain-Indexer",
  maxAccounts: "Max. Konten / Nutzer",
  maxAccountsHint: "Obergrenze der Watch-only-Wallets pro Captain.",
  syncBudget: "Sync-Budget (ms)",
  syncBudgetHint:
    "Wie lange ein Cron-Tick arbeiten darf, bevor er stoppt und später weiterläuft.",
  pace: "Esplora-Pause (ms)",
  paceHint: "Pause zwischen Esplora-Aufrufen.",
  choiceInherit: "Standard",
  choiceOn: "An",
  choiceOff: "Aus",
  onOps: "An (Ops)",
  offOps: "Aus (Ops)",
  inherit: "Env / Standard",
  effectiveOn: "Wirkt: an",
  effectiveOff: "Wirkt: aus",
  radarTitle: "Watch-only",
  radarDescription: "Nur Zähler. Eine Zeile über null sagt, was sie bedeutet.",
  connections: "Verbindungen",
  active: "Aktiv",
  users: "Nutzer",
  lastSuccess: "Letzter voller Erfolg",
  never: "Nie",
  neverDetail: "Noch kein voller Sync abgeschlossen.",
  noConnectionsYet: "Noch keine Verbindung",
  errorRow: "Fehler",
  partialRow: "Teilweise",
  staleRow: "Veraltet",
  neverRow: "Nie fertig",
  inflightRow: "Läuft",
  disconnectedRow: "Getrennt",
  errorNote:
    "Harter Fehler. Der Captain synchronisiert oder verbindet unter Konten → BTC-Wallet neu. Ops öffnet die Wallet nicht.",
  partialNote:
    "Große Wallet, der Scan läuft über mehrere Läufe. Der stündliche Cron macht weiter. Kein Fehler.",
  staleNote: "Seit 3 Std. kein Versuch. Jobs → Bitcoin-Watch-only-Sync prüfen.",
  neverNote:
    "Noch kein voller Stand. Der Captain kann unter Konten → BTC-Wallet jetzt synchronisieren.",
  inflightNote: "Ein Sync hält die Sperre. Diesen Lauf abwarten.",
  disconnectedNote: "Der Captain hat getrennt. Kein Sync-Fehler.",
  causes: "Fehlerursachen",
  failoverTitle: "Failover und Kill",
  failover: [
    "Bitcoin-URL-Reihenfolge: Steuerung, dann BTC_ESPLORA_URL, dann mempool.space.",
    "Bitcoin-XBT-URL-Reihenfolge: Steuerung, dann XBT_ESPLORA_URL, dann xbt.westara.io. Timeout, abgebrochene Verbindung oder HTTP 5xx probiert mempool.guide, dann mempool.kilombino.com. Ein 4xx oder ein ungültiges 2xx bleibt. SHA-256-Failover gilt nicht. Eine Bitcoin-XBT-Blockhöhe ist keine Bitcoin-BTC-Höhe.",
    "Der eigene Indexer nutzt den Schalter in der Steuerung. Eine Captain-Adresse bleibt HTTPS und verschlüsselt.",
    "Kill über BTC_WATCH_SYNC_ENABLED=false oder Sync aus. zpubs bleiben mit INTEGRATION_SECRETS_KEY verschlüsselt.",
    "Fulcrum, Electrum und Tor .onion werden nicht unterstützt.",
    "Ops öffnet keine Wallet und fügt kein zpub ein.",
  ],
  cron: "Cron stündlich am Tag, nachts 22:00 und 01:00 UTC",
  marketData: "Marktdaten",
  paymentInfra: "Zahlungsweg",
};

export function opsBtcIndexerCopy(locale: OpsStaffLocale): OpsBtcIndexerCopy {
  return locale === "de" ? DE : EN;
}

export function opsBtcCaptainUrlValue(
  summary: Pick<
    OpsBtcWatchPlatformSummary,
    "customIndexerAllowed" | "customIndexerConnectionCount"
  >,
  copy: OpsBtcIndexerCopy,
  locale: OpsStaffLocale,
): string {
  if (!summary.customIndexerAllowed) return copy.off;
  const n = summary.customIndexerConnectionCount;
  if (n <= 0) return copy.on;
  const count = formatOpsEuNumber(n);
  if (locale === "de") {
    return n === 1 ? `An · ${count} eigene URL` : `An · ${count} eigene URLs`;
  }
  return n === 1 ? `On · ${count} tenant URL` : `On · ${count} tenant URLs`;
}

export function opsBtcFindingCopy(
  tip: OpsBtcWatchTip,
  summary: OpsBtcWatchPlatformSummary,
  locale: OpsStaffLocale,
): { title: string; detail: string } {
  const de = locale === "de";
  switch (tip.id) {
    case "encrypt-missing":
      return de
        ? {
            title: "Schlüssel fehlt — ein zpub kann nicht gespeichert werden",
            detail:
              "INTEGRATION_SECRETS_KEY setzen. Ops fügt kein zpub ein. Der Captain verbindet danach unter Konten → BTC-Wallet neu.",
          }
        : { title: tip.title, detail: tip.detail };
    case "indexer-unreachable":
      return de
        ? {
            title: `Indexer nicht erreichbar (${summary.platformIndexerHost})`,
            detail:
              "Bitcoin-Esplora-URL unter Steuerung korrigieren, sonst BTC_ESPLORA_URL. Probe ist GET /blocks/tip/height. Der SHA-256-Sync scheitert, bis die Probe klappt.",
          }
        : { title: tip.title, detail: tip.detail };
    case "xbt-indexer-unreachable":
      return de
        ? {
            title: `Bitcoin-XBT-Indexer nicht erreichbar (${summary.xbtIndexerHost})`,
            detail:
              "Bitcoin-XBT-Esplora-URL unter Steuerung korrigieren, sonst XBT_ESPLORA_URL. Der Host ist nur BLAKE2b und fällt nicht auf Bitcoin BTC zurück. Bitcoin XBT prüfen fragt eine Adresse, nicht nur die Blockhöhe.",
          }
        : { title: tip.title, detail: tip.detail };
    case "xbt-indexer-ignored":
      return {
        title: de
          ? summary.xbtIndexerIgnoredPriority === "ops"
            ? "Ops-Bitcoin-XBT-Esplora-URL wurde verworfen"
            : "XBT_ESPLORA_URL wurde verworfen"
          : tip.title,
        detail:
          summary.xbtIndexerIgnoredMessage ??
          (de
            ? "Die öffentliche-Host-Prüfung hat die URL abgelehnt. Es gilt die nächste Quelle."
            : tip.detail),
      };
    case "connections-error":
      return de
        ? {
            title:
              summary.errorCount === 1
                ? "1 Watch-only-Verbindung im Fehler"
                : `${formatOpsEuNumber(summary.errorCount)} Watch-only-Verbindungen im Fehler`,
            detail:
              "Der Captain synchronisiert unter Konten → BTC-Wallet, oder trennt und verbindet neu. Ops öffnet die Wallet nicht.",
          }
        : { title: tip.title, detail: tip.detail };
    case "indexer-ignored":
      return {
        title: de
          ? summary.platformIndexerIgnoredPriority === "ops"
            ? "Ops-Esplora-URL wurde verworfen"
            : "Env-Esplora-URL wurde verworfen"
          : tip.title,
        detail:
          summary.platformIndexerIgnoredMessage ??
          (de
            ? "SSRF- oder Schema-Prüfung hat die URL abgelehnt. Es gilt die nächste Quelle."
            : tip.detail),
      };
    case "sync-disabled":
      return de
        ? {
            title: "Watch-only-Sync ist aus",
            detail:
              "Vorhandene zpubs bleiben verschlüsselt. Der Cron überspringt, bis BTC_WATCH_SYNC_ENABLED oder die Steuerung an ist.",
          }
        : { title: tip.title, detail: tip.detail };
    default:
      return { title: tip.title, detail: tip.detail };
  }
}

const BUCKET_COPY: Record<
  string,
  { label: { en: string; de: string }; hint: { en: string; de: string } }
> = {
  partial_sync: {
    label: { en: "Partial sync (multi-tick)", de: "Teil-Sync (mehrere Läufe)" },
    hint: {
      en: "Large wallet still scanning. The next hourly cron continues.",
      de: "Große Wallet. Der nächste Stundenlauf macht weiter.",
    },
  },
  indexer: {
    label: { en: "Indexer / Esplora", de: "Indexer / Esplora" },
    hint: {
      en: "Esplora failed for this wallet. If the probe above failed, fix that first.",
      de: "Esplora für diese Wallet fehlgeschlagen. Wenn die Probe oben fehlschlägt, zuerst den Indexer richten.",
    },
  },
  encryption: {
    label: { en: "Encryption key", de: "Schlüssel" },
    hint: {
      en: "Could not seal or open the zpub. Check INTEGRATION_SECRETS_KEY.",
      de: "zpub konnte nicht ver- oder entschlüsselt werden. INTEGRATION_SECRETS_KEY prüfen.",
    },
  },
  stale_connection: {
    label: { en: "Stale connection", de: "Veraltete Verbindung" },
    hint: {
      en: "Marked stale. The captain reconnects on Accounts → BTC wallet.",
      de: "Als veraltet markiert. Der Captain verbindet unter Konten → BTC-Wallet neu.",
    },
  },
  sync_budget: {
    label: { en: "Sync budget", de: "Sync-Budget" },
    hint: {
      en: "Hit the sync budget. It resumes next cron, or raise Sync budget below.",
      de: "Sync-Budget erreicht. Der nächste Cron macht weiter, oder das Budget unten erhöhen.",
    },
  },
  disabled: {
    label: { en: "Sync disabled", de: "Sync aus" },
    hint: { en: "Last run saw sync off.", de: "Der letzte Lauf sah Sync aus." },
  },
  other: {
    label: { en: "Other", de: "Sonstiges" },
    hint: {
      en: "Unclassified last error. The label has no zpub or address.",
      de: "Unbekannter letzter Fehler. Die Zeile enthält kein zpub und keine Adresse.",
    },
  },
};

export function opsBtcBucketLabel(
  bucket: string,
  locale: OpsStaffLocale,
): string {
  const known = BUCKET_COPY[bucket];
  if (known) return locale === "de" ? known.label.de : known.label.en;
  return bucket;
}

export function opsBtcBucketHint(
  bucket: string,
  locale: OpsStaffLocale,
): string {
  const known = BUCKET_COPY[bucket];
  if (known) return locale === "de" ? known.hint.de : known.hint.en;
  return locale === "de" ? "Gekürzter letzter Fehler." : "Redacted last error.";
}
