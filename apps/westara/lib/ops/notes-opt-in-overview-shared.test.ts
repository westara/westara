import { describe, expect, it } from "vitest";

import {
  aggregateNotesOptIn,
  type NotesOptInRow,
  notesAuditEventFromMetadata,
  notesOptInBreakdown,
  notesOptInPageWindow,
  notesOptInTrendWindow,
  notesOptInWeekStart,
  notesWithdrawalChannel,
} from "@/lib/ops/notes-opt-in-overview-shared";

const NOW = new Date("2026-10-04T12:00:00.000Z");

function row(
  partial: Partial<NotesOptInRow> & Pick<NotesOptInRow, "userId" | "status">,
): NotesOptInRow {
  return {
    consentVersion: "notes-v2",
    confirmMethod: null,
    source: "signup",
    optedInAt: "2026-09-01T00:00:00.000Z",
    confirmedAt: null,
    withdrawnAt: null,
    policyVersion: "2026-10-03",
    ...partial,
  };
}

describe("aggregateNotesOptIn", () => {
  const rows: NotesOptInRow[] = [
    row({
      userId: "v2-confirmed",
      status: "confirmed",
      consentVersion: "notes-v2",
      confirmMethod: "in_app_verified",
      source: "signup",
      optedInAt: "2026-09-28T00:00:00.000Z",
      confirmedAt: "2026-09-28T01:00:00.000Z",
    }),
    row({
      userId: "v1-confirmed",
      status: "confirmed",
      consentVersion: "notes-v1",
      confirmMethod: "doi_mail",
      source: "onboarding",
      optedInAt: "2026-09-20T00:00:00.000Z",
      confirmedAt: "2026-09-21T00:00:00.000Z",
    }),
    row({
      userId: "pending",
      status: "pending",
      confirmMethod: null,
      source: "profile",
      optedInAt: "2026-09-30T00:00:00.000Z",
    }),
    row({
      userId: "withdrawn",
      status: "withdrawn",
      source: "unsubscribe",
      confirmMethod: "account_verification",
      optedInAt: "2026-08-01T00:00:00.000Z",
      confirmedAt: "2026-08-02T00:00:00.000Z",
      withdrawnAt: "2026-10-01T00:00:00.000Z",
    }),
  ];

  it("counts confirmed, pending, and withdrawn across notes-v1 and notes-v2", () => {
    const overview = aggregateNotesOptIn({ rows, now: NOW, page: 1 });
    expect(overview.totals).toEqual({
      confirmed: 2,
      pending: 1,
      withdrawn: 1,
    });
    expect(overview.byVersion).toEqual([
      { key: "notes-v1", count: 1 },
      { key: "notes-v2", count: 3 },
    ]);
    expect(overview.byMethod).toEqual(
      expect.arrayContaining([
        { key: "in_app_verified", count: 1 },
        { key: "doi_mail", count: 1 },
        { key: "account_verification", count: 0 },
      ]),
    );
    expect(overview.bySource).toEqual([
      { key: "signup", count: 1 },
      { key: "onboarding", count: 1 },
      { key: "profile", count: 1 },
    ]);
    expect(overview.trend).toHaveLength(12);
    expect(overview.entries.map((entry) => entry.userId)).toEqual([
      "pending",
      "v2-confirmed",
      "v1-confirmed",
      "withdrawn",
    ]);
    expect(overview.withdrawals).toEqual([
      {
        userId: "withdrawn",
        withdrawnAt: "2026-10-01T00:00:00.000Z",
        channel: "unsubscribe",
      },
    ]);
    expect(JSON.stringify(overview.entries)).not.toMatch(/@/);
  });

  it("maps withdrawal channel to profile unless the unsubscribe link was used", () => {
    expect(notesWithdrawalChannel("unsubscribe")).toBe("unsubscribe");
    expect(notesWithdrawalChannel("profile")).toBe("profile");
    expect(notesWithdrawalChannel("signup")).toBe("profile");
  });
});

describe("notesOptInPageWindow", () => {
  it("uses limit and offset and clamps an empty or short list", () => {
    expect(notesOptInPageWindow({ page: 2, total: 60 })).toEqual({
      page: 2,
      pageCount: 3,
      pageSize: 25,
      offset: 25,
      limit: 25,
    });
    expect(notesOptInPageWindow({ page: 9, total: 10 })).toMatchObject({
      page: 1,
      offset: 0,
      pageCount: 1,
    });
    expect(notesOptInPageWindow({ page: 0, total: 0 })).toMatchObject({
      page: 1,
      pageCount: 1,
      offset: 0,
    });
  });
});

describe("notesOptInTrendWindow", () => {
  it("builds twelve UTC weeks ending on the current Monday", () => {
    const window = notesOptInTrendWindow(NOW);
    expect(window.weeks).toHaveLength(12);
    const last = notesOptInWeekStart(NOW).toISOString();
    expect(window.weeks[11]?.weekStart).toBe(last);
    expect(window.end.toISOString()).toBe(
      new Date(
        new Date(last).getTime() + 7 * 24 * 60 * 60 * 1000,
      ).toISOString(),
    );
    expect(window.start.toISOString()).toBe(window.weeks[0]?.weekStart);
  });
});

describe("notesOptInBreakdown", () => {
  it("keeps known keys first, including zeros", () => {
    expect(
      notesOptInBreakdown(
        ["notes-v1", "notes-v2"],
        [
          { key: "notes-v2", count: 3 },
          { key: "notes-v9", count: 1 },
        ],
      ),
    ).toEqual([
      { key: "notes-v1", count: 0 },
      { key: "notes-v2", count: 3 },
      { key: "notes-v9", count: 1 },
    ]);
  });
});

describe("notesAuditEventFromMetadata", () => {
  it("drops ip, user agent, and tokens", () => {
    const event = notesAuditEventFromMetadata({
      at: "2026-09-28T01:00:00.000Z",
      action: "comms.email_confirm",
      metadata: {
        status: "confirmed",
        source: "signup",
        consentVersion: "notes-v2",
        confirmMethod: "in_app_verified",
        ipHash: "secret",
        userAgent: "Mozilla",
        checkboxText: "sentence",
      },
    });
    expect(event).toEqual({
      at: "2026-09-28T01:00:00.000Z",
      action: "comms.email_confirm",
      status: "confirmed",
      source: "signup",
      consentVersion: "notes-v2",
      confirmMethod: "in_app_verified",
    });
    expect(JSON.stringify(event)).not.toMatch(/secret|Mozilla|sentence/);
  });
});
