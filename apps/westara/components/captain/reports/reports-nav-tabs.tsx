"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CSSProperties } from "react";

import { useReportsCopy } from "@/hooks/use-reports-copy";
import { reportsNavTabIsActive } from "@/lib/captain/reports/reports-nav-shared";
import { cn } from "@/lib/utils";

export function ReportsNavTabs() {
  const pathname = usePathname();
  const copy = useReportsCopy();

  return (
    <nav
      aria-label={copy.nav.ariaLabel}
      className="reports-tabs"
      style={{ "--reports-tab-count": copy.nav.tabs.length } as CSSProperties}
    >
      {copy.nav.tabs.map((tab) => {
        const Icon = tab.icon;
        const active = reportsNavTabIsActive(pathname, tab.href);
        return (
          <Link
            key={tab.id}
            href={tab.href}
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
