"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";

import { useReportsCopy } from "@/hooks/use-reports-copy";
import {
  reportsNavTabIsActive,
  reportsTabShownInFocus,
} from "@/lib/captain/reports/reports-nav-shared";
import { cn } from "@/lib/utils";
import { useCaptainFocus } from "@/providers/captain-focus-provider";
import { useReportsAccess } from "@/providers/captain-reports-access";

/**
 * On a phone the rail scrolls: bring the open tab fully into view. Only the
 * rail moves, never the page.
 */
function revealInRail(active: HTMLAnchorElement | null) {
  const rail = active?.parentElement;
  if (!active || !rail) return;
  const box = rail.getBoundingClientRect();
  const tab = active.getBoundingClientRect();
  if (tab.right > box.right) rail.scrollLeft += tab.right - box.right;
  else if (tab.left < box.left) rail.scrollLeft -= box.left - tab.left;
}

export function ReportsNavTabs() {
  const pathname = usePathname();
  const copy = useReportsCopy();
  const { focus } = useCaptainFocus();
  const allowed = useReportsAccess();
  // The page you are on keeps its tab, whatever the focus.
  const tabs = copy.nav.tabs.filter(
    (tab) =>
      reportsTabShownInFocus(tab.id, focus) ||
      reportsNavTabIsActive(pathname, tab.href),
  );
  if (!allowed) return null;

  return (
    <nav
      aria-label={copy.nav.ariaLabel}
      className="reports-tabs"
      style={{ "--reports-tab-count": tabs.length } as CSSProperties}
    >
      {tabs.map((tab) => {
        const Icon = tab.icon;
        const active = reportsNavTabIsActive(pathname, tab.href);
        return (
          <Link
            key={tab.id}
            href={tab.href}
            ref={active ? revealInRail : undefined}
            aria-current={active ? "page" : undefined}
            aria-label={tab.ariaLabel}
            title={tab.ariaLabel}
            className={cn(
              "captain-touch reports-tab flex min-w-0 flex-col items-center justify-center gap-1 px-1 py-2 text-xs font-medium leading-tight transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--captain-gold)]/40 sm:flex-row sm:gap-1.5 sm:px-2 sm:py-2 sm:text-sm",
              active
                ? "reports-tab--active text-foreground"
                : "text-foreground/70 hover:text-foreground",
            )}
          >
            <Icon className="size-3.5 shrink-0 sm:size-4" aria-hidden />
            <span className="reports-tab__label min-w-0 text-center sm:text-left">
              {tab.label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
