/** Live broker inventory rows for Integrations — one row per connection. */

export type IntegrationsDepotKind = "etoro" | "wealthapi" | "ibkr";

export type IntegrationsDepotConnection = {
  accountId?: string;
  status?: string;
  brandLabel?: string;
};

export type IntegrationsDepotPayload = {
  liveCount?: number;
  connections?: IntegrationsDepotConnection[];
};

export type IntegrationsDepotRow = {
  kind: IntegrationsDepotKind;
  title: string;
  status: string;
  accountId: string;
};

export type IntegrationsDepotRowLabels = {
  etoroTitle: string;
  etoroStatus: string;
  wealthapiFallback: string;
  wealthapiStatus: string;
  ibkrTitle: string;
  ibkrStatus: string;
};

function liveConnections(
  payload: IntegrationsDepotPayload | undefined,
): IntegrationsDepotConnection[] {
  if (!payload || (payload.liveCount ?? 0) <= 0) return [];
  return (payload.connections ?? []).filter((row) => {
    if (row.status !== "active" && row.status !== "error") return false;
    return Boolean(row.accountId?.trim());
  });
}

function pushLiveRows(
  rows: IntegrationsDepotRow[],
  kind: IntegrationsDepotKind,
  payload: IntegrationsDepotPayload | undefined,
  status: string,
  titleFor: (row: IntegrationsDepotConnection) => string,
) {
  for (const row of liveConnections(payload)) {
    const accountId = row.accountId?.trim();
    if (!accountId) continue;
    const title = titleFor(row).trim();
    if (!title) continue;
    rows.push({ kind, title, status, accountId });
  }
}

/** Map status payloads → inventory rows. Skip connections with no account id. */
export function buildIntegrationsDepotRows(input: {
  etoro?: IntegrationsDepotPayload;
  wealthapi?: IntegrationsDepotPayload;
  ibkr?: IntegrationsDepotPayload;
  labels: IntegrationsDepotRowLabels;
}): IntegrationsDepotRow[] {
  const rows: IntegrationsDepotRow[] = [];
  pushLiveRows(
    rows,
    "etoro",
    input.etoro,
    input.labels.etoroStatus,
    () => input.labels.etoroTitle,
  );
  pushLiveRows(
    rows,
    "wealthapi",
    input.wealthapi,
    input.labels.wealthapiStatus,
    (row) => row.brandLabel?.trim() || input.labels.wealthapiFallback,
  );
  pushLiveRows(
    rows,
    "ibkr",
    input.ibkr,
    input.labels.ibkrStatus,
    () => input.labels.ibkrTitle,
  );
  return rows;
}

export function integrationsDepotRowKey(row: IntegrationsDepotRow): string {
  return `${row.kind}:${row.accountId}`;
}
