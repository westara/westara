import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  rows: [[], []] as unknown[][],
  insert: vi.fn(),
}));

vi.mock("server-only", () => ({}));
vi.mock("@/lib/billing/stripe-mode", () => ({
  resolveStripeAccountMode: () => Promise.resolve(),
}));
vi.mock("@/lib/db", () => ({
  withOwnerDb: (fn: (handle: unknown) => unknown) =>
    fn({
      insert: db.insert,
      select: () => ({
        from: () => ({ orderBy: () => Promise.resolve(db.rows.shift() ?? []) }),
      }),
    }),
}));

import { loadGtmPublicTruth } from "@/lib/billing/gtm-service";

const at = new Date("2026-12-01T00:00:00.000Z");

function offer(slug: string, status: string, visibility: string) {
  return {
    slug,
    status,
    visibility,
    planId: "saas_pro",
    interval: "month",
    createdAt: at,
    updatedAt: at,
    publishedAt: null,
  };
}

function campaign(slug: string, status: string, endsAt: Date | null) {
  return {
    slug,
    status,
    audience: "all",
    surfaces: [],
    offerIds: [],
    startsAt: at,
    endsAt,
    createdAt: at,
    updatedAt: at,
    publishedAt: at,
  };
}

beforeEach(() => {
  db.insert.mockReset();
});

describe("loadGtmPublicTruth", () => {
  it("does not seed offers when the table is empty", async () => {
    db.rows = [[], []];
    await expect(loadGtmPublicTruth()).resolves.toEqual({
      liveOffers: [],
      activeCampaignSlugs: [],
    });
    expect(db.insert).not.toHaveBeenCalled();
  });

  it("keeps only live public offers and campaigns that still run", async () => {
    db.rows = [
      [
        offer("live", "live", "public"),
        offer("draft", "draft", "public"),
        offer("ops-only", "live", "ops_only"),
      ],
      [
        campaign("running", "live", null),
        campaign("ended", "live", new Date("2026-12-02T00:00:00.000Z")),
        campaign("draft", "draft", null),
      ],
    ];
    const truth = await loadGtmPublicTruth();
    expect(truth.liveOffers.map((o) => o.slug)).toEqual(["live"]);
    expect(truth.activeCampaignSlugs).toEqual(["running"]);
  });
});
