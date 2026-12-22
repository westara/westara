"use client";

import { ExternalLink, FileText, Loader2 } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { DocMarkdown } from "@/components/docs/doc-markdown";
import {
  OpsDetailSheet,
  OpsSheetError,
} from "@/components/ops/ops-detail-sheet";
import {
  OPS_DOCS,
  type OpsDocId,
  type OpsDocRef,
  opsDocFileName,
  opsDocHeadingMatches,
  opsDocMarkdownHasHeading,
} from "@/lib/ops/ops-docs-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";

export type OpsDocPayload = {
  docId: OpsDocId;
  label: string;
  path: string;
  githubHref: string;
  content: string;
};

type DocFetchState = {
  forDocId: OpsDocId | null;
  doc: OpsDocPayload | null;
  error: string | null;
  settled: boolean;
};

const IDLE_FETCH: DocFetchState = {
  forDocId: null,
  doc: null,
  error: null,
  settled: true,
};

function useOpsDoc(docId: OpsDocId | null, enabled = true) {
  const requestKey = enabled && docId ? docId : null;
  const [fetchState, setFetchState] = useState<DocFetchState>(IDLE_FETCH);

  useEffect(() => {
    if (!requestKey) return;

    let cancelled = false;

    void (async () => {
      try {
        const data = await fetchOpsJson<OpsDocPayload>(
          `/api/ops/docs/${encodeURIComponent(requestKey)}`,
        );
        if (cancelled) return;
        setFetchState({
          forDocId: requestKey,
          doc: data,
          error: null,
          settled: true,
        });
      } catch {
        if (cancelled) return;
        setFetchState({
          forDocId: requestKey,
          doc: null,
          error: "Document unavailable",
          settled: true,
        });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [requestKey]);

  const matches = fetchState.forDocId === requestKey && fetchState.settled;
  const loading = requestKey !== null && !matches;
  const doc = matches ? fetchState.doc : null;
  const error = matches ? fetchState.error : null;

  return { doc, error, loading };
}

function findHeading(root: HTMLElement, section: string): HTMLElement | null {
  for (const el of root.querySelectorAll("h1, h2, h3, h4")) {
    if (opsDocHeadingMatches(el.textContent ?? "", section)) {
      return el as HTMLElement;
    }
  }
  return null;
}

function scrollHeadingIntoSheet(heading: HTMLElement, root: HTMLElement) {
  const parent = root.closest(".ops-sheet-body");
  if (!(parent instanceof HTMLElement)) {
    heading.scrollIntoView({ block: "start", behavior: "auto" });
    return;
  }
  const parentRect = parent.getBoundingClientRect();
  const headingRect = heading.getBoundingClientRect();
  parent.scrollTop += headingRect.top - parentRect.top;
}

type OpsDocSheetProps = {
  target: OpsDocRef | null;
  open: boolean;
  /** Bumps when the same heading is requested again so we re-scroll. */
  generation: number;
  onOpenChange: (open: boolean) => void;
};

/**
 * Wide ops sheet that loads allowlisted docs/*.md for in-app reading.
 * GitHub remains available for PRs / blame.
 */
export function OpsDocSheet({
  target,
  open,
  generation,
  onOpenChange,
}: OpsDocSheetProps) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const docId = target?.docId ?? null;
  const { doc, error, loading } = useOpsDoc(docId, open && Boolean(docId));
  const def = docId ? OPS_DOCS[docId] : null;
  const title = def?.label ?? doc?.label ?? "Reference";
  const pathLabel =
    doc?.path ?? (docId ? `docs/${opsDocFileName(docId)}` : "—");
  const sectionMiss = Boolean(
    doc &&
      target?.section &&
      !opsDocMarkdownHasHeading(doc.content, target.section),
  );

  useLayoutEffect(() => {
    if (!open || !doc) return;
    const root = bodyRef.current;
    if (!root) return;

    if (!target?.section) {
      const parent = root.closest(".ops-sheet-body");
      if (parent instanceof HTMLElement) parent.scrollTop = 0;
      return;
    }

    const jump = () => {
      void generation;
      const heading = findHeading(root, target.section ?? "");
      if (!heading) return;
      scrollHeadingIntoSheet(heading, root);
    };

    jump();
    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(jump);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, doc, target?.section, generation]);

  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={onOpenChange}
      size="xl"
      title={
        <span className="inline-flex items-center gap-2">
          <FileText
            className="size-4 shrink-0 text-[var(--ops-muted)]"
            strokeWidth={1.75}
            aria-hidden
          />
          {title}
        </span>
      }
      description={
        <span className="flex flex-wrap items-baseline gap-x-2 gap-y-1 font-mono text-xs">
          <span>{pathLabel}</span>
          {doc?.githubHref ? (
            <a
              href={doc.githubHref}
              target="_blank"
              rel="noopener noreferrer"
              className="captain-focus-ring inline-flex items-center gap-1 font-sans text-sm text-[var(--ops-muted)] transition-colors hover:text-[var(--ops-fg)]"
            >
              GitHub
              <ExternalLink className="size-3 opacity-60" aria-hidden />
            </a>
          ) : null}
        </span>
      }
    >
      <div ref={bodyRef} className="min-w-0">
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-[var(--ops-muted)]">
            <Loader2 className="size-4 animate-spin" aria-hidden />
            Loading…
          </div>
        ) : null}
        {error ? <OpsSheetError message={error} /> : null}
        {sectionMiss && target?.section ? (
          <p className="mb-3 text-sm text-[var(--ops-muted)]">
            Section not found — showing the start of the file
          </p>
        ) : null}
        {doc ? (
          <DocMarkdown className="ops-doc-markdown" content={doc.content} />
        ) : null}
      </div>
    </OpsDetailSheet>
  );
}
