export type CashSnapshotUndoBody = {
  accountId: string;
  /** Server-signed token from the apply response (S2-1). */
  token: string;
  expected: { balanceEur: number; asOfDate: string };
  previous: {
    balanceEur: number;
    asOfDate: string;
    notes: string | null;
  } | null;
};

const ISO = /^\d{4}-\d{2}-\d{2}$/;

function snapshot(
  raw: unknown,
): { balanceEur: number; asOfDate: string } | null {
  if (!raw || typeof raw !== "object") return null;
  const value = raw as { balanceEur?: unknown; asOfDate?: unknown };
  const balance = Number(value.balanceEur);
  if (!Number.isFinite(balance)) return null;
  if (typeof value.asOfDate !== "string" || !ISO.test(value.asOfDate)) {
    return null;
  }
  return { balanceEur: balance, asOfDate: value.asOfDate };
}

/** Validates the Undo body the import toast sends back (response-only). */
export function parseCashSnapshotUndoBody(
  raw: unknown,
): CashSnapshotUndoBody | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as {
    accountId?: unknown;
    expected?: unknown;
    previous?: unknown;
    token?: unknown;
  };
  if (typeof body.token !== "string" || !body.token) return null;
  if (typeof body.accountId !== "string" || !body.accountId) return null;
  const expected = snapshot(body.expected);
  if (!expected) return null;
  if (body.previous == null) {
    return {
      accountId: body.accountId,
      token: body.token,
      expected,
      previous: null,
    };
  }
  const previous = snapshot(body.previous);
  if (!previous) return null;
  const notesRaw = (body.previous as { notes?: unknown }).notes;
  const notes = typeof notesRaw === "string" ? notesRaw : null;
  return {
    accountId: body.accountId,
    token: body.token,
    expected,
    previous: { ...previous, notes },
  };
}
