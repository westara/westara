import { Layers, LayoutDashboard, Radar } from "lucide-react";
import { describe, expect, it } from "vitest";
import type { CaptainNavGroup } from "@/lib/captain/nav/captain-nav";
import {
  filterRadarNavGroups,
  filterRadarNavItems,
} from "@/lib/captain/radar/radar-preview-access-shared";

describe("filterRadarNavGroups / items", () => {
  const groups: CaptainNavGroup[] = [
    {
      id: "command",
      items: [
        {
          href: "/bridge",
          label: "Overview",
          icon: LayoutDashboard,
          exact: true,
        },
      ],
    },
    {
      id: "portfolio",
      label: "Portfolio",
      items: [
        { href: "/radar", label: "Radar", icon: Radar },
        { href: "/fleet", label: "Holdings", icon: Layers },
      ],
    },
  ];

  it("keeps Radar when staff preview is enabled", () => {
    const filtered = filterRadarNavGroups(groups, true);
    expect(filtered).toEqual(groups);
    const portfolioItems =
      groups.find((g) => g.id === "portfolio")?.items ?? [];
    expect(
      filterRadarNavItems(portfolioItems, true).map((i) => i.href),
    ).toEqual(["/radar", "/fleet"]);
  });

  it("strips Radar when staff preview is disabled", () => {
    const filtered = filterRadarNavGroups(groups, false);
    const portfolio = filtered.find((g) => g.id === "portfolio");
    expect(portfolio?.items.map((i) => i.href)).toEqual(["/fleet"]);
    const portfolioItems =
      groups.find((g) => g.id === "portfolio")?.items ?? [];
    expect(
      filterRadarNavItems(portfolioItems, false).map((i) => i.href),
    ).toEqual(["/fleet"]);
  });
});
