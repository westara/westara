import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => null }));
vi.mock("@/lib/captain/accounts", () => ({ getAccountsSettings: vi.fn() }));
vi.mock("@/lib/captain/import/import-history", () => ({
  getLatestCompletedImport: vi.fn(),
}));
vi.mock("@/lib/captain/bridge/bridge-page-guards", () => ({
  redirectOnMissingProfile: vi.fn(),
}));

import { SampleOverviewLink } from "@/components/onboarding/sample-overview-link";
import ImportPage from "./page";

function findLink(
  node: ReactNode,
): ReactElement<{ mode?: string; scope?: string }> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = findLink(n);
      if (hit) return hit;
    }
    return null;
  }
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<{ children?: ReactNode; mode?: string }>;
  if (el.type === SampleOverviewLink) return el;
  return findLink(el.props?.children);
}

function hasType(node: ReactNode, type: unknown): boolean {
  if (Array.isArray(node)) return node.some((n) => hasType(n, type));
  if (!node || typeof node !== "object") return false;
  const el = node as ReactElement<{ children?: ReactNode }>;
  return el.type === type || hasType(el.props?.children, type);
}

describe("ImportPage sample link", () => {
  it("does not render the sample overview link even after onboarding handoff", async () => {
    const from = await ImportPage({
      searchParams: Promise.resolve({ from: "onboarding" }),
    });
    expect(hasType(from, SampleOverviewLink)).toBe(false);
    const plain = await ImportPage({ searchParams: Promise.resolve({}) });
    expect(hasType(plain, SampleOverviewLink)).toBe(false);
    expect(findLink(from)).toBeNull();
  });
});
