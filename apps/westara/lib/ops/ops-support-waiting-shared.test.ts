import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { describe, expect, it } from "vitest";

import {
  OPS_SUPPORT_AUTO_CLOSE_EVENT,
  OPS_SUPPORT_WAITING_EVENT,
  opsSupportPurgeAfter,
  opsSupportReplyStatusPatch,
  selectOpsSupportAutoCloseIds,
  supportTicketPurgeAllowed,
} from "@/lib/ops/ops-support-waiting-shared";

/** Sunday 25 Oct 2026, 12:00 in Berlin (CEST, UTC+2). */
const NOW = new Date("2026-10-25T10:00:00.000Z");

describe("opsSupportReplyStatusPatch", () => {
  it("moves an open ticket to waiting and writes the status event", () => {
    const sentAt = new Date("2026-10-25T10:05:00.000Z");
    const patch = opsSupportReplyStatusPatch({
      status: "open",
      firstReplyAt: null,
      sentAt,
    });
    expect(patch.status).toBe("waiting");
    expect(patch.firstReplyAt).toBe(sentAt);
    expect(patch.lastActivityAt).toBe(sentAt);
    expect(patch.closedAt).toBeNull();
    expect(patch.purgeAfter).toBeNull();
    expect(patch.eventBody).toBe(OPS_SUPPORT_WAITING_EVENT);
  });

  it("keeps the first-reply stamp and skips a second waiting event", () => {
    const first = new Date("2026-10-20T09:00:00.000Z");
    const sentAt = new Date("2026-10-25T10:05:00.000Z");
    const patch = opsSupportReplyStatusPatch({
      status: "waiting",
      firstReplyAt: first,
      sentAt,
    });
    expect(patch.firstReplyAt).toBe(first);
    expect(patch.lastActivityAt).toBe(sentAt);
    expect(patch.eventBody).toBeNull();
  });
});

describe("selectOpsSupportAutoCloseIds", () => {
  it("selects a waiting ticket 8 Berlin days idle and skips recent activity", () => {
    const ids = selectOpsSupportAutoCloseIds(
      [
        {
          id: "waiting-8d",
          status: "waiting",
          lastActivityAt: "2026-10-17T10:00:00.000Z",
          latestInboundAt: "2026-10-16T10:00:00.000Z",
        },
        {
          id: "recent",
          status: "waiting",
          lastActivityAt: "2026-10-24T10:00:00.000Z",
          latestInboundAt: null,
        },
        {
          id: "still-open",
          status: "open",
          lastActivityAt: "2026-10-01T10:00:00.000Z",
          latestInboundAt: null,
        },
        {
          id: "inbound-after",
          status: "waiting",
          lastActivityAt: "2026-10-17T10:00:00.000Z",
          latestInboundAt: "2026-10-18T10:00:00.000Z",
        },
      ],
      NOW,
    );
    expect(ids).toEqual(["waiting-8d"]);
  });

  it("closes on the 7th Berlin calendar day", () => {
    const ids = selectOpsSupportAutoCloseIds(
      [
        {
          id: "day-7",
          status: "waiting",
          lastActivityAt: "2026-10-18T10:00:00.000Z",
          latestInboundAt: null,
        },
        {
          id: "day-6",
          status: "waiting",
          lastActivityAt: "2026-10-19T10:00:00.000Z",
          latestInboundAt: null,
        },
      ],
      NOW,
    );
    expect(ids).toEqual(["day-7"]);
  });
});

describe("supportTicketPurgeAllowed", () => {
  const now = new Date("2026-10-25T10:00:00.000Z");

  it("deletes a due ordinary ticket and keeps a contract ticket", () => {
    expect(
      supportTicketPurgeAllowed({
        purgeAfter: new Date("2026-10-25T10:00:00.000Z"),
        contractRelevant: false,
        now,
      }),
    ).toBe(true);
    expect(
      supportTicketPurgeAllowed({
        purgeAfter: new Date("2026-10-25T10:00:01.000Z"),
        contractRelevant: false,
        now,
      }),
    ).toBe(false);
    expect(
      supportTicketPurgeAllowed({
        purgeAfter: new Date("2026-01-01T00:00:00.000Z"),
        contractRelevant: true,
        now,
      }),
    ).toBe(false);
    expect(
      supportTicketPurgeAllowed({
        purgeAfter: null,
        contractRelevant: false,
        now,
      }),
    ).toBe(false);
  });
});

describe("opsSupportPurgeAfter", () => {
  it("sets closed to 12 months and spam to 30 days", () => {
    const closedAt = new Date("2026-10-25T10:00:00.000Z");
    expect(opsSupportPurgeAfter(closedAt, "closed").toISOString()).toBe(
      "2027-10-25T10:00:00.000Z",
    );
    expect(opsSupportPurgeAfter(closedAt, "spam").toISOString()).toBe(
      "2026-11-24T10:00:00.000Z",
    );
  });
});

describe("0193 support ticket purge_after", () => {
  const appRoot = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    "../..",
  );
  const sql = readFileSync(
    path.join(appRoot, "db/migrations/0193_support_tickets_purge_after.sql"),
    "utf8",
  );
  const down = readFileSync(
    path.join(
      appRoot,
      "db/rollbacks/0193_support_tickets_purge_after.down.sql",
    ),
    "utf8",
  );

  it("adds the horizon and the waiting-job index", () => {
    expect(sql).toContain('"purge_after" timestamp with time zone');
    expect(sql).toContain("support_tickets_waiting_activity_idx");
    expect(sql).toContain("support_tickets_purge_after_idx");
    expect(sql.toLowerCase()).toContain("12 months");
    expect(down).toContain('DROP COLUMN IF EXISTS "purge_after"');
  });
});

describe("auto-close event copy", () => {
  it("names the 7-day wait", () => {
    expect(OPS_SUPPORT_AUTO_CLOSE_EVENT).toBe(
      "Auto-closed after 7 days waiting",
    );
  });
});
