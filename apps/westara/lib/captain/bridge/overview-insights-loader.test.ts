import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  resolveScope: vi.fn(),
  loadStates: vi.fn(),
  allowed: vi.fn(),
  read: vi.fn(),
  schedule: vi.fn(),
  buildFacts: vi.fn(),
}));

vi.mock("@/lib/household/ledger-scope", () => ({
  resolveHouseholdLedgerScope: mocks.resolveScope,
}));
vi.mock("@/lib/captain/ai/overview-insight-states", () => ({
  loadOverviewFactStates: mocks.loadStates,
}));
vi.mock("@/lib/captain/ai/overview-insights-phrasing", () => ({
  overviewPhrasingAllowed: mocks.allowed,
  overviewPhrasingFingerprint: () => "fp",
  readOverviewPhrasing: mocks.read,
  scheduleOverviewPhrasing: mocks.schedule,
}));
vi.mock(
  "@/lib/captain/ai/overview-insights-shared",
  async (importOriginal) => ({
    ...(await importOriginal<
      typeof import("@/lib/captain/ai/overview-insights-shared")
    >()),
    buildOverviewFacts: mocks.buildFacts,
  }),
);

import { loadOverviewInsightsPayload } from "./overview-insights-loader";

const input = {
  userId: "00000000-0000-4000-8000-000000000001",
  personFilter: {
    kind: "person" as const,
    userId: "00000000-0000-4000-8000-0000000000ff",
  },
  locale: "de",
  formatLocale: "de-DE",
  currency: "EUR",
  entitlements: null,
  period: { year: 2026, month: 10, timeZone: "Europe/Berlin" },
  availableAnchors: ["cashflow" as const],
  budgetRows: [],
  contracts: null,
  holdings: [],
  activityDates: [],
  categoryLabel: () => null,
};

describe("loadOverviewInsightsPayload", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("returns early for a person filter that resolves to nobody", async () => {
    mocks.resolveScope.mockResolvedValue({ filterUserIds: [] });
    await expect(loadOverviewInsightsPayload(input)).resolves.toBeNull();
    expect(mocks.buildFacts).not.toHaveBeenCalled();
    expect(mocks.loadStates).not.toHaveBeenCalled();
    expect(mocks.allowed).not.toHaveBeenCalled();
    expect(mocks.read).not.toHaveBeenCalled();
    expect(mocks.schedule).not.toHaveBeenCalled();
  });

  it("builds facts when the scope has members", async () => {
    mocks.resolveScope.mockResolvedValue({ filterUserIds: [input.userId] });
    mocks.buildFacts.mockReturnValue([]);
    await expect(loadOverviewInsightsPayload(input)).resolves.toBeNull();
    expect(mocks.buildFacts).toHaveBeenCalledTimes(1);
    expect(mocks.schedule).not.toHaveBeenCalled();
  });
});
