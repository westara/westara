"use client";

import { flexRender, type Header } from "@tanstack/react-table";
import { ArrowDown, ArrowUp, ArrowUpDown, ExternalLink } from "lucide-react";
import Image from "next/image";
import { useState } from "react";

import { OpsSelect } from "@/components/ops/ops-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { TableHead } from "@/components/ui/table";
import { useCaptainTheme } from "@/hooks/use-captain-theme";
import {
  type MerchantLogoQueueRow,
  type MerchantLogoVerdict,
  merchantLogoDevSearchUrl,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import type { MerchantLogoSuggestion } from "@/lib/captain/merchants/merchant-logo-suggestions-shared";
import { formatOpsNumber } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

export function LogoSuggestions({
  items,
  pending,
  onAdd,
  onUseName,
  onDismiss,
}: {
  items: MerchantLogoSuggestion[];
  pending: boolean;
  onAdd: (phrase: string, domain: string) => void;
  onUseName: (token: string) => void;
  onDismiss: (id: string) => void;
}) {
  if (items.length === 0) return null;
  return (
    <div className="rounded-lg border border-[var(--ops-border)] px-3 py-2.5">
      <p className="m-0 text-sm font-medium text-[var(--ops-fg)]">
        Suggestions
      </p>
      <ul className="m-0 mt-2 list-none space-y-2 p-0">
        {items.map((item) => (
          <li
            key={item.id}
            className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <p className="m-0 text-sm text-[var(--ops-fg)]">
              {suggestionText(item)}
            </p>
            <div className="flex shrink-0 gap-2">
              {item.kind === "near" ? (
                <Button
                  type="button"
                  size="sm"
                  disabled={pending}
                  className="ops-primary-action"
                  onClick={() => onAdd(item.label, item.domain)}
                >
                  Add name
                </Button>
              ) : null}
              {item.kind === "busy" ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="border-[var(--ops-border)] bg-[var(--ops-panel)]"
                  onClick={() => onUseName(item.token)}
                >
                  Use name
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="border-[var(--ops-border)] bg-[var(--ops-panel)]"
                onClick={() => onDismiss(item.id)}
              >
                Dismiss
              </Button>
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function suggestionText(item: MerchantLogoSuggestion): string {
  if (item.kind === "covered") {
    return `${item.label} is already covered by ${item.pinPhrase}.`;
  }
  if (item.kind === "near") {
    return `${item.label} looks like ${item.pinPhrase}. Add it on ${item.domain}.`;
  }
  return `${item.token} was asked ${formatOpsNumber(item.hits)} times and has no pin.`;
}

export function QueueTableControls({
  query,
  onQueryChange,
  verdict,
  counts,
  onVerdictChange,
  pageSize,
  onPageSizeChange,
  pageStart,
  pageEnd,
  total,
  canPrevious,
  canNext,
  onPrevious,
  onNext,
}: {
  query: string;
  onQueryChange: (value: string) => void;
  verdict: MerchantLogoVerdict;
  counts: Record<MerchantLogoVerdict, number>;
  onVerdictChange: (verdict: MerchantLogoVerdict) => void;
  pageSize: number;
  onPageSizeChange: (pageSize: number) => void;
  pageStart: number;
  pageEnd: number;
  total: number;
  canPrevious: boolean;
  canNext: boolean;
  onPrevious: () => void;
  onNext: () => void;
}) {
  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0 flex-1 space-y-1.5 sm:max-w-xs">
        <Label htmlFor="merchant-logo-find">Filter</Label>
        <Input
          id="merchant-logo-find"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Name or domain"
          maxLength={80}
          autoComplete="off"
          spellCheck={false}
          className="captain-input captain-focus-ring h-11 sm:h-10"
        />
      </div>
      <div className="flex flex-wrap items-center justify-end gap-2 sm:flex-1">
        <Label htmlFor="merchant-logo-page-size" className="sr-only">
          Rows
        </Label>
        <OpsSelect
          id="merchant-logo-page-size"
          aria-label="Rows per page"
          value={String(pageSize)}
          onValueChange={(next) => onPageSizeChange(Number(next))}
          className="h-10 sm:h-10"
          options={[
            { value: "25", label: "25 rows" },
            { value: "50", label: "50 rows" },
            { value: "100", label: "100 rows" },
          ]}
        />
        <p className="m-0 text-sm text-[var(--ops-fg)]">
          {total === 0
            ? "0 names"
            : `${formatOpsNumber(pageStart)}–${formatOpsNumber(pageEnd)} of ${formatOpsNumber(total)}`}
        </p>
        <Button
          type="button"
          variant="outline"
          disabled={!canPrevious}
          className="h-10 border-[var(--ops-border)] bg-[var(--ops-panel)]"
          onClick={onPrevious}
        >
          Previous
        </Button>
        <Button
          type="button"
          variant="outline"
          disabled={!canNext}
          className="h-10 border-[var(--ops-border)] bg-[var(--ops-panel)]"
          onClick={onNext}
        >
          Next
        </Button>
        <Label htmlFor="merchant-logo-verdict" className="sr-only">
          Verdict
        </Label>
        <OpsSelect<MerchantLogoVerdict>
          id="merchant-logo-verdict"
          aria-label="Verdict"
          align="end"
          value={verdict}
          onValueChange={onVerdictChange}
          className="h-10 shrink-0 border-[var(--ops-accent)] bg-[color-mix(in_srgb,var(--ops-accent)_16%,var(--ops-panel))] font-medium hover:border-[var(--ops-accent)] hover:bg-[color-mix(in_srgb,var(--ops-accent)_22%,var(--ops-panel))] sm:h-10"
          options={[
            {
              value: "open",
              label: `Open · ${formatOpsNumber(counts.open)}`,
            },
            {
              value: "pinned",
              label: `Pinned · ${formatOpsNumber(counts.pinned)}`,
            },
            {
              value: "rejected",
              label: `Rejected · ${formatOpsNumber(counts.rejected)}`,
            },
          ]}
        />
      </div>
    </div>
  );
}

export function OpsSortHead({
  header,
  align,
}: {
  header: Header<MerchantLogoQueueRow, unknown>;
  align: "start" | "end";
}) {
  const sorted = header.column.getIsSorted();
  const Icon =
    sorted === "asc" ? ArrowUp : sorted === "desc" ? ArrowDown : ArrowUpDown;
  return (
    <TableHead className="h-10 px-2" aria-sort={sortLabel(sorted)}>
      <button
        type="button"
        className={cn(
          "captain-focus-ring inline-flex h-8 items-center gap-1 rounded-md text-sm font-medium text-[var(--ops-fg)]",
          align === "end" && "w-full justify-end",
          header.column.getCanSort() && "hover:bg-[var(--ops-hover)]",
        )}
        onClick={
          header.column.getCanSort()
            ? header.column.getToggleSortingHandler()
            : undefined
        }
      >
        {flexRender(header.column.columnDef.header, header.getContext())}
        {header.column.getCanSort() ? (
          <Icon className="size-3.5 shrink-0" aria-hidden />
        ) : null}
      </button>
    </TableHead>
  );
}

function sortLabel(sorted: false | "asc" | "desc") {
  if (sorted === "asc") return "ascending";
  if (sorted === "desc") return "descending";
  return "none";
}

export function LogoDevCheckLink({
  label,
  domain,
}: {
  label: string;
  domain: string;
}) {
  const search = merchantLogoDevSearchUrl({ label, domain });
  if (!search) return null;
  const action = search.kind === "domain" ? "Check" : "Search";
  return (
    <a
      href={search.href}
      target="_blank"
      rel="noopener noreferrer"
      aria-label={`${action} ${search.query} on Logo.dev`}
      title="Logo.dev"
      className="captain-focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-lg border border-[var(--ops-border)] text-[var(--ops-muted)] hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]"
    >
      <ExternalLink className="size-4" aria-hidden />
    </a>
  );
}

export function QueueMark({ domain }: { domain: string | null }) {
  const { resolvedTheme } = useCaptainTheme();
  const theme = resolvedTheme === "dark" ? "dark" : "light";
  const markKey = domain == null ? null : `${domain}:${theme}`;
  const [failedKey, setFailedKey] = useState<string | null>(null);
  if (!domain || failedKey === markKey) {
    return (
      <span
        className="inline-block size-8 rounded-md border border-[var(--ops-border)] bg-[var(--ops-hover)]"
        aria-hidden
      />
    );
  }
  return (
    <Image
      src={`/api/merchant-logos/${encodeURIComponent(domain)}?theme=${theme}`}
      alt=""
      width={32}
      height={32}
      unoptimized
      className="size-8 object-contain"
      onError={() => setFailedKey(markKey)}
    />
  );
}
