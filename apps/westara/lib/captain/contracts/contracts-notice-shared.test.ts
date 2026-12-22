import { describe, expect, it } from "vitest";

import {
  noticeByReminders,
  shouldSendContractNoticeEmail,
} from "@/lib/captain/contracts/contracts-notice-shared";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";

describe("shouldSendContractNoticeEmail", () => {
  it("sends once inside the 14-day window", () => {
    expect(
      shouldSendContractNoticeEmail({
        noticeBy: "2026-09-16",
        todayIso: "2026-09-02",
        sentAtIso: null,
      }),
    ).toBe(true);
    expect(
      shouldSendContractNoticeEmail({
        noticeBy: "2026-09-16",
        todayIso: "2026-09-02",
        sentAtIso: "2026-09-02T07:00:00.000Z",
      }),
    ).toBe(false);
  });

  it("skips past and far-future dates", () => {
    expect(
      shouldSendContractNoticeEmail({
        noticeBy: "2026-08-01",
        todayIso: "2026-09-02",
        sentAtIso: null,
      }),
    ).toBe(false);
    expect(
      shouldSendContractNoticeEmail({
        noticeBy: "2026-12-01",
        todayIso: "2026-09-02",
        sentAtIso: null,
      }),
    ).toBe(false);
  });

  it("lists in-app chips for active notice-by inside the window", () => {
    const due = {
      id: "due",
      status: "active",
      noticeBy: "2026-09-10",
    } as HouseholdContractRow;
    const paused = { ...due, id: "paused", status: "paused" as const };
    const far = { ...due, id: "far", noticeBy: "2026-12-01" };
    expect(
      noticeByReminders([due, paused, far], "2026-09-02").map((row) => row.id),
    ).toEqual(["due"]);
  });

  it("resends after the captain types a later notice-by", () => {
    expect(
      shouldSendContractNoticeEmail({
        noticeBy: "2026-10-10",
        todayIso: "2026-09-28",
        sentAtIso: "2026-09-02T07:00:00.000Z",
      }),
    ).toBe(true);
  });
});
