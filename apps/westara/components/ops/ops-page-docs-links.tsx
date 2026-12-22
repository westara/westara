"use client";

import { usePathname, useSearchParams } from "next/navigation";

import { useOpsDocs } from "@/components/ops/ops-docs-provider";
import {
  OPS_DOCS,
  type OpsDocRef,
  opsDocBasename,
  opsDocOpenLabel,
  opsDocRefKey,
  resolveOpsPageDocs,
} from "@/lib/ops/ops-docs-shared";
import { cn } from "@/lib/utils";

type OpsDocsLinkProps = {
  refs: readonly OpsDocRef[];
  /** Hide the “Docs” prefix — filenames only, for card headers. */
  compact?: boolean;
  className?: string;
};

/**
 * Whisper filenames that open the in-app markdown sheet.
 * Requires OpsDocsProvider (Ops shell / staff MFA chrome).
 */
export function OpsDocsLink({
  refs,
  compact = false,
  className,
}: OpsDocsLinkProps) {
  const { openDoc } = useOpsDocs();

  if (refs.length === 0) return null;

  return (
    <nav
      aria-label="Related documentation"
      className={cn(
        "flex max-w-prose flex-wrap items-baseline gap-x-1.5 gap-y-0.5",
        !compact && "pt-0.5",
        className,
      )}
    >
      {compact ? null : (
        <span className="captain-type-meta text-[var(--ops-muted)]/75">
          Docs
        </span>
      )}
      {refs.map((ref, index) => {
        const file = opsDocBasename(ref.docId);
        const label = opsDocOpenLabel(ref);
        const note = OPS_DOCS[ref.docId].note;
        return (
          <span key={opsDocRefKey(ref)} className="contents">
            {index > 0 ? (
              <span
                className="select-none text-[var(--ops-muted)]/35"
                aria-hidden
              >
                ·
              </span>
            ) : null}
            <button
              type="button"
              title={ref.section ? label : note}
              aria-label={label}
              onClick={() => openDoc(ref)}
              className={cn(
                "captain-focus-ring captain-type-meta inline-flex min-h-9 items-center rounded-sm font-mono text-[var(--ops-muted)]",
                "underline-offset-2 transition-colors hover:text-[var(--ops-fg)] hover:underline",
                "sm:min-h-7",
              )}
            >
              {file}
            </button>
          </span>
        );
      })}
    </nav>
  );
}

/**
 * Page-header Docs line — related files for the current /ops path (and ?tab=).
 */
export function OpsPageDocsLinks() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const refs = resolveOpsPageDocs(pathname, searchParams.get("tab"));
  return <OpsDocsLink refs={refs} />;
}
