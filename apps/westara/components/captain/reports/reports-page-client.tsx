"use client";

import type { ReactNode } from "react";

import { ReportsNavTabs } from "@/components/captain/reports-nav-tabs";
import { cn } from "@/lib/utils";

type ReportsPageClientProps = {
  children: ReactNode;
  className?: string;
};

export function ReportsPageClient({
  children,
  className,
}: ReportsPageClientProps) {
  return (
    <div className={cn("reports-page-calm fleet-stagger", className)}>
      <ReportsNavTabs />
      {children}
    </div>
  );
}
