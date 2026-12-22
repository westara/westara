"use client";

import {
  keepPreviousData,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { RefreshCw, Search } from "lucide-react";
import { useState } from "react";
import {
  CompedEmptyState,
  CompedGrantSheet,
  CompedHouseholdList,
  CompedRevokeSheet,
  planLabel,
} from "@/components/ops/comped-plan-parts";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useCaptainSearchQuery } from "@/hooks/use-captain-search-query";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  type CompedGrantablePlan,
  type CompedHouseholdAdminRow,
  isCompedBillingMode,
} from "@/lib/billing/comped-plan-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  daysUntilCompedExpiry,
  isCompedExpiringSoon,
} from "@/lib/ops/ops-early-access-pulse-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { cn } from "@/lib/utils";

export function OpsCompedPlanPanel() {
  const queryClient = useQueryClient();
  const [searchInput, setSearchInput] = useState("");
  const compedSearch = useCaptainSearchQuery(searchInput, {
    onDraft: setSearchInput,
  });
  const [activeQuery, setActiveQuery] = useState("");
  const [grantTarget, setGrantTarget] =
    useState<CompedHouseholdAdminRow | null>(null);
  const [revokeTarget, setRevokeTarget] =
    useState<CompedHouseholdAdminRow | null>(null);

  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ops-comped-plans", activeQuery],
    placeholderData: keepPreviousData,
    queryFn: () => {
      const params = activeQuery ? `?q=${encodeURIComponent(activeQuery)}` : "";
      return fetchOpsJson<{ households: CompedHouseholdAdminRow[] }>(
        `/api/ops/comped-plans${params}`,
      );
    },
  });

  const grantMutation = useMutation({
    mutationFn: async (input: {
      householdId: string;
      plan: CompedGrantablePlan;
      until: string | null;
      note: string | null;
    }) => {
      await captainFetchJson(`/api/ops/comped-plans/${input.householdId}`, {
        method: "POST",
        body: JSON.stringify({
          plan: input.plan,
          until: input.until,
          note: input.note,
        }),
      });
    },
    onSuccess: () => {
      toast.success("Complimentary plan granted");
      setGrantTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["ops-comped-plans"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const revokeMutation = useMutation({
    mutationFn: async (householdId: string) => {
      await captainFetchJson(`/api/ops/comped-plans/${householdId}`, {
        method: "DELETE",
      });
    },
    onSuccess: () => {
      toast.success("Complimentary plan revoked");
      setRevokeTarget(null);
      void queryClient.invalidateQueries({ queryKey: ["ops-comped-plans"] });
    },
    onError: (err: Error) => {
      toast.error(err.message);
    },
  });

  const households = data?.households ?? [];
  const busy = grantMutation.isPending || revokeMutation.isPending;
  const listMode = activeQuery ? "search" : "active";
  const expiringSoon = households.filter(
    (row) =>
      isCompedBillingMode(row.billingMode) &&
      isCompedExpiringSoon(row.compedUntil),
  );

  function clearSearch() {
    setSearchInput("");
    setActiveQuery("");
  }

  return (
    <div className="space-y-6">
      {!activeQuery && expiringSoon.length > 0 ? (
        <Card className="border-amber-500/30 bg-[var(--ops-panel)]">
          <CardHeader className="pb-2">
            <CardTitle className="text-base">Expiring within 14 days</CardTitle>
            <CardDescription>
              Complimentary grants ending soon — extend or revoke from the list
              below.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ul className="m-0 space-y-2 p-0 list-none">
              {expiringSoon.map((row) => {
                const days = daysUntilCompedExpiry(row.compedUntil);
                return (
                  <li
                    key={row.householdId}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-[var(--ops-border)] px-3 py-2 text-sm"
                  >
                    <div className="min-w-0">
                      <p className="font-medium">{row.householdName}</p>
                      <p className="text-xs text-[var(--ops-muted)]">
                        {row.ownerEmail} · {planLabel(row.planId)}
                      </p>
                    </div>
                    <StatusPill
                      status="expiring"
                      label={
                        days == null
                          ? "Soon"
                          : days === 0
                            ? "Ends today"
                            : `${days}d left`
                      }
                    />
                  </li>
                );
              })}
            </ul>
          </CardContent>
        </Card>
      ) : null}

      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Search className="size-4 text-[var(--ops-muted)]" aria-hidden />
              Find a household
            </CardTitle>
            <CardDescription>
              Search by owner email, household name, or UUID to grant
              complimentary access. Every search is audited.
            </CardDescription>
          </div>
          {!activeQuery ? (
            <Button
              size="sm"
              variant="outline"
              className="min-h-10 gap-1.5"
              disabled={isFetching}
              onClick={() => void refetch()}
            >
              <RefreshCw
                className={cn("size-3.5", isFetching && "ops-spin")}
                aria-hidden
              />
              Refresh
            </Button>
          ) : null}
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-2 sm:flex-row sm:flex-wrap"
            onSubmit={(event) => {
              event.preventDefault();
              setActiveQuery(searchInput.trim());
            }}
          >
            <Input
              type="search"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
              placeholder="Owner email, household name, or UUID…"
              aria-label="Find a household"
              autoComplete="off"
              spellCheck={false}
              autoCorrect="off"
              autoCapitalize="off"
              enterKeyHint="search"
              className="captain-search-input h-10 min-w-0 flex-1 sm:max-w-lg"
              {...compedSearch.compositionProps}
            />
            <div className="flex gap-2">
              <Button
                type="submit"
                className="min-h-10 flex-1 gap-1.5 sm:flex-none"
              >
                <Search className="size-3.5" aria-hidden />
                Search
              </Button>
              {activeQuery ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="min-h-10"
                  onClick={clearSearch}
                >
                  Clear
                </Button>
              ) : null}
            </div>
          </form>
        </CardContent>
      </Card>

      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
        <CardHeader>
          <CardTitle className="text-base">
            {activeQuery ? "Search results" : "Active complimentary plans"}
          </CardTitle>
          <CardDescription>
            {isLoading
              ? "Loading…"
              : activeQuery
                ? `${households.length} match${households.length === 1 ? "" : "es"} — grant access from eligible rows`
                : `${households.length} household${households.length === 1 ? "" : "s"} with complimentary billing`}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {error ? (
            <OpsErrorCard
              title="Could not load complimentary plans"
              message={error.message}
              onRetry={() => void refetch()}
              retrying={isFetching}
            />
          ) : null}

          {!isLoading && !error && households.length === 0 ? (
            <CompedEmptyState
              variant={activeQuery ? "search" : "active"}
              onClearSearch={activeQuery ? clearSearch : undefined}
            />
          ) : null}

          {households.length > 0 ? (
            <CompedHouseholdList
              households={households}
              mode={listMode}
              busy={busy}
              onGrant={setGrantTarget}
              onRevoke={setRevokeTarget}
            />
          ) : null}
        </CardContent>
      </Card>

      {grantTarget ? (
        <CompedGrantSheet
          key={grantTarget.householdId}
          household={grantTarget}
          open
          onOpenChange={(open) => {
            if (!open) setGrantTarget(null);
          }}
          busy={grantMutation.isPending}
          onConfirm={(input) => grantMutation.mutate(input)}
        />
      ) : null}

      {revokeTarget ? (
        <CompedRevokeSheet
          key={revokeTarget.householdId}
          household={revokeTarget}
          open
          onOpenChange={(open) => {
            if (!open) setRevokeTarget(null);
          }}
          busy={revokeMutation.isPending}
          onConfirm={(householdId) => revokeMutation.mutate(householdId)}
        />
      ) : null}
    </div>
  );
}
