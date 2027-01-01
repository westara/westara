import type { ReactElement, ReactNode } from "react";
import { describe, expect, it, vi } from "vitest";

vi.mock("next-intl/server", () => ({
  getTranslations: async () => (key: string) => key,
}));

vi.mock("@/components/onboarding/sample-overview-page-view", () => ({
  SampleOverviewPageView: () => null,
}));

import { SampleOverviewPageView } from "@/components/onboarding/sample-overview-page-view";
import SampleOverviewPage from "./page";

function find(
  node: ReactNode,
): ReactElement<{ fromOnboarding: boolean; mode: string }> | null {
  if (Array.isArray(node)) {
    for (const n of node) {
      const hit = find(n);
      if (hit) return hit;
    }
    return null;
  }
  if (!node || typeof node !== "object") return null;
  const el = node as ReactElement<{
    children?: ReactNode;
    fromOnboarding: boolean;
    mode: string;
  }>;
  if (el.type === SampleOverviewPageView) return el;
  return find(el.props?.children);
}

describe("SampleOverviewPage", () => {
  it("renders the sample view without redirecting completed captains", async () => {
    const plain = await SampleOverviewPage({
      searchParams: Promise.resolve({}),
    });
    expect(find(plain)?.props.fromOnboarding).toBe(false);
    const from = await SampleOverviewPage({
      searchParams: Promise.resolve({ from: "onboarding" }),
    });
    expect(find(from)?.props.fromOnboarding).toBe(true);
    expect(find(from)?.props.mode).toBe("portfolio");
    const cash = await SampleOverviewPage({
      searchParams: Promise.resolve({ from: "onboarding", mode: "cash" }),
    });
    expect(find(cash)?.props.mode).toBe("cash");
  });
});
