/** Pure EN/DE copy for eToro connect — short, no trailing period on chips. */

import { classifyEtoroConnectError } from "@/lib/captain/etoro-connect/etoro-connect-error-shared";
import type { CaptainResultModel } from "@/lib/captain/toast/captain-result-toast-shared";

export type EtoroConnectSyncToastSample = {
  symbol: string;
  type: string;
};

export type EtoroConnectSyncToastInput = {
  imported: number;
  cashAccounts?: number;
  sample?: EtoroConnectSyncToastSample | null;
};

const ETORO_TOAST_TYPE_DE: Record<string, string> = {
  buy: "Kauf",
  sell: "Verkauf",
  dividend: "Dividende",
  transfer_in: "Einzahlung",
  transfer_out: "Auszahlung",
  stock_split: "Aktiensplit",
  fee: "Gebühr",
  opening_balance: "Eröffnungssaldo",
};

const ETORO_TOAST_TYPE_EN: Record<string, string> = {
  buy: "Buy",
  sell: "Sell",
  dividend: "Dividend",
  transfer_in: "Transfer in",
  transfer_out: "Transfer out",
  stock_split: "Stock split",
  fee: "Fee",
  opening_balance: "Opening balance",
};

export function etoroConnectSyncToastInput(result: {
  imported: number;
  cashAccounts?: number;
  importedSample?: EtoroConnectSyncToastSample | null;
}): EtoroConnectSyncToastInput {
  return {
    imported: result.imported,
    cashAccounts: result.cashAccounts ?? 0,
    sample: result.importedSample ?? null,
  };
}

export function etoroConnectSyncTradeCount(
  input: EtoroConnectSyncToastInput,
): number {
  const cash = Math.max(0, Math.trunc(input.cashAccounts ?? 0));
  const total = Math.max(0, Math.trunc(input.imported));
  return Math.max(0, total - cash);
}

export function formatEtoroConnectSyncedToast(
  locale: "en" | "de",
  input: EtoroConnectSyncToastInput,
  partial = false,
): string {
  const cash = Math.max(0, Math.trunc(input.cashAccounts ?? 0));
  const trades = etoroConnectSyncTradeCount(input);
  const de = locale === "de";
  const types = de ? ETORO_TOAST_TYPE_DE : ETORO_TOAST_TYPE_EN;
  const parts: string[] = [];
  if (trades === 1) {
    const symbol = input.sample?.symbol?.trim() ?? "";
    const typeLabel = input.sample?.type
      ? (types[input.sample.type] ?? input.sample.type)
      : "";
    if (symbol && typeLabel) {
      parts.push(
        de
          ? `1 Depotumsatz übernommen · ${symbol} ${typeLabel}`
          : `1 Activity row imported · ${symbol} ${typeLabel}`,
      );
    } else {
      parts.push(de ? "1 Depotumsatz übernommen" : "1 Activity row imported");
    }
  } else if (trades > 1) {
    parts.push(
      de
        ? `${trades} Depotumsätze übernommen`
        : `${trades} Activity rows imported`,
    );
  }
  if (cash === 1) {
    parts.push(de ? "eToro-Saldo übernommen" : "eToro cash updated");
  } else if (cash > 1) {
    parts.push(
      de
        ? `${cash} eToro-Salden übernommen`
        : `${cash} eToro cash balances updated`,
    );
  }
  const base =
    parts.length > 0
      ? parts.join(" · ")
      : de
        ? "eToro aktuell"
        : "eToro up to date";
  if (!partial) return base;
  return de
    ? `${base} — Verlauf läuft beim nächsten Holen weiter`
    : `${base} — history continues on the next Holen`;
}

/** Result card for a Holen. Keeps the joined string for callers that still need it. */
export function buildEtoroConnectSyncedModel(
  locale: "en" | "de",
  input: EtoroConnectSyncToastInput,
  partial = false,
): CaptainResultModel {
  const de = locale === "de";
  const cash = Math.max(0, Math.trunc(input.cashAccounts ?? 0));
  const trades = etoroConnectSyncTradeCount(input);
  const types = de ? ETORO_TOAST_TYPE_DE : ETORO_TOAST_TYPE_EN;
  const empty = trades === 0 && cash === 0;
  const title = empty
    ? de
      ? "eToro aktuell"
      : "eToro up to date"
    : de
      ? "eToro aktualisiert"
      : "eToro updated";

  let hero: CaptainResultModel["hero"];
  let support: string | undefined;
  const facts: CaptainResultModel["facts"] = [];
  if (trades > 0) {
    hero = {
      figure: String(trades),
      label: de
        ? trades === 1
          ? "Depotumsatz übernommen"
          : "Depotumsätze übernommen"
        : trades === 1
          ? "activity row imported"
          : "activity rows imported",
    };
    const symbol = input.sample?.symbol?.trim() ?? "";
    const typeLabel = input.sample?.type
      ? (types[input.sample.type] ?? input.sample.type)
      : "";
    if (trades === 1 && symbol && typeLabel) {
      support = `${symbol} ${typeLabel}`;
    }
  }
  if (cash > 0) {
    if (!hero) {
      hero = {
        figure: String(cash),
        label: de
          ? cash === 1
            ? "eToro-Saldo übernommen"
            : "eToro-Salden übernommen"
          : cash === 1
            ? "eToro cash updated"
            : "eToro cash balances updated",
      };
    } else {
      facts.push({
        label: de ? "eToro-Saldo" : "eToro cash",
        value: String(cash),
      });
    }
  }

  return {
    tone: partial ? "warning" : "success",
    title,
    hero,
    support,
    facts,
    notes: partial
      ? [
          de
            ? "Verlauf läuft beim nächsten Holen weiter"
            : "History continues on the next Holen",
        ]
      : undefined,
  };
}

export type EtoroConnectCopy = {
  sectionTitle: string;
  statusNotConnected: string;
  statusConnected: string;
  statusError: string;
  connectCta: string;
  testConnection: string;
  connectAndSync: string;
  syncNow: string;
  disconnect: string;
  neverWrite: string;
  publicKey: string;
  privateKey: string;
  publicKeyHelper: string;
  privateKeyHint: string;
  stepsTitle: string;
  guideSteps: string[];
  stepKeys: string;
  ipNotNeeded: string;
  helpLink: string;
  keysExternal: string;
  testFirst: string;
  fingerprint: string;
  lastSynced: string;
  openGap: string;
  skippedNotImported: string;
  skippedHintCopy: string;
  skippedHintLeverage: string;
  skippedHintShorts: string;
  skippedUnmappedLine: (n: number) => string;
  confirm: string;
  cancel: string;
  wipeLabel: string;
  toastConnected: string;
  toastTestOk: string;
  toastDisconnected: string;
  toastDisconnectedWiped: (n: number) => string;
  toastSynced: (input: EtoroConnectSyncToastInput) => string;
  toastSyncFailed: string;
  integrationsIdle: string;
  integrationsConnected: string;
  holenTooltip: string;
  holenSyncSources: (sources: string) => string;
  toastConnectFailed: string;
  toastSyncedPartial: (input: EtoroConnectSyncToastInput) => string;
  loading: string;
  neverSynced: string;
  statusLoadFailed: string;
  statusRetry: string;
  errorWriteKey: string;
  errorReadScope: string;
  errorDemoKey: string;
  errorInvalidKey: string;
  errorNotDepot: string;
  errorAlreadyLinked: string;
  errorDisabled: string;
  errorEncryption: string;
  errorMigration: string;
  errorForbidden: string;
  errorRateLimited: string;
  errorVendor: string;
  errorKeysRejected: string;
  lastErrorGeneric: string;
  lastErrorPartial: string;
  lastErrorDisabled: string;
  lastErrorBusy: string;
  disconnectTitle: string;
  disconnectDescription: string;
  wipeImportsHint: string;
  syncNowCash: string;
  cashShellHint: string;
  copyShellHint: string;
  toastCashScopeSkipped: string;
  toastCashEmpty: string;
  toastCashFailed: string;
  toastCashUnsupported: string;
  syncedModel: (
    input: EtoroConnectSyncToastInput,
    partial?: boolean,
  ) => CaptainResultModel;
};

export function buildEtoroConnectCopy(locale: "en" | "de"): EtoroConnectCopy {
  if (locale === "de") {
    return {
      sectionTitle: "eToro",
      statusNotConnected: "Nicht verbunden",
      statusConnected: "Verbunden",
      statusError: "Fehler",
      connectCta: "eToro verbinden",
      testConnection: "Verbindung testen",
      connectAndSync: "Verbinden & holen",
      syncNow: "Depot holen",
      disconnect: "Trennen",
      neverWrite: "Nur Lesen — nie Schreiben",
      publicKey: "Öffentlicher Schlüssel",
      privateKey: "Privater Schlüssel",
      publicKeyHelper:
        "eToro Web → Einstellungen → Trading → API-Schlüsselverwaltung → Lesen",
      privateKeyHint: "Erscheint nur einmal beim Erstellen",
      stepsTitle: "API-Schlüssel erstellen",
      guideSteps: [
        "In eToro im Web anmelden — nicht in der App. Fehlt API-Schlüsselverwaltung, zuerst verifizieren",
        "Einstellungen → Trading → API-Schlüsselverwaltung → API-Schlüssel erstellen",
        "Umgebung Real, nur Lesen — nie Schreiben. Kontotyp Haupt. Demo-Schlüssel werden abgelehnt",
        "Öffentlichen und privaten Schlüssel sofort kopieren. Der private Schlüssel erscheint nur einmal",
      ],
      stepKeys: "Öffentlichen Schlüssel und privaten Schlüssel einfügen",
      ipNotNeeded: "Keine IP-Freigabe nötig",
      helpLink: "Schlüssel anlegen",
      keysExternal: "API-Schlüsselverwaltung öffnen",
      testFirst: "Zuerst testen — erst dann verbinden",
      fingerprint: "Konto",
      lastSynced: "Zuletzt synchronisiert",
      openGap: "Offene Positionen weichen vom Verlauf ab",
      skippedNotImported: "Nicht übernommen",
      skippedHintCopy: "CopyTrader",
      skippedHintLeverage: "Hebel",
      skippedHintShorts: "Shorts",
      skippedUnmappedLine: (n) =>
        n === 1
          ? "1 Position ohne Symbol übersprungen"
          : `${n} Positionen ohne Symbol übersprungen`,
      confirm: "Verbinden",
      cancel: "Abbrechen",
      wipeLabel: "Importierte eToro-Zeilen in diesem Depot löschen",
      toastConnected: "eToro verbunden",
      toastTestOk: "Verbindung bestätigt",
      toastDisconnected: "eToro getrennt",
      toastDisconnectedWiped: (n) =>
        n === 1
          ? "Getrennt — 1 importierte Zeile entfernt"
          : `Getrennt — ${n} importierte Zeilen entfernt`,
      toastSynced: (input) => formatEtoroConnectSyncedToast("de", input),
      toastSyncFailed: "Holen fehlgeschlagen",
      integrationsIdle: "Nicht verbunden",
      integrationsConnected: "Verbunden",
      holenTooltip: "eToro",
      holenSyncSources: (sources) => `Holen ${sources}`,
      toastConnectFailed: "Verbinden fehlgeschlagen",
      toastSyncedPartial: (input) =>
        formatEtoroConnectSyncedToast("de", input, true),
      loading: "Laden",
      neverSynced: "Noch nicht",
      statusLoadFailed: "Status nicht geladen",
      statusRetry: "Erneut versuchen",
      errorWriteKey:
        "Dieser Schlüssel darf handeln. In eToro nur Lesen wählen — nie Schreiben",
      errorReadScope: "Dieser Schlüssel kann das reale Depot nicht lesen",
      errorDemoKey: "Demo-Schlüssel werden nicht unterstützt",
      errorInvalidKey: "Schlüssel bei eToro nicht bestätigt",
      errorNotDepot: "eToro verbindet nur ein Depot",
      errorAlreadyLinked:
        "Dieses eToro-Konto ist schon mit einem Depot verbunden",
      errorDisabled: "eToro-Connect ist hier aus — CSV-Import nutzen",
      errorEncryption: "Verschlüsselung fehlt (INTEGRATION_SECRETS_KEY)",
      errorMigration: "Datenbank-Migration 0101 fehlt — pnpm db:migrate",
      errorForbidden: "Nur Lesen — der Inhaber muss die Rolle ändern",
      errorRateLimited: "eToro hat gedrosselt — kurz warten",
      errorVendor: "eToro nicht erreichbar — später erneut",
      errorKeysRejected: "eToro hat die Schlüssel abgelehnt",
      lastErrorGeneric: "Holen fehlgeschlagen",
      lastErrorPartial: "Langer Verlauf — nächster Lauf setzt fort",
      lastErrorDisabled: "eToro-Connect ist aus",
      lastErrorBusy: "Holen läuft bereits",
      disconnectTitle: "eToro trennen",
      disconnectDescription:
        "Schlüssel werden gelöscht. Verlauf bleibt, außer du wählst Löschen",
      wipeImportsHint: "Nur eToro-Zeilen in diesem Depot — manuelle bleiben",
      syncNowCash: "Giro holen",
      cashShellHint: "Stand von eToro",
      copyShellHint: "CopyTrader-Buch — getrennt vom Hauptdepot",
      toastCashScopeSkipped:
        "Giro übersprungen — dieser Leseschlüssel kann eToro-Guthaben nicht lesen",
      toastCashEmpty: "Kein eToro-Guthaben auf diesem Schlüssel",
      toastCashFailed:
        "Giro-Stand fehlgeschlagen — Depot-Holen war erfolgreich",
      toastCashUnsupported: "eToro-Cash-Währung wird hier nicht geführt",
      syncedModel: (input, partial = false) =>
        buildEtoroConnectSyncedModel("de", input, partial),
    };
  }
  return {
    sectionTitle: "eToro",
    statusNotConnected: "Not connected",
    statusConnected: "Connected",
    statusError: "Error",
    connectCta: "Connect eToro",
    testConnection: "Test connection",
    connectAndSync: "Connect & fetch",
    syncNow: "Fetch depot",
    disconnect: "Disconnect",
    neverWrite: "Read only — never Write",
    publicKey: "Public key",
    privateKey: "Private key",
    publicKeyHelper:
      "eToro web → Settings → Trading → API Key Management → Read",
    privateKeyHint: "Shown only once when you create the key",
    stepsTitle: "Create New Key",
    guideSteps: [
      "Log in on eToro web — not the app. If API Key Management is missing, finish verification first",
      "Settings → Trading → API Key Management → Create New Key",
      "Environment Real, permissions Read only — never Write. Account type Main. Demo keys are rejected",
      "Copy the Public key and Private key immediately. The private key is shown once",
    ],
    stepKeys: "Paste the Public key and the Private key",
    ipNotNeeded: "You do not need to whitelist an IP",
    helpLink: "How to create keys",
    keysExternal: "Open API Key Management",
    testFirst: "Test first — then connect",
    fingerprint: "Account",
    lastSynced: "Last synced",
    openGap: "Open positions differ from Activity",
    skippedNotImported: "Not imported",
    skippedHintCopy: "CopyTrader",
    skippedHintLeverage: "Leverage",
    skippedHintShorts: "Shorts",
    skippedUnmappedLine: (n) =>
      n === 1 ? "1 row skipped — no symbol" : `${n} rows skipped — no symbol`,
    confirm: "Connect",
    cancel: "Cancel",
    wipeLabel: "Delete imported eToro rows on this depot",
    toastConnected: "eToro connected",
    toastTestOk: "Connection verified",
    toastDisconnected: "eToro disconnected",
    toastDisconnectedWiped: (n) =>
      n === 1
        ? "Disconnected — 1 imported row removed"
        : `Disconnected — ${n} imported rows removed`,
    toastSynced: (input) => formatEtoroConnectSyncedToast("en", input),
    toastSyncFailed: "Fetch failed",
    integrationsIdle: "Not connected",
    integrationsConnected: "Connected",
    holenTooltip: "eToro",
    holenSyncSources: (sources) => `Fetch ${sources}`,
    toastConnectFailed: "Could not connect eToro",
    toastSyncedPartial: (input) =>
      formatEtoroConnectSyncedToast("en", input, true),
    loading: "Loading",
    neverSynced: "Not yet",
    statusLoadFailed: "Could not load status",
    statusRetry: "Try again",
    errorWriteKey:
      "This key can trade. In eToro choose Read only — never Write",
    errorReadScope: "This key cannot read the real portfolio",
    errorDemoKey: "Demo keys are not supported",
    errorInvalidKey: "Could not validate those keys with eToro",
    errorNotDepot: "eToro connects only to a Depot account",
    errorAlreadyLinked:
      "This eToro account is already connected to another depot",
    errorDisabled: "eToro connect is off on this instance — use CSV import",
    errorEncryption: "Server encryption is not configured",
    errorMigration: "Database is missing migration 0101 — run pnpm db:migrate",
    errorForbidden: "Read-only household role — ask the owner to change access",
    errorRateLimited: "eToro rate-limited the request — try again shortly",
    errorVendor: "Could not reach eToro — try again",
    errorKeysRejected: "eToro rejected those keys",
    lastErrorGeneric: "Fetch failed",
    lastErrorPartial: "Large history — continuing on the next run",
    lastErrorDisabled: "eToro connect is off",
    lastErrorBusy: "Fetch already running",
    disconnectTitle: "Disconnect eToro",
    disconnectDescription:
      "Keys are deleted. Activity stays unless you choose to wipe",
    wipeImportsHint: "eToro rows on this depot only — manual entries stay",
    syncNowCash: "Fetch cash",
    cashShellHint: "Snapshot from eToro",
    copyShellHint: "CopyTrader book — separate from the main depot",
    toastCashScopeSkipped:
      "Cash skipped — this Read key cannot read eToro cash balances",
    toastCashEmpty: "No eToro cash on this key",
    toastCashFailed: "Cash snapshot failed — depot Holen succeeded",
    toastCashUnsupported: "eToro Cash currency is not booked here",
    syncedModel: (input, partial = false) =>
      buildEtoroConnectSyncedModel("en", input, partial),
  };
}

export type EtoroConnectLastErrorDisplay = {
  text: string;
  severity: "soft" | "hard";
};

export type EtoroConnectSkipBuckets = {
  copy: number;
  leverage: number;
  cfd: number;
};

/** Visible skip line: what Holen did not book (Copy / leverage / shorts). */
export function etoroConnectSkippedLine(
  counts: EtoroConnectSkipBuckets,
  copy: Pick<
    EtoroConnectCopy,
    | "skippedNotImported"
    | "skippedHintCopy"
    | "skippedHintLeverage"
    | "skippedHintShorts"
  >,
): string | null {
  const parts: string[] = [];
  if (counts.copy > 0) parts.push(`${copy.skippedHintCopy} ${counts.copy}`);
  if (counts.leverage > 0) {
    parts.push(`${copy.skippedHintLeverage} ${counts.leverage}`);
  }
  if (counts.cfd > 0) parts.push(`${copy.skippedHintShorts} ${counts.cfd}`);
  if (parts.length === 0) return null;
  return `${copy.skippedNotImported}: ${parts.join(" · ")}`;
}

export function etoroConnectCashSkipToast(
  cashSkipReason: string | null | undefined,
  copy: EtoroConnectCopy,
): string | null {
  if (cashSkipReason === "scope") return copy.toastCashScopeSkipped;
  if (cashSkipReason === "error") return copy.toastCashFailed;
  if (cashSkipReason === "unsupported") return copy.toastCashUnsupported;
  return null;
}

/** Map persisted last_error — never show SCREAMING_SNAKE. */
export function mapEtoroConnectLastError(
  lastError: string | null | undefined,
  copy: EtoroConnectCopy,
): EtoroConnectLastErrorDisplay | null {
  const raw = lastError?.trim() ?? "";
  if (!raw) return null;

  const classified = classifyEtoroConnectError(raw);
  if (
    classified.code === "UNKNOWN" &&
    raw.length <= 120 &&
    !/^[A-Z][A-Z0-9_]{2,}$/.test(raw)
  ) {
    return { text: raw, severity: "hard" };
  }
  return { text: copy[classified.uiKey], severity: classified.severity };
}

/** Map connect/sync HTTP errors from `code` (status is a fallback only). */
export function mapEtoroConnectClientError(
  serverMessage: string | undefined,
  status: number,
  copy: EtoroConnectCopy,
  code?: string,
): string {
  const raw = (code ?? serverMessage ?? "").trim();
  if (raw) {
    return mapEtoroConnectLastError(raw, copy)?.text ?? copy.lastErrorGeneric;
  }
  if (status === 429) return copy.errorRateLimited;
  if (status === 403) return copy.errorForbidden;
  if (status === 409) return copy.errorAlreadyLinked;
  if (status >= 500) return copy.errorVendor;
  return copy.lastErrorGeneric;
}
