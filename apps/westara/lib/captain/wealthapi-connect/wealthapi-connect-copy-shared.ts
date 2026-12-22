/** Pure EN/DE copy for WealthAPI broker-rail. */

export type WealthapiConnectCopy = {
  connected: string;
  pending: string;
  error: string;
  lastSynced: (when: string) => string;
  neverSynced: string;
  holen: string;
  disconnect: string;
  disconnectConfirm: string;
  wipeLabel: string;
  integrationsConnected: string;
  integrationsIdle: string;
  sectionTitle: string;
  errorNotDepot: string;
  toastSynced: (n: number) => string;
  toastSyncedPartial: (n: number) => string;
  toastSyncFailed: string;
  toastConnectFailed: string;
  assignTitle: string;
  assignDepot: string;
  assignCash: string;
  assignConfirm: string;
  skipGap: string;
  holenSyncSources: (sources: string) => string;
};

export function buildWealthapiConnectCopy(
  locale: "en" | "de",
): WealthapiConnectCopy {
  const de = locale === "de";
  return {
    connected: de ? "Verbunden" : "Connected",
    pending: de ? "Anmeldung läuft" : "Signing in",
    error: de ? "Fehler" : "Error",
    lastSynced: (when) => (de ? `Zuletzt ${when}` : `Last synced ${when}`),
    neverSynced: de ? "Noch nicht geholt" : "Not fetched yet",
    holen: de ? "Holen" : "Fetch",
    disconnect: de ? "Trennen" : "Disconnect",
    disconnectConfirm: de
      ? "Verbindung trennen? Der Refresh-Token wird gelöscht."
      : "Disconnect? The refresh token is deleted.",
    wipeLabel: de
      ? "Importierte Depotumsätze auf diesem Depot löschen"
      : "Wipe imported Activity on this depot",
    integrationsConnected: de ? "Verbunden" : "Connected",
    integrationsIdle: de ? "Nicht verbunden" : "Not connected",
    sectionTitle: "WealthAPI",
    errorNotDepot: de
      ? "Lege zuerst ein Depot an."
      : "Add a depot account first.",
    toastSynced: (n) =>
      de ? `${n} Depotumsätze übernommen` : `${n} Activity rows imported`,
    toastSyncedPartial: (n) =>
      de
        ? `${n} übernommen — holt beim nächsten Mal weiter`
        : `${n} imported — continuing next run`,
    toastSyncFailed: de ? "Holen fehlgeschlagen" : "Fetch failed",
    toastConnectFailed: de ? "Verbinden fehlgeschlagen" : "Connect failed",
    assignTitle: de ? "Konten zuweisen" : "Assign accounts",
    assignDepot: de ? "Depot" : "Depot",
    assignCash: de
      ? "Verrechnung (Giro, nie Istwerte)"
      : "Cash (Giro, never Actuals)",
    assignConfirm: de ? "Übernehmen" : "Apply",
    skipGap: de
      ? "Offene Stücke ohne Fill — kein erfundener Kauf"
      : "Open qty without a fill — no invented buy",
    holenSyncSources: (sources) =>
      de ? `Holen · ${sources}` : `Fetch · ${sources}`,
  };
}
