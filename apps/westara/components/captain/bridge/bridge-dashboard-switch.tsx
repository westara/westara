"use client";

import Link from "next/link";

import {
  type BridgeDashboard,
  bridgeHomeHref,
} from "@/lib/captain/bridge/bridge-home-shared";
import { cn } from "@/lib/utils";

/**
 * Phone: Vermögen | Haushalt at the top of both dashboards, the two views of
 * the Übersicht tab (2026-12-21). Desktop has them in the sidebar.
 * Links, not buttons: each view has its own address and back works.
 */
export function BridgeDashboardSwitch({
  current,
  labels,
  ariaLabel,
  person,
}: {
  current: BridgeDashboard;
  labels: Record<BridgeDashboard, string>;
  ariaLabel: string;
  person: string | null;
}) {
  const query = person ? { person } : {};
  return (
    <nav className="bridge-dashboard-switch md:hidden" aria-label={ariaLabel}>
      {(["wealth", "household"] as const).map((dashboard) => (
        <Link
          key={dashboard}
          href={bridgeHomeHref(dashboard, query)}
          aria-current={dashboard === current ? "page" : undefined}
          className={cn(
            "bridge-dashboard-switch__item captain-focus-ring",
            dashboard === current && "bridge-dashboard-switch__item--current",
          )}
        >
          {labels[dashboard]}
        </Link>
      ))}
    </nav>
  );
}
