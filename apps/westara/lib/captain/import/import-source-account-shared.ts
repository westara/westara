/** File identity for a broker depot export. Client-safe. No IBAN. */

export type ImportSourceAccount = {
  /** Depot number from the file preamble or filename. */
  depotNumber?: string;
  /** Depotinhaber, when the export names one. */
  holder?: string;
  /** Last 4 of the settlement IBAN. Used for matching only. */
  ibanLast4?: string;
  /** Inclusive period start, YYYY-MM-DD. */
  periodFrom?: string;
  /** Inclusive period end, YYYY-MM-DD. */
  periodTo?: string;
};

function germanDateToIso(raw: string): string | undefined {
  const match = raw.trim().match(/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/);
  if (!match) return undefined;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return undefined;
  return `${String(year)}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function cellValue(cells: string[], label: string): string | undefined {
  for (let index = 0; index < cells.length - 1; index += 1) {
    if (cells[index]?.toLowerCase() !== label) continue;
    const value = cells[index + 1]?.trim();
    if (value) return value;
  }
  return undefined;
}

function depotNumberFromFilename(
  filename: string | undefined,
): string | undefined {
  if (!filename) return undefined;
  const match = filename.match(/(\d{5,})/);
  return match?.[1];
}

/**
 * Volksbank Depotumsatzanzeige preamble:
 * `Konto;DE…;;;Depot;12340042` and `Depotinhaber;…`.
 */
export function parseVolksbankSourceAccount(
  text: string,
  filename?: string,
): ImportSourceAccount | null {
  const lines = text.split(/\r?\n/).slice(0, 40);
  let depotNumber: string | undefined;
  let holder: string | undefined;
  let ibanLast4: string | undefined;
  let periodFrom: string | undefined;
  let periodTo: string | undefined;

  for (const line of lines) {
    const cells = line.split(";").map((cell) => cell.trim());
    const depot = cellValue(cells, "depot")?.replace(/\s/g, "");
    if (depot && /^\d{4,}$/.test(depot)) depotNumber = depot;

    const namedHolder = cellValue(cells, "depotinhaber");
    if (namedHolder && namedHolder.length > 1 && namedHolder.length <= 80) {
      holder = namedHolder.replace(/\s+/g, " ");
    }

    const account = cellValue(cells, "konto")?.replace(/\s/g, "");
    if (account && /^[A-Za-z]{2}\d{2}[A-Za-z0-9]{8,}$/.test(account)) {
      ibanLast4 = account.slice(-4).toUpperCase();
    }

    const from = cellValue(cells, "zeitraum von");
    if (from) periodFrom = germanDateToIso(from) ?? periodFrom;
    const to = cellValue(cells, "zeitraum bis");
    if (to) periodTo = germanDateToIso(to) ?? periodTo;
  }

  if (!depotNumber) depotNumber = depotNumberFromFilename(filename);

  if (!depotNumber && !holder && !periodFrom && !periodTo && !ibanLast4) {
    return null;
  }

  return {
    depotNumber,
    holder,
    ibanLast4,
    periodFrom,
    periodTo,
  };
}

export function parseImportSourceAccount(
  raw: unknown,
): ImportSourceAccount | undefined {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return undefined;
  const record = raw as Record<string, unknown>;
  const text = (key: string, max: number) => {
    const value = record[key];
    if (typeof value !== "string") return undefined;
    const trimmed = value.trim();
    if (!trimmed || trimmed.length > max) return undefined;
    return trimmed;
  };
  const iso = (key: string) => {
    const value = text(key, 10);
    return value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? value : undefined;
  };
  const depotNumber = text("depotNumber", 32);
  const holder = text("holder", 80);
  const ibanLast4 = text("ibanLast4", 4)?.toUpperCase();
  const periodFrom = iso("periodFrom");
  const periodTo = iso("periodTo");
  if (!depotNumber && !holder && !ibanLast4 && !periodFrom && !periodTo) {
    return undefined;
  }
  return {
    depotNumber:
      depotNumber && /^\d{4,}$/.test(depotNumber) ? depotNumber : undefined,
    holder,
    ibanLast4:
      ibanLast4 && /^[A-Z0-9]{4}$/.test(ibanLast4) ? ibanLast4 : undefined,
    periodFrom,
    periodTo,
  };
}
