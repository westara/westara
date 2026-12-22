import { describe, expect, it } from "vitest";

import {
  type CustomerTimelineFacts,
  customerTimelineFromFacts,
  EMPTY_CUSTOMER_TIMELINE_FACTS,
  formatCustomerTimelineWhen,
} from "@/lib/ops/customer-timeline-shared";

const NOW = new Date("2026-06-01T00:00:00.000Z");

function facts(patch: Partial<CustomerTimelineFacts>): CustomerTimelineFacts {
  return { ...EMPTY_CUSTOMER_TIMELINE_FACTS, ...patch };
}

describe("formatCustomerTimelineWhen", () => {
  it("renders the instant in Europe/Berlin", () => {
    expect(formatCustomerTimelineWhen("2026-06-15T10:00:00.000Z")).toBe(
      "Jun 15, 2026, 12:00 PM GMT+2",
    );
    expect(formatCustomerTimelineWhen("2026-01-15T10:00:00.000Z")).toBe(
      "Jan 15, 2026, 11:00 AM GMT+1",
    );
  });
});

describe("customerTimelineFromFacts", () => {
  it("shows trial, paid, cancel, and comeback once, in order, with the source", () => {
    const events = customerTimelineFromFacts(
      facts({
        signedUpAt: "2026-01-01T00:00:00.000Z",
        lastSeenAt: "2026-05-01T00:00:00.000Z",
        trialStartedAt: "2026-01-02T00:00:00.000Z",
        paidAt: "2026-01-16T00:00:00.000Z",
        cancels: [{ id: "c1", at: "2026-03-01T00:00:00.000Z" }],
        comebacks: [{ id: "b1", at: "2026-04-01T00:00:00.000Z" }],
        stripeEvents: [
          {
            id: "evt_paid",
            type: "invoice.paid",
            at: "2026-01-16T00:00:00.000Z",
          },
          {
            id: "evt_renewal",
            type: "invoice.paid",
            at: "2026-02-16T00:00:00.000Z",
          },
          {
            id: "evt_updated",
            type: "customer.subscription.updated",
            at: "2026-02-01T00:00:00.000Z",
          },
        ],
      }),
      NOW,
    );

    expect(events.map((event) => event.kind)).toEqual([
      "first_seen",
      "signup",
      "trial_start",
      "paid",
      "cancel",
      "comeback",
      "last_seen",
    ]);
    expect(events.find((event) => event.kind === "paid")).toMatchObject({
      source: "stripe",
      sourceLabel: "Stripe",
      id: "evt_paid",
    });
    expect(events.find((event) => event.kind === "trial_start")?.source).toBe(
      "app",
    );
    expect(events.find((event) => event.kind === "cancel")?.source).toBe("app");
    expect(events.find((event) => event.kind === "comeback")?.source).toBe(
      "app",
    );
    expect(events.filter((event) => event.kind === "paid")).toHaveLength(1);
  });

  it("drops the app row when Stripe recorded the same step within a minute", () => {
    const events = customerTimelineFromFacts(
      facts({
        paidAt: "2026-01-16T00:00:30.000Z",
        stripeEvents: [
          {
            id: "evt_paid",
            type: "invoice.paid",
            at: "2026-01-16T00:00:00.000Z",
          },
        ],
      }),
      NOW,
    );
    expect(events.map((event) => event.id)).toEqual(["evt_paid"]);
  });

  it("keeps two plan changes that are the same source", () => {
    const events = customerTimelineFromFacts(
      facts({
        planChanges: [
          { id: "a", at: "2026-02-01T00:00:00.000Z" },
          { id: "b", at: "2026-03-01T00:00:00.000Z" },
        ],
      }),
      NOW,
    );
    expect(events.map((event) => event.kind)).toEqual([
      "plan_change",
      "plan_change",
    ]);
  });

  it("shows signup, first seen, and last seen when billing is empty", () => {
    const events = customerTimelineFromFacts(
      facts({
        signedUpAt: "2026-01-01T08:00:00.000Z",
        lastSeenAt: "2026-05-02T08:00:00.000Z",
      }),
      NOW,
    );
    expect(events.map((event) => event.kind)).toEqual([
      "first_seen",
      "signup",
      "last_seen",
    ]);
    expect(events.map((event) => event.source)).toEqual(["app", "app", "app"]);
    expect(events[0]?.atLabel).toBe("Jan 1, 2026, 9:00 AM GMT+1");
  });

  it("skips a future expiry and an unreadable timestamp", () => {
    const events = customerTimelineFromFacts(
      facts({
        signedUpAt: "not-a-date",
        expiries: [
          { id: "later", at: "2026-12-01T00:00:00.000Z" },
          { id: "past", at: "2026-05-01T00:00:00.000Z" },
        ],
        stripeEvents: [
          {
            id: "evt_deleted",
            type: "customer.subscription.deleted",
            at: "2026-05-01T00:00:20.000Z",
          },
        ],
      }),
      NOW,
    );
    expect(events).toHaveLength(1);
    expect(events[0]).toMatchObject({
      kind: "expiry",
      source: "app",
      id: "app:expiry:past",
    });
  });

  it("returns no events and does not throw when nothing is known", () => {
    expect(
      customerTimelineFromFacts(EMPTY_CUSTOMER_TIMELINE_FACTS, NOW),
    ).toEqual([]);
  });
});
