/**
 * Art. 9 mask for every MCP read tool (Legal L-142, L-155 option B).
 *
 * Category, payee / counterparty, memo and contract name all go through the
 * existing matcher. A hit drops the line unless this token's Art. 9 consent
 * is on and the row is the token holder's own account. Joint, partner, and
 * other members stay dropped. Rules and contracts stay dropped in v1.
 * A dropped amount is not added to any total, bucket or count. The note
 * follows the grant state and does not say whether a row was unmasked.
 * It carries no count and no amount.
 */

import { redactIbanLikeTokens } from "@/lib/captain/ai/ai-tools-redact-shared";
import {
  isArt9ExcludedCategory,
  matchesArt9CustomLabel,
} from "@/lib/captain/ai/art9-exclusions-shared";
import {
  bankBookingHeadline,
  isGenericBookingType,
  parseBankBookingPayee,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import { excludesFromBudgetTotals } from "@/lib/captain/budget/budget-categories-shared";
import { isContractCadence } from "@/lib/captain/contracts/contracts-shared";
import { contractNextDebitIso } from "@/lib/captain/contracts/contracts-table-shared";

/** Copy version stored on `mcp_oauth_grants.art9_consent_version`. */
export const MCP_ART9_CONSENT_VERSION = "2026-10-23-art9-b-v1";

/**
 * Default note (no Art. 9 consent). Same text whether or not a row was
 * masked, so the note does not reveal a hit. L-155 §E.
 */
/** Card B §5 / L-142 rewrite, L-201 verbatim. One note, no count, no amount. */
export const MCP_ART9_NOTE =
  "Lines that may reveal sensitive data such as health, religion or union membership (Art. 9 GDPR) are hidden, for own and joint accounts. Hidden lines are not counted in any total. Account and wallet balances are shown as they are, even if they include hidden lines. Joint balances stay in the totals. Rules and contracts stay masked. The mask stays on unless you grant a separate consent in Westara for this client.";

export const MCP_ART9_NOTE_DE =
  "Buchungen, die besonders sensible Daten wie Gesundheit, Religion oder Gewerkschaftszugehörigkeit verraten können (Art. 9 DSGVO), sind ausgeblendet – bei eigenen und gemeinsamen Konten. Ausgeblendete Buchungen zählen in keiner Summe. Konto- und Bargeldsalden werden unverändert angezeigt, auch wenn sie ausgeblendete Buchungen enthalten. Gemeinsame Salden bleiben in den Summen. Regeln und Verträge bleiben maskiert. Die Maskierung bleibt an, solange du in Westara keine gesonderte Freigabe für diesen Client erteilst.";

/** Note when this token's Art. 9 consent is active. Card B §5 / L-142. */
export const MCP_ART9_NOTE_CONSENT =
  "Under your Art. 9 consent, sensitive lines from your own accounts may be included for this client. Sensitive lines from joint accounts stay hidden and are not counted in any total. Account and wallet balances are shown as they are, even if they include hidden lines. Joint balances stay in the totals. Rules and contracts stay masked even with this consent.";

export const MCP_ART9_NOTE_CONSENT_DE =
  "Mit deiner Art.-9-Freigabe können sensible Buchungen deiner eigenen Konten für diesen Client enthalten sein. Sensible Buchungen gemeinsamer Konten bleiben ausgeblendet und zählen in keiner Summe. Konto- und Bargeldsalden werden unverändert angezeigt, auch wenn sie ausgeblendete Buchungen enthalten. Gemeinsame Salden bleiben in den Summen. Regeln und Verträge bleiben auch mit dieser Freigabe maskiert.";

export type McpArt9Projection = {
  /** Show Art. 9 hits on rows the actor owns. Joint stays hidden. */
  unmaskOwn?: boolean;
  /** German note when the value starts with `de`. Otherwise English. */
  locale?: string | null;
};

/** Grant-state note. No count and no amount. */
export function mcpArt9ResponseNote(options?: McpArt9Projection): string {
  const de = options?.locale?.toLowerCase().startsWith("de") === true;
  if (options?.unmaskOwn) {
    return de ? MCP_ART9_NOTE_CONSENT_DE : MCP_ART9_NOTE_CONSENT;
  }
  return de ? MCP_ART9_NOTE_DE : MCP_ART9_NOTE;
}

/**
 * True only when the stored flag, the consent timestamp, and the absence of
 * a withdrawal all hold, and the grant is not revoked.
 */
export function mcpArt9ConsentActive(input: {
  includeArt9: boolean;
  consentedAt: Date | string | null | undefined;
  withdrawnAt: Date | string | null | undefined;
  revokedAt?: Date | string | null | undefined;
}): boolean {
  if (!input.includeArt9) return false;
  if (input.consentedAt == null || input.consentedAt === "") return false;
  if (input.withdrawnAt != null && input.withdrawnAt !== "") return false;
  if (input.revokedAt != null && input.revokedAt !== "") return false;
  return true;
}

const BOOK_FIELD_PREFIX = "enc:book:v1:";

/**
 * SEPA structured-remittance codes. The counterparty is the text before the
 * first code; the code and everything after it is the memo.
 *
 * `CODE+`, `CODE:`, and `/CODE/` match anywhere and in any case, including
 * when `-`, `_`, `/`, or `.` is glued on, or when the code is glued to the
 * name (`MeierSVWZ+`).
 */
const SEPA_CODE =
  "EREF|MREF|CRED|SVWZ|ABWA|KREF|ABWE|PURP|COAM|OAMT|SQTP|BIC|IBAN";

const SEPA_TAIL = new RegExp(`(?:${SEPA_CODE})[+:]|/(?:${SEPA_CODE})/`, "i");

/** Separators left on the name when the code was glued to it. */
const SEPA_PREFIX_TRAIL = /[\s,;./_|-]+$/;

export function roundMcpAmount(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

/** True when this text would reveal an Art. 9 category. */
export function mcpTextHitsArt9(value: string | null | undefined): boolean {
  if (typeof value !== "string") return false;
  const trimmed = value.trim();
  if (!trimmed) return false;
  return isArt9ExcludedCategory(trimmed) || matchesArt9CustomLabel(trimmed);
}

export function mcpRecordHitsArt9(
  fields: readonly (string | null | undefined)[],
): boolean {
  return fields.some((field) => mcpTextHitsArt9(field));
}

/**
 * A sealed book field that did not decrypt. Fail closed: the plaintext
 * might be a payee or memo, and a miss is not allowed.
 */
export function mcpUnreadableBookField(
  raw: string | null | undefined,
  revealed: string | null | undefined,
): boolean {
  if (typeof raw !== "string" || !raw.startsWith(BOOK_FIELD_PREFIX)) {
    return false;
  }
  if (revealed == null || revealed.trim() === "") return true;
  return revealed.startsWith(BOOK_FIELD_PREFIX);
}

/** Counterparty label returned when the booking has no name. */
export const MCP_PAYEE_UNKNOWN = "Unknown";

/** Hard cap so a remittance dump cannot fill the tool payload. */
const MCP_PAYEE_MAX = 80;

/**
 * A full card number written in groups (`4111 1111 1111 1111`,
 * `4111-1111-1111-1111`): 13–19 digits with single spaces or dashes.
 * Unbroken runs of 10+ digits are already masked by redactIbanLikeTokens.
 */
const MCP_CARD_NUMBER_LIKE = /\b\d(?:[ -]?\d){12,18}\b/g;

/**
 * Counterparty name only.
 *
 * An empty bank counterpart is stored as the purpose text, so the name is
 * the booking headline (the title before a memo), not the raw remittance.
 * A SEPA code (`CODE+`, `CODE:`, `/CODE/`) matches at any position. Whatever
 * follows is dropped, and a separator glued to the end of the name (`-`,
 * `_`, `/`, `.`, comma, semicolon) is dropped with it. No name becomes
 * "Unknown". The result is at most 80 characters. A leftover that is still
 * a long reference is "Unknown" rather than the first 80 characters of it.
 */
export function cleanMcpCounterpartyPayee(payee: string): string {
  const stored = parseBankBookingPayee(payee);
  const source = (stored.title || stored.memo || "").trim();
  if (!source) return MCP_PAYEE_UNKNOWN;
  const headline = bankBookingHeadline(source).replace(/\s+/g, " ").trim();
  const collapsed = (headline || source).replace(/\s+/g, " ").trim();
  const match = SEPA_TAIL.exec(collapsed);
  const stripped = (
    match
      ? collapsed.slice(0, match.index).replace(SEPA_PREFIX_TRAIL, "")
      : collapsed
  ).trim();
  const named = redactIbanLikeTokens(stripped)
    .replace(MCP_CARD_NUMBER_LIKE, "[account]")
    .trim();
  const nameOnly = named
    .replace(/\[account\]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!nameOnly || isGenericBookingType(nameOnly)) return MCP_PAYEE_UNKNOWN;
  if (named.length <= MCP_PAYEE_MAX) return named;
  if (/\d{5,}/.test(nameOnly)) return MCP_PAYEE_UNKNOWN;
  return named.slice(0, MCP_PAYEE_MAX).trim() || MCP_PAYEE_UNKNOWN;
}

function withArt9Note<T extends object>(
  value: T,
  options?: McpArt9Projection,
): T & { note: string } {
  return { ...value, note: mcpArt9ResponseNote(options) };
}

/**
 * Drop a matcher hit unless own-account unmask is on for this row.
 * `allowUnmask` is false for rules and contracts (no account in v1).
 * A decrypt failure always drops.
 */
function dropArt9Hit(
  hit: boolean,
  row: { forceMask?: boolean; ownedByActor?: boolean },
  options: McpArt9Projection | undefined,
  allowUnmask: boolean,
): boolean {
  if (row.forceMask) return true;
  if (!hit) return false;
  if (!allowUnmask || options?.unmaskOwn !== true) return true;
  return row.ownedByActor !== true;
}

export type McpTransactionSource = {
  /** Booking id — used only to seal the Card B `after` cursor. */
  id?: string;
  /** Insert time ISO — Card B newest-first keyset with `id` and `date`. */
  createdAt?: string;
  date: string;
  payee: string;
  notes?: string | null;
  bankPayee?: string | null;
  amount: number;
  flow: string;
  category: string;
  accountName: string | null;
  accountLast4: string | null;
  /** Plaintext import memo. Not part of the public row. */
  importNote?: string | null;
  /** Sealed payee, memo or account name that did not decrypt. Fail closed. */
  forceMask?: boolean;
  /**
   * Token holder's own account (`mine` / `unassigned`) or a booking with
   * no account that belongs to them. Joint is false.
   */
  ownedByActor?: boolean;
};

export type McpTransactionProjection = {
  /** Internal — stripped before the public MCP JSON. */
  id?: string;
  /** Internal — stripped before the public MCP JSON. */
  createdAt?: string;
  date: string;
  payee: string;
  amount: number;
  flow: string;
  category: string;
  accountName: string | null;
  accountLast4: string | null;
};

/**
 * `list_transactions`. Matching rows are omitted unless own-account consent
 * applies. Their amounts are not summed. Safe payees are the cleaned
 * counterparty only. The note follows the grant, not the rows.
 */
export function projectMcpTransactions(
  rows: readonly McpTransactionSource[],
  options?: McpArt9Projection,
): {
  rows: McpTransactionProjection[];
  note: string;
} {
  const safe: McpTransactionProjection[] = [];
  for (const row of rows) {
    if (
      dropArt9Hit(
        mcpRecordHitsArt9([
          row.category,
          row.payee,
          row.notes,
          row.bankPayee,
          row.importNote,
          row.accountName,
        ]),
        row,
        options,
        true,
      )
    ) {
      continue;
    }
    const accountName = row.accountName
      ? redactIbanLikeTokens(row.accountName)
      : null;
    safe.push({
      ...(row.id ? { id: row.id } : {}),
      ...(row.createdAt ? { createdAt: row.createdAt } : {}),
      date: row.date,
      payee: cleanMcpCounterpartyPayee(row.payee),
      amount: roundMcpAmount(row.amount),
      flow: row.flow,
      category: row.category,
      accountName,
      accountLast4: row.accountLast4,
    });
  }
  return withArt9Note({ rows: safe }, options);
}

/**
 * Shown rows only, then the page.
 *
 * `fetchBatch` must honour `offset` and a stable order. Masked rows are not
 * an input: `project` drops them before they can fill `limit` or set
 * `truncated`. When `reportTruncation` is set, reading continues until one
 * more shown row exists or the rows end, and `truncated` is that fact.
 * Otherwise the caller does not report a next page, so the scan stops at
 * `limit` shown rows and `truncated` stays false.
 *
 * `countAllShown` keeps reading to the end. `total` is then every shown row,
 * including rows past the cap. Without it, `total` is the page length.
 */
export async function collectMcpShownPage<TRaw, TShown>(input: {
  limit: number;
  batchSize: number;
  reportTruncation: boolean;
  countAllShown?: boolean;
  fetchBatch: (offset: number, batchSize: number) => Promise<readonly TRaw[]>;
  project: (
    batch: readonly TRaw[],
  ) => Promise<readonly TShown[]> | readonly TShown[];
}): Promise<{ rows: TShown[]; truncated: boolean; total: number }> {
  const page: TShown[] = [];
  const limit = Math.max(0, input.limit);
  const batchSize = Math.max(1, input.batchSize);
  let offset = 0;
  let counted = 0;

  const needsAnotherBatch = () => {
    if (input.countAllShown) return true;
    return input.reportTruncation ? counted <= limit : counted < limit;
  };

  while (needsAnotherBatch()) {
    const batch = await input.fetchBatch(offset, batchSize);
    if (batch.length === 0) break;
    for (const row of await input.project(batch)) {
      if (page.length < limit) page.push(row);
      counted += 1;
    }
    offset += batch.length;
    if (batch.length < batchSize) break;
  }

  const over = counted > limit;
  return {
    rows: page,
    truncated: input.reportTruncation && over,
    total: input.countAllShown ? counted : page.length,
  };
}

export type McpBudgetCategorySource = {
  category: string;
  flow: string;
  planned: number;
  actual: number;
};

export type McpBudgetCategoryProjection = {
  category: string;
  flow: string;
  planned: number;
  actual: number;
  variance: number;
};

/**
 * Totals of the rows that are actually shown. Masked lines are not an input.
 */
export function mcpShownBudgetTotals(
  rows: readonly McpBudgetCategoryProjection[],
): { planned: number; actual: number; variance: number } {
  const planned = roundMcpAmount(
    rows.reduce((sum, row) => sum + row.planned, 0),
  );
  const actual = roundMcpAmount(rows.reduce((sum, row) => sum + row.actual, 0));
  const variance = roundMcpAmount(
    rows.reduce((sum, row) => sum + row.variance, 0),
  );
  return { planned, actual, variance };
}

/**
 * `get_budget_summary`. Adds variance and sorts. It does not add a bucket.
 *
 * Art. 9 categories are dropped here only when own-account consent is off.
 * With `unmaskOwn`, trust rows from {@link accumulateMcpBudgetLines}: own
 * Art. 9 categories may remain, and joint hits are already gone.
 */
export function foldMcpBudgetCategories(
  rows: readonly McpBudgetCategorySource[],
  options?: McpArt9Projection,
): McpBudgetCategoryProjection[] {
  const dropArt9Categories = options?.unmaskOwn !== true;
  const open = new Map<
    string,
    { category: string; flow: string; planned: number; actual: number }
  >();

  for (const row of rows) {
    if (excludesFromBudgetTotals(row)) continue;
    if (dropArt9Categories && mcpTextHitsArt9(row.category)) continue;
    const key = `${row.flow}::${row.category}`;
    const prev = open.get(key);
    if (prev) {
      prev.planned += row.planned;
      prev.actual += row.actual;
    } else {
      open.set(key, {
        category: row.category,
        flow: row.flow,
        planned: row.planned,
        actual: row.actual,
      });
    }
  }

  const projected: McpBudgetCategoryProjection[] = [...open.values()].map(
    (row) => ({
      category: row.category,
      flow: row.flow,
      planned: roundMcpAmount(row.planned),
      actual: roundMcpAmount(row.actual),
      variance: roundMcpAmount(row.actual - row.planned),
    }),
  );

  projected.sort(
    (a, b) =>
      a.flow.localeCompare(b.flow) ||
      Math.abs(b.variance) - Math.abs(a.variance) ||
      a.category.localeCompare(b.category),
  );
  return projected;
}

export type McpBudgetLine = {
  category: string;
  flow: string;
  planned?: number;
  actual?: number;
  payee?: string | null;
  notes?: string | null;
  bankPayee?: string | null;
  importNote?: string | null;
  accountName?: string | null;
  /** Sealed field that did not decrypt. Fail closed. */
  forceMask?: boolean;
  /** Own-account actual. Plan lines and joint actuals leave this false. */
  ownedByActor?: boolean;
};

/**
 * Split plan lines and actuals before {@link foldMcpBudgetCategories}.
 *
 * A hit on the category, the payee, the memo or the account name is dropped.
 * The amount is not returned, so a pharmacy booked under Groceries cannot
 * stay inside Groceries and cannot be added back into a total.
 * `shownActualCount` counts only actual lines that stay.
 */
export function accumulateMcpBudgetLines(
  lines: readonly McpBudgetLine[],
  options?: McpArt9Projection,
): {
  rows: McpBudgetCategorySource[];
  shownActualCount: number;
} {
  const open = new Map<string, McpBudgetCategorySource>();
  let shownActualCount = 0;

  for (const line of lines) {
    // Same exclusion as the in-app budget totals: Account transfer is not
    // income and not spending, on either flow.
    if (excludesFromBudgetTotals(line)) continue;
    const linePlanned = line.planned ?? 0;
    const lineActual = line.actual ?? 0;
    if (
      dropArt9Hit(
        mcpTextHitsArt9(line.category) ||
          mcpRecordHitsArt9([
            line.payee,
            line.notes,
            line.bankPayee,
            line.importNote,
            line.accountName,
          ]),
        line,
        options,
        true,
      )
    ) {
      continue;
    }
    if (line.actual !== undefined) shownActualCount += 1;
    const key = `${line.flow}::${line.category}`;
    const prev = open.get(key);
    if (prev) {
      prev.planned += linePlanned;
      prev.actual += lineActual;
    } else {
      open.set(key, {
        category: line.category,
        flow: line.flow,
        planned: linePlanned,
        actual: lineActual,
      });
    }
  }

  return { rows: [...open.values()], shownActualCount };
}

/**
 * Budget summary after the mask. Totals are the shown category rows only.
 */
export function projectMcpBudgetSummary(
  lines: readonly McpBudgetLine[],
  options?: McpArt9Projection,
): {
  byCategory: McpBudgetCategoryProjection[];
  totals: { planned: number; actual: number; variance: number };
  rowCount: number;
  note: string;
} {
  const accumulated = accumulateMcpBudgetLines(lines, options);
  const byCategory = foldMcpBudgetCategories(accumulated.rows, options);
  return withArt9Note(
    {
      byCategory,
      totals: mcpShownBudgetTotals(byCategory),
      rowCount: accumulated.shownActualCount,
    },
    options,
  );
}

export type McpBudgetRuleSource = {
  id: string;
  category: string;
  flow: string;
  payeeContains: string;
  displayPayee?: string | null;
  amountMin: number | null;
  amountMax: number | null;
};

export type McpBudgetRuleProjection = {
  id: string;
  category: string;
  flow: string;
  payeeContains: string;
  amountMin: number | null;
  amountMax: number | null;
};

/**
 * `list_budget_rules`. A rule whose category or payee pattern matches is
 * omitted (the pattern and the amount bounds would re-identify it). Rules
 * have no account, so v1 keeps them masked even when consent is on.
 * There is no count and no amount for the omitted rules.
 */
export function projectMcpBudgetRules(
  rows: readonly McpBudgetRuleSource[],
  options?: McpArt9Projection,
): {
  rules: McpBudgetRuleProjection[];
  note: string;
} {
  const rules: McpBudgetRuleProjection[] = [];
  for (const row of rows) {
    if (
      dropArt9Hit(
        mcpRecordHitsArt9([row.category, row.payeeContains, row.displayPayee]),
        // Rules have no account. v1 never treats them as own.
        { ownedByActor: false },
        options,
        false,
      )
    ) {
      continue;
    }
    rules.push({
      id: row.id,
      category: row.category,
      flow: row.flow,
      payeeContains: cleanMcpCounterpartyPayee(row.payeeContains),
      amountMin: row.amountMin,
      amountMax: row.amountMax,
    });
  }
  return withArt9Note({ rules }, options);
}

export type McpContractSource = {
  id: string;
  displayName: string;
  category: string | null;
  notes?: string | null;
  kind?: string | null;
  forceMask?: boolean;
  cadence: string;
  lastAmount: number | null;
  currency: string;
  status: string;
  nextRenewal: string | null;
  noticeBy: string | null;
  /** Linked bookings. Used only to step the next debit. Not returned. */
  evidenceBookings?: readonly { date: string; amount: number }[];
  /** YYYY-MM-DD. Set by the read tool so the next debit matches the list. */
  todayIso?: string;
};

/**
 * Dates for `list_contracts`.
 *
 * `next_renewal` and `notice_by` are captain-typed. Scanned rows leave both
 * null. The contracts list does not invent a notice-by. Its upcoming date
 * is the next debit: newest linked booking, stepped by cadence. That date
 * fills `nextRenewal` only when the captain has not typed one.
 */
export function mcpContractViewDates(row: {
  cadence: string;
  nextRenewal: string | null;
  noticeBy: string | null;
  evidenceBookings?: readonly { date: string; amount: number }[];
  todayIso?: string;
}): { nextRenewal: string | null; noticeBy: string | null } {
  if (row.nextRenewal || !row.todayIso) {
    return { nextRenewal: row.nextRenewal, noticeBy: row.noticeBy };
  }
  const cadence = isContractCadence(row.cadence) ? row.cadence : "irregular";
  return {
    nextRenewal: contractNextDebitIso(
      {
        cadence,
        nextRenewal: null,
        evidenceBookings: row.evidenceBookings ?? [],
      },
      row.todayIso,
    ),
    noticeBy: row.noticeBy,
  };
}

export type McpContractProjection = {
  id: string;
  displayName: string;
  category: string | null;
  cadence: string;
  lastAmount: number | null;
  currency: string;
  status: string;
  nextRenewal: string | null;
  noticeBy: string | null;
};

/**
 * `list_contracts`. Rejected rows are dropped. Art. 9 partner, category or
 * notes drop the line. Contracts have no account, so v1 keeps them masked
 * even when consent is on. `lastAmount` on a dropped line is not summed.
 * A typed renewal passes through. An empty renewal becomes the next debit
 * the contracts list computes. Notice-by stays the typed date.
 */
export function projectMcpContracts(
  rows: readonly McpContractSource[],
  options?: McpArt9Projection,
): {
  contracts: McpContractProjection[];
  note: string;
} {
  const contracts: McpContractProjection[] = [];
  for (const row of rows) {
    if (row.status === "rejected") continue;
    if (
      dropArt9Hit(
        mcpRecordHitsArt9([row.displayName, row.category, row.notes, row.kind]),
        row,
        options,
        false,
      )
    ) {
      continue;
    }
    const dates = mcpContractViewDates(row);
    contracts.push({
      id: row.id,
      displayName: cleanMcpCounterpartyPayee(row.displayName),
      category: row.category,
      cadence: row.cadence,
      lastAmount: row.lastAmount,
      currency: row.currency,
      status: row.status,
      nextRenewal: dates.nextRenewal,
      noticeBy: dates.noticeBy,
    });
  }
  return withArt9Note({ contracts }, options);
}
