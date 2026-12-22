import { describe, expect, it } from "vitest";

import type { OpsSupportThreadEntry } from "@/lib/ops/ops-support-ticket-shared";
import {
  opsSupportTimelineByline,
  opsSupportTimelineDays,
  opsSupportTimelineSide,
} from "@/lib/ops/ops-support-timeline-shared";

/** Sunday 25 Oct 2026, 12:00 in Berlin. */
const NOW = new Date("2026-10-25T10:00:00.000Z");

function message(id: string, kind: string, at: string): OpsSupportThreadEntry {
  return {
    type: "message",
    at,
    message: {
      id,
      kind,
      body: kind,
      createdAt: at,
      sentAt: null,
      authorName: kind === "inbound" ? null : "Ada",
    },
  };
}

describe("opsSupportTimelineSide", () => {
  it("places inbound left, outbound right, and events in the center", () => {
    expect(opsSupportTimelineSide("inbound")).toBe("start");
    expect(opsSupportTimelineSide("note")).toBe("start");
    expect(opsSupportTimelineSide("outbound")).toBe("end");
    expect(opsSupportTimelineSide("event")).toBe("center");
    expect(opsSupportTimelineSide("confirmation")).toBe("center");
  });
});

describe("opsSupportTimelineDays", () => {
  it("groups by the Berlin day and labels today", () => {
    const days = opsSupportTimelineDays(
      [
        message("a", "inbound", "2026-10-24T21:30:00.000Z"),
        message("b", "outbound", "2026-10-24T22:30:00.000Z"),
        message("c", "note", "2026-10-25T08:00:00.000Z"),
      ],
      NOW,
    );
    expect(days.map((day) => [day.day, day.label, day.entries.length])).toEqual(
      [
        ["2026-10-24", "Yesterday", 1],
        ["2026-10-25", "Today", 2],
      ],
    );
  });
});

describe("opsSupportTimelineByline", () => {
  it("joins kind, name, and a relative time, with the absolute on the title", () => {
    const line = opsSupportTimelineByline({
      kind: "outbound",
      name: "Ada",
      at: "2026-10-25T09:00:00.000Z",
      now: NOW,
    });
    expect(line.text).toBe("Reply · Ada · 1h ago");
    expect(line.title).toContain("2026");
  });
});
