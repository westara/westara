"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
  type ColumnDef,
  getCoreRowModel,
  getPaginationRowModel,
  getSortedRowModel,
  type PaginationState,
  type SortingState,
} from "@tanstack/react-table";
import { Check, Trash2 } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  LogoDevCheckLink,
  LogoSuggestions,
  OpsSortHead,
  QueueMark,
  QueueTableControls,
} from "@/components/ops/merchant-logos-ops-queue-parts";
import { MerchantLogoBrandSearch } from "@/components/ops/merchant-logos-ops-search";
import { OpsConfirmSheet } from "@/components/ops/ops-detail-sheet";
import { OpsSelect } from "@/components/ops/ops-select";
import {
  OpsTableEmptyRow,
  OpsTableFrame,
} from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainReactTable } from "@/hooks/use-captain-react-table";
import { BUDGET_EXPENSE_CATEGORY_VALUES } from "@/lib/captain/budget/budget-categories-shared";
import { localBrandCategory } from "@/lib/captain/budget/budget-local-brand-categories-shared";
import { isMerchantCategoryLock } from "@/lib/captain/merchants/merchant-category-lock-shared";
import {
  type MerchantLogoQueueRow,
  type MerchantLogoVerdict,
  merchantLogoAliasAddIssue,
  merchantLogoExtraPinPhrase,
  merchantLogoPinDomain,
} from "@/lib/captain/merchants/merchant-logo-queue-shared";
import { suggestMerchantLogoLocks } from "@/lib/captain/merchants/merchant-logo-suggestions-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { OPS_COCKPIT_QUERY_KEY } from "@/lib/ops/ops-cockpit-query-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsNumber } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

export const MERCHANT_LOGOS_OPS_QUERY_KEY = ["ops-merchant-logos"] as const;

const OPS_TEXT_LINK =
  "captain-focus-ring rounded-sm text-[var(--ops-fg)] underline-offset-2 hover:underline";

/** Pin and Pinned share one width so Reject does not jump. */
const DECISION_PIN_WIDTH = "w-[6.75rem]";

const DECISION_BUTTON =
  "captain-focus-ring h-8 shrink-0 whitespace-nowrap rounded-[calc(var(--radius)*0.9)] px-3 py-0 text-[13px] font-medium leading-none";

const CATEGORY_LOCKS = BUDGET_EXPENSE_CATEGORY_VALUES.filter((category) =>
  isMerchantCategoryLock(category),
);

const QUEUE_PAGE_SIZE = 25;

const QUEUE_COLUMNS: ColumnDef<MerchantLogoQueueRow>[] = [
  { id: "mark", header: "Mark", enableSorting: false },
  { id: "name", accessorKey: "label", header: "Name" },
  { id: "asked", accessorKey: "hitCount", header: "Asked" },
  {
    id: "domain",
    accessorFn: (row) => row.domain ?? "",
    header: "Domain",
  },
  { id: "decision", header: "Decision", enableSorting: false },
];

const EMPTY_QUEUE: Record<MerchantLogoVerdict, string> = {
  open: "No open names yet. A name shows up after a booking asks Logo.dev.",
  pinned: "No pinned names.",
  rejected: "No rejected names.",
};

type HeldDecision = {
  verdict: "pinned" | "rejected";
  domain: string | null;
  category: string | null;
};

export function MerchantLogoQueue({ rows }: { rows: MerchantLogoQueueRow[] }) {
  const queryClient = useQueryClient();
  const [filter, setFilter] = useState<MerchantLogoVerdict>("open");
  const [confirmDeleteRow, setConfirmDeleteRow] = useState<{
    labelHash: string;
    label: string;
  } | null>(null);
  const [sorting, setSorting] = useState<SortingState>([
    { id: "asked", desc: true },
  ]);
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: QUEUE_PAGE_SIZE,
  });
  const [query, setQuery] = useState("");
  const [dismissed, setDismissed] = useState<Record<string, true>>({});
  const [brandSeek, setBrandSeek] = useState<{
    label: string;
    nonce: number;
  } | null>(null);
  const [aliasPhrase, setAliasPhrase] = useState("");
  const [aliasDomain, setAliasDomain] = useState("");
  const [aliasTried, setAliasTried] = useState(false);
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  /** Stays on this list after Pin or Reject so the mark can be checked. */
  const [held, setHeld] = useState<Record<string, HeldDecision>>({});
  const counts: Record<MerchantLogoVerdict, number> = {
    open: 0,
    pinned: 0,
    rejected: 0,
  };
  for (const row of rows) counts[row.verdict] += 1;
  const suggestions = useMemo(
    () => suggestMerchantLogoLocks(rows).filter((item) => !dismissed[item.id]),
    [rows, dismissed],
  );
  const needle = query.trim().toLowerCase();
  const visible = useMemo(
    () =>
      rows.filter((row) => {
        if (row.verdict !== filter && held[row.labelHash] == null) return false;
        if (!needle) return true;
        return (
          row.label.toLowerCase().includes(needle) ||
          (row.domain ?? "").toLowerCase().includes(needle)
        );
      }),
    [rows, filter, held, needle],
  );
  const pageCount =
    visible.length === 0 ? 1 : Math.ceil(visible.length / pagination.pageSize);
  const pageIndex = Math.min(pagination.pageIndex, pageCount - 1);
  if (pagination.pageIndex !== pageIndex) {
    setPagination((current) =>
      current.pageIndex === pageIndex ? current : { ...current, pageIndex },
    );
  }
  const table = useCaptainReactTable({
    data: visible,
    columns: QUEUE_COLUMNS,
    state: {
      sorting,
      pagination: { pageIndex, pageSize: pagination.pageSize },
    },
    autoResetPageIndex: false,
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
    getPaginationRowModel: getPaginationRowModel(),
    getRowId: (row) => row.labelHash,
  });
  const pageRows = table.getRowModel().rows;
  const pageStart =
    visible.length === 0 ? 0 : pageIndex * pagination.pageSize + 1;
  const pageEnd = Math.min(
    visible.length,
    (pageIndex + 1) * pagination.pageSize,
  );

  const save = useMutation({
    mutationFn: async (input: {
      labelHash: string;
      label: string;
      verdict: "pinned" | "rejected";
      domain?: string;
    }) => {
      await fetchOpsJson("/api/ops/merchant-logos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          labelHash: input.labelHash,
          verdict: input.verdict,
          domain: input.domain,
        }),
      });
      return input;
    },
    onSuccess: async (input) => {
      const domain =
        input.verdict === "pinned"
          ? merchantLogoPinDomain(input.domain ?? "")
          : null;
      setHeld((current) => {
        const previous = current[input.labelHash];
        const row = rows.find((item) => item.labelHash === input.labelHash);
        const previousDomain = previous?.domain ?? row?.domain ?? null;
        const previousCategory =
          previous?.category !== undefined
            ? previous.category
            : (row?.category ?? null);
        return {
          ...current,
          [input.labelHash]: {
            verdict: input.verdict,
            domain,
            category:
              input.verdict === "pinned" && domain === previousDomain
                ? previousCategory
                : null,
          },
        };
      });
      setDrafts((current) => {
        const next = { ...current };
        delete next[input.labelHash];
        return next;
      });
      toast.success(
        input.verdict === "pinned"
          ? `Pinned ${input.label}`
          : `Rejected ${input.label}`,
      );
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY,
        }),
        queryClient.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY }),
      ]);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not save that decision");
    },
  });

  const saveCategory = useMutation({
    mutationFn: async (input: {
      labelHash: string;
      label: string;
      category: string;
    }) => {
      await fetchOpsJson("/api/ops/merchant-logos", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          labelHash: input.labelHash,
          category: input.category,
        }),
      });
      return input;
    },
    onSuccess: async (input) => {
      const category = input.category.trim() || null;
      setHeld((current) => {
        const previous = current[input.labelHash];
        const row = rows.find((item) => item.labelHash === input.labelHash);
        return {
          ...current,
          [input.labelHash]: {
            verdict: "pinned",
            domain: previous?.domain ?? row?.domain ?? null,
            category,
          },
        };
      });
      toast.success(
        category
          ? `Locked ${input.label} as ${category}`
          : `Cleared the category for ${input.label}`,
      );
      await queryClient.invalidateQueries({
        queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY,
      });
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not save that category");
    },
  });

  const pinChoice = useMutation({
    mutationFn: async (input: { domain: string; phrase: string | null }) => {
      const saved = await fetchOpsJson<{ label: string; domain: string }>(
        "/api/ops/merchant-logos",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ domain: input.domain }),
        },
      );
      const extra = merchantLogoExtraPinPhrase(input.phrase, saved.domain);
      if (!extra) return saved;
      // Rows still show the queue from before this pin. A rejected name
      // must not be saved; a missing row is not "pin this domain first".
      const blocked = merchantLogoAliasAddIssue(
        extra,
        saved.domain,
        rows,
        false,
      );
      if (blocked) return saved;
      return fetchOpsJson<{ label: string; domain: string }>(
        "/api/ops/merchant-logos",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ phrase: extra, domain: saved.domain }),
        },
      );
    },
    onSuccess: async (saved) => {
      setFilter("pinned");
      toast.success(`Pinned ${saved.label}`);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY,
        }),
        queryClient.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY }),
      ]);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not pin that brand");
    },
  });

  const addPhrase = useMutation({
    mutationFn: async (input: { phrase: string; domain: string }) => {
      return fetchOpsJson<{ label: string; domain: string }>(
        "/api/ops/merchant-logos",
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(input),
        },
      );
    },
    onSuccess: async (saved) => {
      setAliasPhrase("");
      setFilter("pinned");
      toast.success(`Pinned ${saved.label}`);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY,
        }),
        queryClient.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY }),
      ]);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not save that name");
    },
  });

  const removeRejected = useMutation({
    mutationFn: async (input: { labelHash: string; label: string }) => {
      await fetchOpsJson("/api/ops/merchant-logos", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ labelHash: input.labelHash }),
      });
      return input;
    },
    onSuccess: async (input) => {
      setHeld((current) => {
        const next = { ...current };
        delete next[input.labelHash];
        return next;
      });
      toast.success(`Deleted ${input.label}`);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: MERCHANT_LOGOS_OPS_QUERY_KEY,
        }),
        queryClient.invalidateQueries({ queryKey: OPS_COCKPIT_QUERY_KEY }),
      ]);
    },
    onError: (err: Error) => {
      toast.error(err.message || "Could not delete that name");
    },
  });

  function findBrand(label: string) {
    setBrandSeek((current) => ({
      label,
      nonce: (current?.nonce ?? 0) + 1,
    }));
    if (typeof document === "undefined") return;
    document.getElementById("merchant-logo-brand-search")?.scrollIntoView({
      block: "nearest",
    });
  }

  const aliasIssue = merchantLogoAliasAddIssue(
    aliasPhrase,
    aliasDomain,
    rows,
    rows.length < 200,
  );
  const aliasPhraseTrim = aliasPhrase.trim();
  const aliasIssueShown = (() => {
    if (!aliasIssue) return null;
    if (aliasTried || aliasIssue.field === "form") return aliasIssue;
    if (aliasIssue.field === "phrase") {
      const bookingLine =
        aliasPhraseTrim.length >= 2 &&
        aliasIssue.message === "Use a shop name, not a booking line.";
      if (
        aliasPhraseTrim.includes(".") ||
        aliasIssue.message === "That name is already the site name." ||
        bookingLine
      ) {
        return aliasIssue;
      }
      return null;
    }
    if (aliasIssue.field === "domain" && aliasDomain.includes(".")) {
      return aliasIssue;
    }
    return null;
  })();
  const aliasPhraseInvalid =
    aliasIssueShown != null && aliasIssueShown.field !== "domain";
  const aliasDomainInvalid = aliasIssueShown?.field === "domain";

  return (
    <Card className="overflow-visible border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="gap-3 pb-2">
        <div>
          <CardTitle className="text-sm">Asked names</CardTitle>
          <CardDescription>
            Find a logo, then name the text a booking must contain. Shop
            categories are on{" "}
            <Link href="/ops/budget/brands" className={OPS_TEXT_LINK}>
              Category locks
            </Link>
            .
          </CardDescription>
          <MerchantLogoBrandSearch
            seek={brandSeek}
            pending={pinChoice.isPending}
            onPin={async (input) => {
              await pinChoice.mutateAsync(input);
            }}
          />
          <form
            className="mt-4 space-y-2 border-t border-[var(--ops-border)] pt-4"
            onSubmit={(event) => {
              event.preventDefault();
              const phrase = aliasPhrase.trim();
              const domain = aliasDomain.trim();
              if (!phrase || !domain || addPhrase.isPending || aliasIssue) {
                setAliasTried(true);
                return;
              }
              addPhrase.mutate({ phrase, domain });
            }}
          >
            <div className="space-y-1">
              <p className="m-0 text-sm font-medium text-[var(--ops-fg)]">
                Match a booking
              </p>
              <p
                id="merchant-logo-alias-hint"
                className="m-0 text-sm text-[var(--ops-muted)]"
              >
                Bookings that contain this name show a logo you already pinned.
                This does not search.
              </p>
            </div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-end">
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor="merchant-logo-alias">Booking name</Label>
                <Input
                  id="merchant-logo-alias"
                  value={aliasPhrase}
                  onChange={(event) => {
                    setAliasPhrase(event.target.value);
                    setAliasTried(false);
                  }}
                  placeholder="amzn"
                  maxLength={80}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={aliasPhraseInvalid}
                  aria-describedby="merchant-logo-alias-hint merchant-logo-alias-issue"
                  className="captain-input captain-focus-ring h-11 sm:h-10"
                />
              </div>
              <div className="min-w-0 flex-1 space-y-1.5">
                <Label htmlFor="merchant-logo-alias-domain">Domain</Label>
                <Input
                  id="merchant-logo-alias-domain"
                  value={aliasDomain}
                  onChange={(event) => {
                    setAliasDomain(event.target.value);
                    setAliasTried(false);
                  }}
                  placeholder="amazon.de"
                  maxLength={200}
                  autoComplete="off"
                  spellCheck={false}
                  aria-invalid={aliasDomainInvalid}
                  aria-describedby="merchant-logo-alias-hint merchant-logo-alias-issue"
                  className="captain-input captain-focus-ring h-11 font-mono sm:h-10"
                />
              </div>
              <Button
                type="submit"
                disabled={
                  addPhrase.isPending ||
                  aliasPhrase.trim().length === 0 ||
                  aliasDomain.trim().length === 0 ||
                  aliasIssueShown != null
                }
                variant="outline"
                className="h-11 border-[var(--ops-border)] bg-[var(--ops-panel)] sm:h-10"
              >
                Add name
              </Button>
            </div>
            {aliasIssueShown ? (
              <p
                id="merchant-logo-alias-issue"
                className="m-0 text-sm text-[var(--ops-fg)]"
                role="status"
              >
                {aliasIssueShown.message}
              </p>
            ) : (
              <p id="merchant-logo-alias-issue" className="sr-only" />
            )}
          </form>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <LogoSuggestions
          items={suggestions}
          pending={addPhrase.isPending}
          onAdd={(phrase, domain) => addPhrase.mutate({ phrase, domain })}
          onUseName={(token) => {
            setAliasPhrase(token);
            setAliasDomain("");
          }}
          onDismiss={(id) =>
            setDismissed((current) => ({ ...current, [id]: true }))
          }
        />
        <div className="sticky top-0 z-20 -mx-4 border-y border-[var(--ops-border)] bg-[var(--ops-panel)] px-4 py-2">
          <QueueTableControls
            query={query}
            onQueryChange={(value) => {
              setQuery(value);
              setPagination((current) => ({ ...current, pageIndex: 0 }));
            }}
            verdict={filter}
            counts={counts}
            onVerdictChange={(value) => {
              setHeld({});
              setPagination((current) => ({ ...current, pageIndex: 0 }));
              setQuery("");
              setFilter(value);
            }}
            pageSize={pagination.pageSize}
            onPageSizeChange={(pageSize) =>
              setPagination({ pageIndex: 0, pageSize })
            }
            pageStart={pageStart}
            pageEnd={pageEnd}
            total={visible.length}
            canPrevious={pageIndex > 0}
            canNext={pageEnd < visible.length}
            onPrevious={() =>
              setPagination((current) => ({
                ...current,
                pageIndex: Math.max(0, current.pageIndex - 1),
              }))
            }
            onNext={() =>
              setPagination((current) => ({
                ...current,
                pageIndex: current.pageIndex + 1,
              }))
            }
          />
        </div>
        <OpsTableFrame>
          <Table className="table-fixed">
            <colgroup>
              <col className="w-14" />
              <col className="w-52" />
              <col className="w-20" />
              <col />
              <col className="w-[15.5rem]" />
            </colgroup>
            <TableHeader>
              {table.getHeaderGroups().map((headerGroup) => (
                <TableRow key={headerGroup.id}>
                  {headerGroup.headers.map((header) => (
                    <OpsSortHead
                      key={header.id}
                      header={header}
                      align={header.column.id === "asked" ? "end" : "start"}
                    />
                  ))}
                </TableRow>
              ))}
            </TableHeader>
            <TableBody>
              {pageRows.length === 0 ? (
                <OpsTableEmptyRow colSpan={5} message={EMPTY_QUEUE[filter]} />
              ) : (
                pageRows.map((tableRow) => {
                  const row = tableRow.original;
                  const hold = held[row.labelHash];
                  const savedDomain =
                    hold?.verdict === "pinned" && hold.domain
                      ? hold.domain
                      : row.domain;
                  const verdict = hold?.verdict ?? row.verdict;
                  const draft = drafts[row.labelHash] ?? savedDomain ?? "";
                  const categoryLock = localBrandCategory(row.label);
                  const category =
                    held[row.labelHash]?.category !== undefined
                      ? held[row.labelHash].category
                      : row.category;
                  const pending =
                    (save.isPending &&
                      save.variables?.labelHash === row.labelHash) ||
                    (saveCategory.isPending &&
                      saveCategory.variables?.labelHash === row.labelHash) ||
                    (removeRejected.isPending &&
                      removeRejected.variables?.labelHash === row.labelHash);
                  const pinDomain = merchantLogoPinDomain(draft);
                  const alreadyPinned =
                    verdict === "pinned" && pinDomain === savedDomain;
                  const showMark =
                    verdict === "rejected" && drafts[row.labelHash] == null
                      ? null
                      : pinDomain;
                  return (
                    <TableRow
                      key={row.labelHash}
                      aria-busy={pending || undefined}
                    >
                      <TableCell>
                        <div className="flex h-10 items-center">
                          <QueueMark
                            key={`${showMark ?? "none"}:${verdict}`}
                            domain={showMark}
                          />
                        </div>
                      </TableCell>
                      <TableCell className="overflow-hidden whitespace-normal">
                        <div className="flex min-w-0 flex-col justify-center gap-0.5">
                          <span
                            className="truncate font-medium leading-5"
                            title={row.label}
                          >
                            {row.label}
                          </span>
                          <button
                            type="button"
                            className="captain-focus-ring w-fit text-sm text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
                            aria-label={`Search brands for ${row.label}`}
                            onClick={() => findBrand(row.label)}
                          >
                            Search
                          </button>
                          {category ? (
                            <span className="captain-type-meta text-[var(--ops-muted)]">
                              Category {category}
                            </span>
                          ) : categoryLock ? (
                            <span className="captain-type-meta text-[var(--ops-muted)]">
                              Catalog {categoryLock}
                            </span>
                          ) : null}
                          {hold?.verdict === "rejected" ? (
                            <span
                              role="status"
                              className="captain-type-meta text-[var(--ops-muted)]"
                            >
                              Rejected
                            </span>
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell
                        data-label="Asked"
                        className="text-right font-mono text-sm tabular-nums"
                      >
                        {formatOpsNumber(row.hitCount)}
                      </TableCell>
                      <TableCell
                        data-label="Domain"
                        className="whitespace-normal align-middle"
                      >
                        <div className="flex w-full min-w-0 flex-nowrap items-center gap-2">
                          <input
                            aria-label={`Domain for ${row.label}`}
                            value={draft}
                            maxLength={200}
                            disabled={pending}
                            onChange={(event) =>
                              setDrafts((current) => ({
                                ...current,
                                [row.labelHash]: event.target.value,
                              }))
                            }
                            className="captain-input captain-focus-ring min-w-[6rem] flex-1 basis-0 font-mono text-sm"
                          />
                          <LogoDevCheckLink label={row.label} domain={draft} />
                          {verdict === "pinned" && savedDomain ? (
                            <OpsSelect
                              aria-label={`Category lock for ${row.label}`}
                              value={category ?? ""}
                              disabled={pending}
                              onValueChange={(nextCategory) =>
                                saveCategory.mutate({
                                  labelHash: row.labelHash,
                                  label: row.label,
                                  category: nextCategory,
                                })
                              }
                              className="w-48 shrink-0"
                              options={[
                                { value: "", label: "No category lock" },
                                ...CATEGORY_LOCKS.map((option) => ({
                                  value: option,
                                  label: option,
                                })),
                              ]}
                            />
                          ) : null}
                        </div>
                      </TableCell>
                      <TableCell data-label="Decision" className="align-middle">
                        <fieldset className="m-0 flex min-w-0 flex-wrap items-center justify-start gap-2 border-0 p-0">
                          <legend className="sr-only">
                            Decision for {row.label}
                          </legend>
                          {alreadyPinned ? (
                            <span
                              role="status"
                              aria-label={`Pinned ${row.label}`}
                              className={cn(
                                DECISION_BUTTON,
                                DECISION_PIN_WIDTH,
                                "inline-flex items-center justify-center gap-1.5 border border-[color-mix(in_srgb,var(--captain-gold-cta)_55%,var(--ops-border))] bg-[color-mix(in_srgb,var(--captain-gold-cta)_22%,var(--ops-panel))] text-[var(--ops-fg)]",
                              )}
                            >
                              <Check className="size-3.5" aria-hidden />
                              Pinned
                            </span>
                          ) : (
                            <Button
                              type="button"
                              variant="gold"
                              disabled={pending || !pinDomain}
                              aria-label={`Pin ${row.label}`}
                              className={cn(
                                DECISION_BUTTON,
                                DECISION_PIN_WIDTH,
                                "border-transparent bg-[var(--captain-gold-cta)] text-[var(--captain-on-gold)] hover:bg-[var(--captain-gold-cta-hover)]",
                              )}
                              onClick={() =>
                                save.mutate({
                                  labelHash: row.labelHash,
                                  label: row.label,
                                  verdict: "pinned",
                                  domain: draft,
                                })
                              }
                            >
                              Pin
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            disabled={pending || verdict === "rejected"}
                            aria-label={`Reject ${row.label}`}
                            className={cn(
                              DECISION_BUTTON,
                              "border border-[var(--ops-border)] bg-transparent text-[var(--ops-fg)] hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)] dark:border-[var(--ops-border)] dark:bg-transparent dark:hover:bg-[var(--ops-hover)]",
                            )}
                            onClick={() =>
                              save.mutate({
                                labelHash: row.labelHash,
                                label: row.label,
                                verdict: "rejected",
                              })
                            }
                          >
                            Reject
                          </Button>
                          {verdict === "rejected" ? (
                            <Button
                              type="button"
                              size="icon"
                              variant="outline"
                              disabled={pending}
                              aria-label={`Delete ${row.label}`}
                              title="Delete"
                              className="size-8 border-[var(--ops-border)] bg-transparent text-[var(--ops-fg)] hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]"
                              onClick={() =>
                                setConfirmDeleteRow({
                                  labelHash: row.labelHash,
                                  label: row.label,
                                })
                              }
                            >
                              <Trash2 className="size-4" aria-hidden />
                            </Button>
                          ) : null}
                        </fieldset>
                      </TableCell>
                    </TableRow>
                  );
                })
              )}
            </TableBody>
          </Table>
        </OpsTableFrame>
      </CardContent>
      <OpsConfirmSheet
        open={confirmDeleteRow !== null}
        onOpenChange={(open) => {
          if (!open) setConfirmDeleteRow(null);
        }}
        title="Delete rejected name?"
        description="Removes the rejected decision so a future booking can ask for this merchant mark again."
        confirmLabel="Delete"
        confirmVariant="destructive"
        busy={removeRejected.isPending}
        onConfirm={() => {
          if (!confirmDeleteRow) return;
          removeRejected.mutate(confirmDeleteRow, {
            onSuccess: () => setConfirmDeleteRow(null),
          });
        }}
        summary={
          confirmDeleteRow ? (
            <p className="font-mono text-sm text-[var(--ops-fg)]">
              {confirmDeleteRow.label}
            </p>
          ) : null
        }
      />
    </Card>
  );
}
