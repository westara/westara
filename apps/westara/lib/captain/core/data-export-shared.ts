import { sanitizeFeedbackPagePath } from "@/lib/captain/feedback/feedback-page-path-shared";

/** One of the captain's own feedback rows, without staff notes or screenshots. */
export type ExportedFeedbackRow = {
  createdAt: Date;
  pagePath: string | null;
  text: string;
  replyRequested: boolean;
  status: string;
};

/** 2FA on/off for the export. Secrets and recovery codes stay out. */
export type ExportedTwoFactor = {
  enabled: boolean;
  enabledAt: Date | null;
  createdAt: Date | null;
};

export function toExportedTwoFactor(
  row: { enabledAt: Date | null; createdAt: Date } | null,
): ExportedTwoFactor {
  if (!row) {
    return { enabled: false, enabledAt: null, createdAt: null };
  }
  return {
    enabled: row.enabledAt != null,
    enabledAt: row.enabledAt,
    createdAt: row.createdAt,
  };
}

/** Drops `householdId` added only so book fields can be decrypted. */
export function omitInjectedHouseholdId<T extends object>(
  rows: readonly T[],
): Array<Omit<T, "householdId">> {
  return rows.map((row) => {
    if (!("householdId" in row)) return row as Omit<T, "householdId">;
    const { householdId: _householdId, ...rest } = row as T & {
      householdId?: unknown;
    };
    return rest as Omit<T, "householdId">;
  });
}

export function toExportedFeedbackRow(row: {
  createdAt: Date;
  pageUrl: string | null;
  body: string;
  replyRequested: boolean | null;
  status: string;
}): ExportedFeedbackRow {
  return {
    createdAt: row.createdAt,
    pagePath: sanitizeFeedbackPagePath(row.pageUrl),
    text: row.body,
    replyRequested: row.replyRequested === true,
    status: row.status,
  };
}

/**
 * Links that belong to the captain's own goals and to an account in this
 * export. The link user id is the goal owner, so a partner pot does not
 * split the row into the other person's ZIP or point restore at a missing
 * profile.
 */
export function savingsGoalLinksForExport<
  T extends { goalId: string; accountId: string; userId: string },
>(
  links: readonly T[],
  goals: readonly { id: string; userId: string }[],
  accountIds: ReadonlySet<string>,
): T[] {
  const ownerByGoal = new Map(goals.map((goal) => [goal.id, goal.userId]));
  const out: T[] = [];
  for (const link of links) {
    const owner = ownerByGoal.get(link.goalId);
    if (!owner || !accountIds.has(link.accountId)) continue;
    out.push(owner === link.userId ? link : { ...link, userId: owner });
  }
  return out;
}
