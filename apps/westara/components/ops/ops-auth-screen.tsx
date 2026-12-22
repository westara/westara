"use client";

import type { ReactNode } from "react";

import { ThemeToggle } from "@/components/captain/theme-toggle";
import { OpsDocsProvider } from "@/components/ops/ops-docs-provider";

type OpsAuthScreenProps = {
  children: ReactNode;
};

/** Login / MFA chrome — ops palette, safe-area, display-mode selector. */
export function OpsAuthScreen({ children }: OpsAuthScreenProps) {
  return (
    <OpsDocsProvider>
      <div className="ops-surface ops-flow-shell flex min-h-dvh flex-col bg-[var(--ops-bg)] text-[var(--ops-fg)]">
        <header className="ops-auth-header flex items-center justify-between gap-3 px-4 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] sm:px-6 lg:pt-4">
          <p className="captain-type-chrome min-w-0 truncate select-none tracking-wide text-[var(--ops-muted)]">
            Captain Ops
          </p>
          <div className="ops-header-utilities flex shrink-0 items-center">
            <div className="sm:hidden">
              <ThemeToggle variant="icon" />
            </div>
            <div className="hidden sm:block">
              <ThemeToggle variant="bar" />
            </div>
          </div>
        </header>
        <div className="flex flex-1 items-center justify-center px-4 pb-8 sm:px-6 sm:pb-10">
          {children}
        </div>
      </div>
    </OpsDocsProvider>
  );
}
