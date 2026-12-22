import {
  DEFAULT_MARKETING_LEGAL_OPERATOR,
  LEGAL_OPERATOR_CACHE_CONTROL,
  LEGAL_OPERATOR_FALLBACK_CACHE_CONTROL,
} from "@captain/marketing-shared";
import { beforeEach, describe, expect, it, vi } from "vitest";

const store = vi.hoisted(() => ({
  resolved: null as null | {
    operator: unknown;
    source: "ops" | "defaults";
    updatedAt: string | null;
    updatedBy: string | null;
    fallback?: boolean;
  },
}));

vi.mock("@/lib/ops/legal-operator-store", () => ({
  getResolvedLegalOperator: async () => store.resolved,
}));
vi.mock("@/lib/ops/legal-posture", () => ({
  resolveLegalMarketingOrigin: () => "https://www.westara.io",
}));

const { GET } = await import("./route");

describe("GET /api/legal/operator", () => {
  beforeEach(() => {
    store.resolved = {
      operator: DEFAULT_MARKETING_LEGAL_OPERATOR,
      source: "ops",
      updatedAt: null,
      updatedBy: null,
    };
  });

  it("serves a good read as 200 with the 1 h CDN policy", async () => {
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(LEGAL_OPERATOR_CACHE_CONTROL);
    const body = (await res.json()) as { source: string; hrefs: unknown };
    expect(body.source).toBe("ops");
    expect(body.hrefs).toBeTruthy();
  });

  it("serves a DB-failure fallback as 503 + no-store so no cache pins defaults", async () => {
    store.resolved = {
      operator: DEFAULT_MARKETING_LEGAL_OPERATOR,
      source: "defaults",
      updatedAt: null,
      updatedBy: null,
      fallback: true,
    };
    const res = await GET();
    expect(res.status).toBe(503);
    expect(res.ok).toBe(false);
    expect(res.headers.get("Cache-Control")).toBe(
      LEGAL_OPERATOR_FALLBACK_CACHE_CONTROL,
    );
    const body = (await res.json()) as { operator: unknown; source: string };
    expect(body.source).toBe("defaults");
    expect(body.operator).toEqual(DEFAULT_MARKETING_LEGAL_OPERATOR);
  });

  it("keeps a missing row (real defaults) as a cacheable 200", async () => {
    store.resolved = {
      operator: DEFAULT_MARKETING_LEGAL_OPERATOR,
      source: "defaults",
      updatedAt: null,
      updatedBy: null,
    };
    const res = await GET();
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(LEGAL_OPERATOR_CACHE_CONTROL);
  });
});
