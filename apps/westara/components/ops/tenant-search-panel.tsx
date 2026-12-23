"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { RefreshCw, Search, Trash2 } from "lucide-react";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState } from "react";
import { ArchivedTenantDetailSheet } from "@/components/ops/archived-tenant-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsStripeDashboardLink } from "@/components/ops/ops-stripe-link";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { OrphanOwnerDeleteSheet } from "@/components/ops/orphan-owner-delete-sheet";
import { OwnerNotesOptInPill } from "@/components/ops/owner-notes-opt-in-pill";
import { StatusPill } from "@/components/ops/status-pill";
import {
  opsTableRowShouldOpen,
  planLabel,
} from "@/components/ops/tenant-search-ui-shared";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import type { OpsArchivedTenantSummary } from "@/lib/ops/tenant-billing-archive-shared";
import {
  buildOpsTenantDetailPath,
  type OpsOrphanOwnerSummary,
  type OpsTenantSummary,
} from "@/lib/ops/tenant-search-shared";
import { cn } from "@/lib/utils";

type TenantBrowseFilter = "all" | "paid" | "onboarding_open" | "stripe";

const TENANT_BROWSE_FILTERS: readonly {
  id: TenantBrowseFilter;
  label: string;
}[] = [
  { id: "all", label: "All" },
  { id: "paid", label: "Paid" },
  { id: "onboarding_open", label: "Onboarding open" },
  { id: "stripe", label: "Has Stripe" },
];

export function OpsTenantSearchPanel({
  canDeleteTenant = false,
}: {
  /** Super_admin only — wipe an owner account that has no household. */
  canDeleteTenant?: boolean;
}) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();

  const urlQuery = (searchParams.get("q") ?? "").trim();
  const [seenUrlQuery, setSeenUrlQuery] = useState(urlQuery);
  const [searchInput, setSearchInput] = useState(urlQuery);
  const tenantSearch = useCaptainSearchQuery(searchInput, {
    onDraft: setSearchInput,
  });
  /** Empty string = browse recent households (not “no query”). */
  const [activeQuery, setActiveQuery] = useState(urlQuery);
  if (seenUrlQuery !== urlQuery) {
    setSeenUrlQuery(urlQuery);
    setSearchInput(urlQuery);
    setActiveQuery(urlQuery);
  }
  const [browseFilter, setBrowseFilter] = useState<TenantBrowseFilter>("all");
  const [selectedArchiveId, setSelectedArchiveId] = useState<string | null>(
    null,
  );
  const [archiveSheetOpen, setArchiveSheetOpen] = useState(false);
  const [orphanToDelete, setOrphanToDelete] =
    useState<OpsOrphanOwnerSummary | null>(null);
  const [orphanDeleteOpen, setOrphanDeleteOpen] = useState(false);

  const isBrowsing = activeQuery.length === 0;

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ops-tenant-search", activeQuery],
    placeholderData: keepPreviousData,
    queryFn: () =>
      fetchOpsJson<{
        households: OpsTenantSummary[];
        archivedHouseholds: OpsArchivedTenantSummary[];
        orphanOwners: OpsOrphanOwnerSummary[];
        browsing?: boolean;
      }>(`/api/ops/tenants?q=${encodeURIComponent(activeQuery)}`),
  });

  const orphanDeleteMutation = useMutation({
    mutationFn: async (input: {
      userId: string;
      confirmEmail: string;
      confirmPhrase: string;
    }) => {
      return captainFetchJson<{ message?: string }>(
        `/api/ops/tenants/owners/${input.userId}`,
        {
          method: "DELETE",
          body: JSON.stringify({
            confirmEmail: input.confirmEmail,
            confirmPhrase: input.confirmPhrase,
          }),
        },
      );
    },
    onSuccess: (body) => {
      toast.success(body?.message ?? "Owner account deleted");
      setOrphanDeleteOpen(false);
      setOrphanToDelete(null);
      void queryClient.invalidateQueries({ queryKey: ["ops-tenant-search"] });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const allHouseholds = useMemo(
    () => data?.households ?? [],
    [data?.households],
  );
  const households = useMemo(() => {
    if (!isBrowsing || browseFilter === "all") return allHouseholds;
    if (browseFilter === "paid") {
      return allHouseholds.filter(
        (row) => row.planId !== "free" && row.planId !== "self_hosted",
      );
    }
    if (browseFilter === "onboarding_open") {
      return allHouseholds.filter((row) => !row.onboardingCompleted);
    }
    return allHouseholds.filter((row) => Boolean(row.stripePrimaryUrl));
  }, [allHouseholds, browseFilter, isBrowsing]);
  const archivedHouseholds = data?.archivedHouseholds ?? [];
  const orphanOwners = data?.orphanOwners ?? [];
  const totalMatches =
    households.length + archivedHouseholds.length + orphanOwners.length;

  function openDetail(householdId: string) {
    router.push(buildOpsTenantDetailPath(householdId));
  }

  function openArchiveDetail(archiveId: string) {
    setSelectedArchiveId(archiveId);
    setArchiveSheetOpen(true);
  }

  return (
    <>
      <OpsPageHeader
        title="Tenants"
        description="Recent real households load by default (test fixtures hidden). Search by email, name, UUID, or Stripe ID."
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={isFetching}
            onClick={() => void refetch()}
          >
            <RefreshCw
              className={cn("size-3.5", isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        }
      />

      <div className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <form
            className="flex min-w-0 flex-1 flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              setActiveQuery(searchInput.trim());
            }}
          >
            <Input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Owner email, household name, UUID, or cus_…"
              aria-label="Search tenants"
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              enterKeyHint="search"
              className="captain-search-input h-10 max-w-md flex-1"
              {...tenantSearch.compositionProps}
            />
            <Button type="submit" size="sm" className="h-10 gap-1.5 sm:h-9">
              <Search className="size-3.5" aria-hidden />
              Search
            </Button>
            {!isBrowsing ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-10 sm:h-9"
                onClick={() => {
                  setSearchInput("");
                  setActiveQuery("");
                }}
              >
                Show recent
              </Button>
            ) : null}
          </form>

          {isBrowsing ? (
            <fieldset className="m-0 flex flex-wrap items-center gap-1.5 border-0 p-0">
              <legend className="sr-only">Filter recent households</legend>
              {TENANT_BROWSE_FILTERS.map((item) => {
                const active = browseFilter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => setBrowseFilter(item.id)}
                    className={cn(
                      "captain-focus-ring rounded-full border px-3 py-1 text-xs font-medium transition-colors",
                      active
                        ? "border-[var(--ops-accent)]/50 bg-[color-mix(in_srgb,var(--ops-accent)_14%,var(--ops-panel))] text-[var(--ops-fg)]"
                        : "border-[var(--ops-border)] bg-[var(--ops-panel)] text-[var(--ops-muted)] hover:bg-[var(--ops-hover)] hover:text-[var(--ops-fg)]",
                    )}
                  >
                    {item.label}
                  </button>
                );
              })}
            </fieldset>
          ) : null}
        </div>

        <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
          <CardHeader className="pb-3">
            <CardTitle className="text-base">
              {isBrowsing ? "Recent households" : "Results"}
            </CardTitle>
            <CardDescription>
              {isLoading
                ? isBrowsing
                  ? "Loading…"
                  : "Searching…"
                : isBrowsing
                  ? `${households.length}${browseFilter !== "all" ? ` of ${allHouseholds.length}` : ""} most recently created · metadata only, every lookup is audited`
                  : `${totalMatches} match${totalMatches === 1 ? "" : "es"} (${households.length} active${archivedHouseholds.length > 0 ? `, ${archivedHouseholds.length} archived` : ""}${orphanOwners.length > 0 ? `, ${orphanOwners.length} account-only` : ""})`}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {error ? (
              <OpsErrorCard
                title={isBrowsing ? "Could not load tenants" : "Search failed"}
                message={error.message}
                onRetry={() => void refetch()}
                retrying={isFetching}
              />
            ) : null}
            {!isLoading && !error && totalMatches === 0 ? (
              <OpsEmptyState
                title={isBrowsing ? "No households yet" : "No matches"}
                message={
                  isBrowsing
                    ? "No real households yet. New sign-ups appear here after they create a household. Vitest/E2E fixtures are hidden from this list."
                    : "No active or archived households matched your query. Exact owner emails with no household also appear when present."
                }
              />
            ) : null}
            {households.length > 0 ? (
              <OpsTableFrame>
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Household</TableHead>
                      <TableHead>Owner</TableHead>
                      <TableHead>Plan</TableHead>
                      <TableHead>Onboarding</TableHead>
                      <TableHead>Members</TableHead>
                      <TableHead>Last activity</TableHead>
                      <TableHead>Stripe</TableHead>
                      <TableHead>Notizen</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {households.map((row) => (
                      <TableRow
                        key={row.householdId}
                        tabIndex={0}
                        aria-label={`Open ${row.householdName}`}
                        className="cursor-pointer"
                        onClick={(event) => {
                          if (!opsTableRowShouldOpen(event)) return;
                          openDetail(row.householdId);
                        }}
                        onKeyDown={(event) => {
                          if (event.key !== "Enter" && event.key !== " ")
                            return;
                          if (!opsTableRowShouldOpen(event)) return;
                          event.preventDefault();
                          openDetail(row.householdId);
                        }}
                      >
                        <TableCell
                          data-label="Household"
                          className="font-medium"
                        >
                          {row.householdName}
                        </TableCell>
                        <TableCell data-label="Owner" className="text-sm">
                          {row.ownerEmail}
                        </TableCell>
                        <TableCell data-label="Plan" className="text-sm">
                          {planLabel(row.planId)}
                        </TableCell>
                        <TableCell data-label="Onboarding">
                          <StatusPill
                            status={row.onboardingCompleted ? "done" : "open"}
                            label={row.onboardingCompleted ? "Done" : "Open"}
                          />
                        </TableCell>
                        <TableCell data-label="Members" className="text-sm">
                          {row.memberCount}
                          {row.pendingInviteCount > 0 ? (
                            <span className="text-[var(--ops-muted)]">
                              {" "}
                              (+{row.pendingInviteCount} invites)
                            </span>
                          ) : null}
                        </TableCell>
                        <TableCell
                          data-label="Last activity"
                          className="text-sm text-[var(--ops-muted)]"
                        >
                          {formatOpsWhen(row.lastActivityAt)}
                        </TableCell>
                        <TableCell data-label="Stripe" className="text-sm">
                          {row.stripePrimaryUrl ? (
                            <OpsStripeDashboardLink
                              href={row.stripePrimaryUrl}
                              compact
                            />
                          ) : (
                            <span className="text-[var(--ops-muted)]">—</span>
                          )}
                        </TableCell>
                        <TableCell data-label="Notizen">
                          <OwnerNotesOptInPill state={row.ownerNotesOptIn} />
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </OpsTableFrame>
            ) : null}
            {archivedHouseholds.length > 0 ? (
              <div
                className={
                  households.length > 0 ? "mt-8 space-y-3" : "space-y-3"
                }
              >
                {households.length > 0 ? (
                  <p className="text-sm font-medium text-[var(--ops-muted)]">
                    Archived (deleted households)
                  </p>
                ) : null}
                <OpsTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Household</TableHead>
                        <TableHead>Owner</TableHead>
                        <TableHead>Plan</TableHead>
                        <TableHead>Archived</TableHead>
                        <TableHead>Stripe</TableHead>
                        <TableHead className="text-right">Detail</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {archivedHouseholds.map((row) => (
                        <TableRow key={row.archiveId}>
                          <TableCell
                            data-label="Household"
                            className="font-medium"
                          >
                            <span className="inline-flex flex-wrap items-center gap-2">
                              {row.householdName}
                              <StatusPill status="warn" label="Deleted" />
                            </span>
                          </TableCell>
                          <TableCell data-label="Owner" className="text-sm">
                            {row.ownerEmail}
                          </TableCell>
                          <TableCell data-label="Plan" className="text-sm">
                            {planLabel(row.planId)}
                          </TableCell>
                          <TableCell
                            data-label="Archived"
                            className="text-sm text-[var(--ops-muted)]"
                          >
                            {formatOpsWhen(row.archivedAt)}
                          </TableCell>
                          <TableCell data-label="Stripe" className="text-sm">
                            {row.stripePrimaryUrl ? (
                              <OpsStripeDashboardLink
                                href={row.stripePrimaryUrl}
                                compact
                              />
                            ) : (
                              <span className="text-[var(--ops-muted)]">—</span>
                            )}
                          </TableCell>
                          <TableCell data-label="Detail" className="text-right">
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => openArchiveDetail(row.archiveId)}
                            >
                              View
                            </Button>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </OpsTableFrame>
              </div>
            ) : null}
            {orphanOwners.length > 0 ? (
              <div
                className={
                  households.length > 0 || archivedHouseholds.length > 0
                    ? "mt-8 space-y-3"
                    : "space-y-3"
                }
              >
                <p className="text-sm font-medium text-[var(--ops-muted)]">
                  Account only (no owned household)
                </p>
                <OpsTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Email</TableHead>
                        <TableHead>Name</TableHead>
                        <TableHead>Last seen</TableHead>
                        <TableHead className="text-right">Action</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {orphanOwners.map((row) => (
                        <TableRow key={row.userId}>
                          <TableCell
                            data-label="Email"
                            className="text-sm font-medium"
                          >
                            {row.email}
                            <span className="mt-0.5 block break-all font-mono text-sm font-normal text-[var(--ops-muted)]">
                              {row.userId}
                            </span>
                          </TableCell>
                          <TableCell data-label="Name" className="text-sm">
                            {row.name ?? "—"}
                          </TableCell>
                          <TableCell
                            data-label="Last seen"
                            className="text-sm text-[var(--ops-muted)]"
                          >
                            {formatOpsWhen(row.lastSeenAt)}
                          </TableCell>
                          <TableCell data-label="Action" className="text-right">
                            {canDeleteTenant ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                className="gap-1.5 border-[var(--ops-destructive)]/40 text-[var(--ops-destructive)]"
                                onClick={() => {
                                  setOrphanToDelete(row);
                                  setOrphanDeleteOpen(true);
                                }}
                              >
                                <Trash2 className="size-3.5" aria-hidden />
                                Delete…
                              </Button>
                            ) : (
                              <span className="text-xs text-[var(--ops-muted)]">
                                Super_admin only
                              </span>
                            )}
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </OpsTableFrame>
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ArchivedTenantDetailSheet
        archiveId={selectedArchiveId}
        open={archiveSheetOpen}
        onOpenChange={setArchiveSheetOpen}
      />
      <OrphanOwnerDeleteSheet
        open={orphanDeleteOpen}
        onOpenChange={(open) => {
          setOrphanDeleteOpen(open);
          if (!open) setOrphanToDelete(null);
        }}
        owner={orphanToDelete}
        busy={orphanDeleteMutation.isPending}
        onConfirm={(input) => {
          if (!orphanToDelete) return;
          orphanDeleteMutation.mutate({
            userId: orphanToDelete.userId,
            ...input,
          });
        }}
      />
    </>
  );
}
