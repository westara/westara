import { classifyIbkrConnectError } from "@/lib/captain/ibkr-connect/ibkr-connect-error-shared";
import type { IbkrConnectSyncResult } from "@/lib/captain/ibkr-connect/ibkr-connect-shared";

export type IbkrConnectCopy = {
  title: string;
  tokenLabel: string;
  queryLabel: string;
  test: string;
  connect: string;
  help: string;
  steps: string;
  disconnect: string;
  disconnectDescription: string;
  wipe: string;
  wipeLabel: string;
  wipeImportsHint: string;
  cancel: string;
  sync: string;
  connected: string;
  lastSynced: string;
  loading: string;
  sectionTitle: string;
  statusConnected: string;
  statusError: string;
  statusNotConnected: string;
  statusLoadFailed: string;
  statusRetry: string;
  helpLink: string;
  neverWrite: string;
  toastDisconnected: string;
  toastDisconnectedWiped: (n: number) => string;
  toastSyncFailed: string;
  errorTokenExpired: string;
  errorTokenInvalid: string;
  errorQuery: string;
  errorPaper: string;
  errorNotDepot: string;
  errorAlreadyLinked: string;
  errorMaxConnections: string;
  errorDisabled: string;
  errorEncryption: string;
  errorForbidden: string;
  errorRateLimited: string;
  errorVendor: string;
  errorBusy: string;
  lastErrorGeneric: string;
  lastErrorPartial: string;
  lastErrorDisabled: string;
  lastErrorBusy: string;
  openGap: string;
  toastConnectFailed: string;
  toastConnected: string;
  toastTestOk: string;
  skipLine: (counts: {
    options: number;
    futures: number;
    shorts: number;
    unmapped: number;
  }) => string;
  holenSyncSources: (sources: string) => string;
};

const EN: Omit<
  IbkrConnectCopy,
  "skipLine" | "holenSyncSources" | "toastDisconnectedWiped"
> = {
  title: "Connect Interactive Brokers",
  tokenLabel: "Flex token",
  queryLabel: "Query ID",
  test: "Test connection",
  connect: "Connect & fetch",
  help: "How to create a Flex query",
  steps:
    "Client Portal → Performance & Reports → Flex Queries → Activity query (Trades → Execution, Cash Transactions, Cash Report, Open Positions → Summary, XML). Enable Flex Web Service and generate a token. Do not set an IP allowlist.",
  disconnect: "Disconnect",
  disconnectDescription:
    "Disconnect deletes the Flex token and stops Holen. Logbook rows stay unless you also wipe.",
  wipe: "Also delete imported IBKR rows on this depot",
  wipeLabel: "Also delete imported IBKR rows",
  wipeImportsHint: "Only ibkr: rows on this depot. Manual Activity stays.",
  cancel: "Cancel",
  sync: "Sync",
  connected: "Connected",
  lastSynced: "Last synced",
  loading: "Loading IBKR…",
  sectionTitle: "Interactive Brokers",
  statusConnected: "Connected",
  statusError: "Needs attention",
  statusNotConnected: "Not connected",
  statusLoadFailed: "Could not load IBKR status.",
  statusRetry: "Retry",
  helpLink: "Flex setup",
  neverWrite: "Read-only Flex token. Westara never places IBKR orders.",
  toastDisconnected: "IBKR disconnected",
  toastSyncFailed: "IBKR sync failed",
  errorTokenExpired:
    "That Flex token has expired. Generate a new token in IBKR.",
  errorTokenInvalid:
    "Could not validate that Flex token with Interactive Brokers.",
  errorQuery:
    "That Flex query did not return trades or cash. Use an Activity Flex Query.",
  errorPaper: "Paper accounts are not supported. Use a live U-account.",
  errorNotDepot: "Connect IBKR on a Depot account.",
  errorAlreadyLinked:
    "That IBKR account is already connected to another depot.",
  errorMaxConnections:
    "This household already has the maximum IBKR connections.",
  errorDisabled: "IBKR connect is off.",
  errorEncryption: "Integration encryption is not configured.",
  errorForbidden: "You cannot change this connection.",
  errorRateLimited: "Too many IBKR requests. Wait a minute and try again.",
  errorVendor: "Could not complete the IBKR request.",
  errorBusy: "A sync is already running for this connection.",
  lastErrorGeneric: "Last sync failed",
  lastErrorPartial: "Large history — continuing on the next run",
  lastErrorDisabled: "IBKR sync is paused",
  lastErrorBusy: "Sync already running",
  openGap: "Open positions differ from the Logbook",
  toastConnectFailed: "Could not connect Interactive Brokers",
  toastConnected: "Interactive Brokers connected",
  toastTestOk: "Flex token works",
};

const DE: typeof EN = {
  title: "Interactive Brokers verbinden",
  tokenLabel: "Flex-Web-Service-Token",
  queryLabel: "Abfrage-ID",
  test: "Verbindung prüfen",
  connect: "Verbinden & holen",
  help: "Flex-Abfrage anlegen",
  steps:
    "Client Portal → Performance & Reports → Flex Queries → Activity-Abfrage (Trades → Execution, Cash Transactions, Cash Report, Open Positions → Summary, XML). Flex Web Service aktivieren und Token erzeugen. Keine IP-Freigabe setzen.",
  disconnect: "Trennen",
  disconnectDescription:
    "Trennen löscht das Flex-Token und stoppt Holen. Logbuchzeilen bleiben, außer du löschst sie mit.",
  wipe: "Importierte IBKR-Zeilen auf diesem Depot ebenfalls löschen",
  wipeLabel: "Importierte IBKR-Zeilen ebenfalls löschen",
  wipeImportsHint:
    "Nur ibkr:-Zeilen auf diesem Depot. Manuelle Umsätze bleiben.",
  cancel: "Abbrechen",
  sync: "Holen",
  connected: "Verbunden",
  lastSynced: "Zuletzt geholt",
  loading: "IBKR wird geladen…",
  sectionTitle: "Interactive Brokers",
  statusConnected: "Verbunden",
  statusError: "Bitte prüfen",
  statusNotConnected: "Nicht verbunden",
  statusLoadFailed: "IBKR-Status konnte nicht geladen werden.",
  statusRetry: "Erneut",
  helpLink: "Flex einrichten",
  neverWrite: "Nur Flex-Token, nur lesen. Westara legt keine IBKR-Orders an.",
  toastDisconnected: "IBKR getrennt",
  toastSyncFailed: "IBKR-Holen fehlgeschlagen",
  errorTokenExpired:
    "Dieses Flex-Token ist abgelaufen. Leg in IBKR ein neues Token an.",
  errorTokenInvalid:
    "Dieses Flex-Token konnte bei Interactive Brokers nicht geprüft werden.",
  errorQuery:
    "Diese Flex-Abfrage lieferte keine Umsätze. Nutze eine Activity-Flex-Abfrage.",
  errorPaper: "Paper-Konten werden nicht unterstützt. Nutze ein Live-U-Konto.",
  errorNotDepot: "IBKR auf einem Depot verbinden.",
  errorAlreadyLinked:
    "Dieses IBKR-Konto ist bereits mit einem anderen Depot verbunden.",
  errorMaxConnections:
    "Dieser Haushalt hat bereits die maximale Zahl an IBKR-Verbindungen.",
  errorDisabled: "IBKR-Connect ist aus.",
  errorEncryption: "Integrationsverschlüsselung ist nicht eingerichtet.",
  errorForbidden: "Du darfst diese Verbindung nicht ändern.",
  errorRateLimited: "Zu viele IBKR-Anfragen. Bitte eine Minute warten.",
  errorVendor: "Die IBKR-Anfrage ist fehlgeschlagen.",
  errorBusy: "Für diese Verbindung läuft bereits ein Holen.",
  lastErrorGeneric: "Letztes Holen fehlgeschlagen",
  lastErrorPartial: "Großer Verlauf — geht beim nächsten Lauf weiter",
  lastErrorDisabled: "IBKR-Holen ist pausiert",
  lastErrorBusy: "Holen läuft bereits",
  openGap: "Offene Positionen weichen vom Verlauf ab",
  toastConnectFailed: "Interactive Brokers konnte nicht verbunden werden",
  toastConnected: "Interactive Brokers verbunden",
  toastTestOk: "Flex-Token funktioniert",
};

export function buildIbkrConnectCopy(locale: "en" | "de"): IbkrConnectCopy {
  const base = locale === "de" ? DE : EN;
  const de = locale === "de";
  return {
    ...base,
    skipLine: (counts) => {
      const parts: string[] = [];
      if (counts.options > 0) {
        parts.push(
          de ? `Optionen ${counts.options}` : `Options ${counts.options}`,
        );
      }
      if (counts.futures > 0) {
        parts.push(`Futures ${counts.futures}`);
      }
      if (counts.shorts > 0) {
        parts.push(`Shorts ${counts.shorts}`);
      }
      if (counts.unmapped > 0) {
        parts.push(
          de ? `Sonstiges ${counts.unmapped}` : `Other ${counts.unmapped}`,
        );
      }
      if (parts.length === 0) return "";
      return de
        ? `Nicht übernommen: ${parts.join(" · ")}`
        : `Not imported: ${parts.join(" · ")}`;
    },
    holenSyncSources: (sources) =>
      de ? `Holen · ${sources}` : `Sync · ${sources}`,
    toastDisconnectedWiped: (n) =>
      de
        ? `IBKR getrennt · ${n} Zeilen gelöscht`
        : `IBKR disconnected · ${n} rows wiped`,
  };
}

export function ibkrConnectSkippedLine(
  locale: "en" | "de",
  result: Pick<
    IbkrConnectSyncResult,
    "skippedOptions" | "skippedFutures" | "skippedShorts" | "skippedUnmapped"
  >,
): string {
  return buildIbkrConnectCopy(locale).skipLine({
    options: result.skippedOptions,
    futures: result.skippedFutures,
    shorts: result.skippedShorts,
    unmapped: result.skippedUnmapped,
  });
}

export function mapIbkrConnectClientError(
  message: string,
  _status: number,
  copy: IbkrConnectCopy,
  code?: string | null,
): string {
  const classified = classifyIbkrConnectError(code || message);
  const key = classified.uiKey;
  if (key in copy) return copy[key as keyof IbkrConnectCopy] as string;
  return copy.errorVendor;
}

export function mapIbkrConnectLastError(
  raw: string | null | undefined,
  copy: IbkrConnectCopy,
): string | null {
  if (!raw?.trim()) return null;
  const classified = classifyIbkrConnectError(raw);
  if (classified.uiKey === "lastErrorPartial") return copy.lastErrorPartial;
  if (classified.uiKey === "errorDisabled") return copy.lastErrorDisabled;
  if (classified.uiKey === "errorBusy") return copy.lastErrorBusy;
  if (classified.uiKey in copy) {
    return copy[classified.uiKey as keyof IbkrConnectCopy] as string;
  }
  return copy.lastErrorGeneric;
}

export function ibkrConnectSyncToast(
  locale: "en" | "de",
  imported: number,
  partial: boolean,
): string {
  const de = locale === "de";
  if (imported <= 0) {
    return partial
      ? de
        ? "Holen läuft weiter"
        : "Sync continuing"
      : de
        ? "Keine neuen IBKR-Zeilen"
        : "No new IBKR rows";
  }
  const base =
    imported === 1
      ? de
        ? "1 Depotumsatz übernommen"
        : "1 Activity row imported"
      : de
        ? `${imported} Depotumsätze übernommen`
        : `${imported} Activity rows imported`;
  return partial
    ? de
      ? `${base} · weiter im nächsten Lauf`
      : `${base} · continuing next run`
    : base;
}
