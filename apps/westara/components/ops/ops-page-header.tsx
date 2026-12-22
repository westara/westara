import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { type ReactNode, Suspense } from "react";

import { OpsPageDocsLinks } from "@/components/ops/ops-page-docs-links";

type OpsPageHeaderProps = {
  title: string;
  /** Short lead under the title — string or multi-line node. */
  description?: ReactNode;
  actions?: ReactNode;
  /** Subtle drill-up link — typically back to Cockpit on work pages. */
  backHref?: string;
  backLabel?: string;
};

export function OpsPageHeader({
  title,
  description,
  actions,
  backHref,
  backLabel = "Cockpit",
}: OpsPageHeaderProps) {
  return (
    <div className="mb-5 flex flex-col gap-2.5 border-b border-[var(--ops-border)] pb-4 sm:mb-6 sm:flex-row sm:flex-wrap sm:items-start sm:justify-between sm:gap-3 sm:pb-5">
      <div className="min-w-0 space-y-1">
        {backHref ? (
          <Link
            href={backHref}
            className="captain-focus-ring mb-0.5 inline-flex min-h-11 items-center gap-1.5 rounded-md text-sm text-[var(--ops-muted)] transition-colors hover:text-[var(--ops-fg)] sm:min-h-8"
          >
            <ArrowLeft className="size-3.5 sm:size-3" aria-hidden />
            {backLabel}
          </Link>
        ) : null}
        <h1 className="text-balance text-xl font-semibold tracking-tight text-[var(--ops-fg)] sm:text-[1.35rem]">
          {title}
        </h1>
        {description ? (
          <p className="max-w-prose text-pretty text-sm leading-relaxed text-[var(--ops-muted)]">
            {description}
          </p>
        ) : null}
        <Suspense fallback={null}>
          <OpsPageDocsLinks />
        </Suspense>
      </div>
      {actions ? (
        <div className="ops-page-actions flex w-full flex-wrap items-center gap-2 sm:w-auto sm:shrink-0">
          {actions}
        </div>
      ) : null}
    </div>
  );
}
