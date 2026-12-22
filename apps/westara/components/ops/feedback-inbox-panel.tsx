"use client";

import { useIsFetching, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { OpsContactInboxPanel } from "@/components/ops/contact-inbox-panel";
import { FeedbackDetailSheet } from "@/components/ops/feedback/feedback-detail-sheet";
import {
  FeedbackPriorityMark,
  FeedbackStatusPill,
} from "@/components/ops/feedback/feedback-status-pill";
import type { FeedbackTriageActionRef } from "@/components/ops/feedback/feedback-triage-editor";
import { FeedbackAlertPrefs } from "@/components/ops/feedback-alert-prefs";
import {
  OPS_HELP_USEFUL_STATS_QUERY_KEY,
  OpsHelpUsefulStatsPanel,
} from "@/components/ops/help-useful-stats-panel";
import { OpsAiFeedbackPanel } from "@/components/ops/ops-ai-feedback-panel";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { planLabel } from "@/components/ops/tenant-search-ui-shared";
import { Button } from "@/components/ui/button";
import { LocaleDateInput } from "@/components/ui/german-date-input";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  buildOpsFeedbackListPath,
  OPS_FEEDBACK_DEFAULT_FILTERS,
  OPS_FEEDBACK_STATUS_LABELS,
  OPS_FEEDBACK_TOPIC_LABELS,
  type OpsFeedbackDetail,
  type OpsFeedbackFilters,
  type OpsFeedbackListItem,
  type OpsFeedbackStatus,
  opsFeedbackSentimentOptions,
  opsFeedbackStatusOptions,
  opsFeedbackTopicOptions,
  parseOpsFeedbackFiltersFromSearchParams,
  serializeOpsFeedbackFiltersToSearchParams,
} from "@/lib/ops/feedback-inbox-shared";
import {
  parseFeedbackBodyForOps,
  pickNextOpenFeedbackId,
  resolveFeedbackPagePath,
} from "@/lib/ops/feedback-ops-care-shared";
import {
  feedbackDisplayPagePath,
  OPS_FEEDBACK_PLAN_FILTER_LABELS,
  OPS_FEEDBACK_PLAN_FILTERS,
  OPS_FEEDBACK_REPLY_STATUSES,
  type OpsFeedbackReplyCounts,
  type OpsFeedbackReplyStatus,
} from "@/lib/ops/feedback-reply-queue-shared";
import { OPS_AI_FEEDBACK_QUERY_KEY } from "@/lib/ops/ops-ai-query-shared";
import {
  parseOpsFeedbackPageTab,
  parseOpsFeedbackSource,
} from "@/lib/ops/ops-feedback-tabs-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

type FeedbackFilters = OpsFeedbackFilters;

const DEFAULT_FILTERS = OPS_FEEDBACK_DEFAULT_FILTERS;

const REPLY_SCAN_LABELS: Record<OpsFeedbackReplyStatus, string> = {
  offen: "Reply open",
  beantwortet: "Answered",
  keine: "No reply",
};

function buildFeedbackQuery(filters: FeedbackFilters, limit = "100"): string {
  const params = serializeOpsFeedbackFiltersToSearchParams(filters);
  params.set("limit", limit);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

const EMPTY_REPLY_COUNTS: OpsFeedbackReplyCounts = {
  offen: 0,
  beantwortet: 0,
  keine: 0,
};

function hasExtraFilters(filters: FeedbackFilters): boolean {
  return Boolean(
    filters.topic ||
      filters.sentiment ||
      filters.negativeOnly ||
      filters.plan ||
      filters.pagePath ||
      filters.status ||
      filters.from ||
      filters.to ||
      filters.replyStatus ||
      filters.replyWish,
  );
}

const FEEDBACK_VIEWS = [
  { id: "website", label: "Inbox Website Form" },
  { id: "app", label: "Inbox App Feedback" },
  { id: "votes", label: "Votes" },
] as const;

type FeedbackView = (typeof FEEDBACK_VIEWS)[number]["id"];

function feedbackViewHref(view: FeedbackView): string {
  if (view === "votes") return "/ops/feedback?tab=votes";
  if (view === "website") return "/ops/feedback?source=website";
  return "/ops/feedback";
}

type OpsFeedbackInboxPanelProps = {
  canManage?: boolean;
};

export function OpsFeedbackInboxPanel({
  canManage = false,
}: OpsFeedbackInboxPanelProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const tab = parseOpsFeedbackPageTab(searchParams.get("tab"));
  const source = parseOpsFeedbackSource(searchParams.get("source"));
  const isCaptains = tab === "inbox" && source === "captains";
  const isWebsite = tab === "inbox" && source === "website";
  const votesFetching =
    useIsFetching({ queryKey: OPS_HELP_USEFUL_STATS_QUERY_KEY }) > 0;
  const aiFetching = useIsFetching({ queryKey: OPS_AI_FEEDBACK_QUERY_KEY }) > 0;
  const inboxFetching = useIsFetching({ queryKey: ["ops-feedback-inbox"] }) > 0;
  const contactFetching =
    useIsFetching({ queryKey: ["ops-contact-inbox"] }) > 0;
  const urlId = isCaptains ? searchParams.get("id") : null;

  useEffect(() => {
    const rawTab = searchParams.get("tab");
    const rawSource = searchParams.get("source");
    const tabAlias =
      rawTab === "ai" ||
      rawTab === "thumbs" ||
      rawTab === "help" ||
      rawTab === "guides" ||
      rawTab === "useful";
    const sourceAlias = rawSource === "contact" || rawSource === "web";
    if (!tabAlias && !sourceAlias) return;
    const params = new URLSearchParams(searchParams.toString());
    if (tabAlias) params.set("tab", "votes");
    if (sourceAlias) params.set("source", "website");
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  }, [pathname, router, searchParams]);

  const view: FeedbackView =
    tab === "votes" ? "votes" : source === "website" ? "website" : "app";

  const setView = useCallback(
    (next: FeedbackView) => {
      if (next === view) return;
      router.replace(feedbackViewHref(next), { scroll: false });
    },
    [router, view],
  );

  const activeFilters = useMemo(
    () => parseOpsFeedbackFiltersFromSearchParams(searchParams),
    [searchParams],
  );

  const urlFilterKey = useMemo(
    () => buildOpsFeedbackListPath(activeFilters),
    [activeFilters],
  );

  const [draftState, setDraftState] = useState(() => ({
    key: urlFilterKey,
    filters: activeFilters,
  }));
  if (draftState.key !== urlFilterKey) {
    setDraftState({ key: urlFilterKey, filters: activeFilters });
  }
  const draftFilters = draftState.filters;
  const setDraftFilters = (
    next: FeedbackFilters | ((prev: FeedbackFilters) => FeedbackFilters),
  ) => {
    setDraftState((prev) => {
      const base = prev.key === urlFilterKey ? prev.filters : activeFilters;
      const filters = typeof next === "function" ? next(base) : next;
      return { key: urlFilterKey, filters };
    });
  };

  const selectedId = urlId;
  const sheetOpen = Boolean(urlId);

  const replaceFilters = useCallback(
    (next: FeedbackFilters, options?: { id?: string | null }) => {
      const nextId = options && "id" in options ? options.id : urlId;
      router.replace(buildOpsFeedbackListPath(next, { id: nextId }), {
        scroll: false,
      });
    },
    [router, urlId],
  );

  const queryString = useMemo(
    () => buildFeedbackQuery(activeFilters),
    [activeFilters],
  );

  const { data, isLoading, error, isFetching } = useQuery({
    queryKey: ["ops-feedback-inbox", queryString],
    queryFn: () =>
      fetchOpsJson<{
        entries: OpsFeedbackListItem[];
        replyCounts?: OpsFeedbackReplyCounts;
      }>(`/api/ops/feedback${queryString}`),
    enabled: isCaptains,
  });

  const entries = useMemo(() => data?.entries ?? [], [data?.entries]);
  const replyCounts = data?.replyCounts ?? EMPTY_REPLY_COUNTS;

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
  } = useQuery({
    queryKey: ["ops-feedback-detail", selectedId],
    enabled: isCaptains && sheetOpen && Boolean(selectedId),
    queryFn: () =>
      fetchOpsJson<{ entry: OpsFeedbackDetail }>(
        `/api/ops/feedback/${selectedId}`,
      ),
  });

  const detail = detailData?.entry ?? null;
  const detailParsed = detail ? parseFeedbackBodyForOps(detail.body) : null;
  const detailPage = detail
    ? resolveFeedbackPagePath({
        pageUrl: detail.pageUrl,
        pageFromBody: detailParsed?.pageFromBody,
      })
    : null;

  const closeSheet = useCallback(() => {
    replaceFilters(activeFilters, { id: null });
  }, [activeFilters, replaceFilters]);

  const openSheet = useCallback(
    (id: string) => {
      replaceFilters(activeFilters, { id });
    },
    [activeFilters, replaceFilters],
  );

  const goToNextOpen = useCallback(
    (fromId: string) => {
      const adjusted = entries.map((row) =>
        row.id === fromId
          ? { id: row.id, status: "resolved" as OpsFeedbackStatus }
          : { id: row.id, status: row.status },
      );
      const nextId = pickNextOpenFeedbackId(adjusted, fromId);
      if (nextId) {
        toast.message("Next open item");
        openSheet(nextId);
        return;
      }
      toast.message("Queue clear for this filter");
      closeSheet();
    },
    [closeSheet, entries, openSheet],
  );

  const nextOpenId =
    selectedId != null
      ? pickNextOpenFeedbackId(
          entries.map((e) => ({ id: e.id, status: e.status })),
          selectedId,
        )
      : null;

  const actionShortcutRef = useRef<FeedbackTriageActionRef | null>(null);

  useEffect(() => {
    if (!isCaptains || !sheetOpen) return;

    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      if (target instanceof HTMLElement) {
        const tag = target.tagName;
        if (
          tag === "INPUT" ||
          tag === "TEXTAREA" ||
          tag === "SELECT" ||
          target.isContentEditable
        ) {
          return;
        }
      }
      const key = event.key.toLowerCase();
      if (key === "n") {
        event.preventDefault();
        if (nextOpenId) {
          openSheet(nextOpenId);
        } else if (selectedId) {
          goToNextOpen(selectedId);
        }
        return;
      }
      if (key === "r" && canManage) {
        event.preventDefault();
        actionShortcutRef.current?.resolve?.();
        return;
      }
      if (key === "c" && canManage) {
        event.preventDefault();
        actionShortcutRef.current?.claim?.();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    isCaptains,
    sheetOpen,
    nextOpenId,
    selectedId,
    canManage,
    goToNextOpen,
    openSheet,
  ]);

  const refreshing =
    tab === "votes"
      ? votesFetching || aiFetching
      : isWebsite
        ? contactFetching
        : inboxFetching;

  const refresh = () => {
    if (tab === "votes") {
      void queryClient.invalidateQueries({
        queryKey: OPS_HELP_USEFUL_STATS_QUERY_KEY,
      });
      void queryClient.invalidateQueries({
        queryKey: OPS_AI_FEEDBACK_QUERY_KEY,
      });
      return;
    }
    if (isWebsite) {
      void queryClient.invalidateQueries({ queryKey: ["ops-contact-inbox"] });
      void queryClient.invalidateQueries({ queryKey: ["ops-contact-detail"] });
      return;
    }
    void queryClient.invalidateQueries({ queryKey: ["ops-feedback-inbox"] });
    if (selectedId) {
      void queryClient.invalidateQueries({
        queryKey: ["ops-feedback-detail", selectedId],
      });
    }
  };

  const description =
    tab === "votes" ? (
      "Was this useful? Counts only. No reply."
    ) : isWebsite ? (
      "Messages from the website contact form."
    ) : (
      <>
        Captain notes and screenshots. A reply with the two-working-day clock is
        on{" "}
        <Link
          href="/ops/support"
          className="font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
        >
          Support
        </Link>
        .
      </>
    );

  return (
    <div className="space-y-6">
      <OpsPageHeader
        title="Feedback"
        description={description}
        backHref="/ops"
        actions={
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={refreshing}
            aria-label={refreshing ? "Refreshing…" : "Refresh"}
            onClick={refresh}
          >
            <RefreshCw
              className={cn("size-3.5", refreshing && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        }
      />

      <div className="space-y-2">
        <OpsPageTabs
          aria-label="Feedback"
          tabs={FEEDBACK_VIEWS}
          activeTab={view}
          onTabChange={setView}
        />
        {tab === "inbox" ? (
          <div className="flex flex-wrap items-start gap-x-4 gap-y-1">
            <FeedbackAlertPrefs confirmToken={searchParams.get("wa")} />
            {isCaptains ? <FeedbackRetentionNote /> : null}
          </div>
        ) : null}
      </div>

      {tab === "votes" ? (
        <div className="space-y-8">
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-medium text-[var(--ops-fg)]">
                Help & Learn
              </h2>
              <p className="text-sm text-[var(--ops-muted)]">
                Ja / Eher nicht. Counts only.
              </p>
            </div>
            <OpsHelpUsefulStatsPanel embedded />
          </section>
          <section className="space-y-3">
            <div>
              <h2 className="text-base font-medium text-[var(--ops-fg)]">
                Grok
              </h2>
              <p className="text-sm text-[var(--ops-muted)]">
                Thumbs on Ask, Explain, insights, and Übersicht. No captain
                text.
              </p>
            </div>
            <OpsAiFeedbackPanel />
          </section>
        </div>
      ) : null}

      {isWebsite ? (
        <OpsContactInboxPanel embedded canManage={canManage} />
      ) : null}

      {isCaptains ? (
        <>
          <form
            className="flex flex-wrap items-center gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              replaceFilters(draftFilters);
            }}
          >
            <Input
              value={draftFilters.q}
              onChange={(event) =>
                setDraftFilters((prev) => ({
                  ...prev,
                  q: event.target.value,
                }))
              }
              placeholder="Message text, not email"
              aria-label="Message text"
              className="captain-input h-11 sm:h-10 sm:max-w-xs"
            />
            <Button type="submit" size="sm" className="min-h-11 sm:min-h-9">
              Search
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="min-h-11 sm:min-h-9"
              onClick={() => {
                setDraftFilters(DEFAULT_FILTERS);
                replaceFilters(DEFAULT_FILTERS);
              }}
            >
              Clear
            </Button>

            <details
              key={hasExtraFilters(activeFilters) ? "more-open" : "more-shut"}
              {...(hasExtraFilters(activeFilters) ? { open: true } : {})}
              className="rounded-md border border-[var(--ops-border)] px-3 py-2"
            >
              <summary className="cursor-pointer text-sm text-[var(--ops-fg)]">
                More filters
              </summary>
              <div className="mt-3 flex flex-wrap gap-2">
                <select
                  value={draftFilters.replyStatus}
                  onChange={(event) => {
                    const replyStatus = event.target
                      .value as FeedbackFilters["replyStatus"];
                    const next = { ...draftFilters, replyStatus };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="captain-input captain-focus-ring h-11 text-sm sm:h-10"
                  aria-label="Reply status"
                >
                  <option value="">Any reply status</option>
                  {OPS_FEEDBACK_REPLY_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {REPLY_SCAN_LABELS[status]} · {replyCounts[status]}
                    </option>
                  ))}
                </select>
                <select
                  value={draftFilters.replyWish}
                  onChange={(event) => {
                    const next = {
                      ...draftFilters,
                      replyWish: event.target
                        .value as FeedbackFilters["replyWish"],
                    };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="captain-input captain-focus-ring h-11 text-sm sm:h-10"
                  aria-label="Reply asked"
                >
                  <option value="">Any reply wish</option>
                  <option value="yes">Asked for a reply</option>
                  <option value="no">No reply asked</option>
                </select>
                <label className="flex min-h-11 items-center gap-2 px-1 text-sm text-[var(--ops-fg)] sm:min-h-10">
                  <input
                    type="checkbox"
                    className="size-4 rounded border-input"
                    checked={draftFilters.negativeOnly}
                    onChange={(event) => {
                      const next = {
                        ...draftFilters,
                        negativeOnly: event.target.checked,
                        sentiment: "",
                      };
                      setDraftFilters(next);
                      replaceFilters(next);
                    }}
                  />
                  Negative only
                </label>
                <select
                  value={draftFilters.status}
                  onChange={(event) => {
                    const next = {
                      ...draftFilters,
                      status: event.target.value,
                    };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="captain-input captain-focus-ring h-11 text-sm sm:h-10"
                  aria-label="Status"
                >
                  <option value="">All statuses</option>
                  {opsFeedbackStatusOptions().map((status) => (
                    <option key={status} value={status}>
                      {OPS_FEEDBACK_STATUS_LABELS[status]}
                    </option>
                  ))}
                </select>
                <select
                  value={draftFilters.topic}
                  onChange={(event) => {
                    const next = { ...draftFilters, topic: event.target.value };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="captain-input captain-focus-ring h-11 text-sm sm:h-10"
                  aria-label="Topic"
                >
                  <option value="">All topics</option>
                  {opsFeedbackTopicOptions().map((topic) => (
                    <option key={topic} value={topic}>
                      {OPS_FEEDBACK_TOPIC_LABELS[topic]}
                    </option>
                  ))}
                </select>
                <select
                  value={draftFilters.sentiment}
                  onChange={(event) => {
                    const next = {
                      ...draftFilters,
                      sentiment: event.target.value,
                      negativeOnly: false,
                    };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="captain-input captain-focus-ring h-11 text-sm sm:h-10"
                  aria-label="Sentiment"
                >
                  <option value="">All sentiment</option>
                  {opsFeedbackSentimentOptions().map((sentiment) => (
                    <option key={sentiment} value={sentiment}>
                      {sentiment}
                    </option>
                  ))}
                </select>
                <select
                  value={draftFilters.plan}
                  onChange={(event) => {
                    const next = { ...draftFilters, plan: event.target.value };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="captain-input captain-focus-ring h-11 text-sm sm:h-10"
                  aria-label="Tariff"
                >
                  <option value="">All tariffs</option>
                  {OPS_FEEDBACK_PLAN_FILTERS.map((plan) => (
                    <option key={plan} value={plan}>
                      {OPS_FEEDBACK_PLAN_FILTER_LABELS[plan]}
                    </option>
                  ))}
                </select>
                <Input
                  value={draftFilters.pagePath}
                  onChange={(event) =>
                    setDraftFilters((prev) => ({
                      ...prev,
                      pagePath: event.target.value,
                    }))
                  }
                  placeholder="Page path"
                  aria-label="Page path"
                  className="captain-input h-11 sm:h-10 sm:max-w-[12rem]"
                />
                <LocaleDateInput
                  value={draftFilters.from}
                  onChange={(from) => {
                    const next = { ...draftFilters, from };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="h-11 rounded-md border border-input bg-transparent px-2.5 text-sm sm:h-10"
                  wrapperClassName="w-[11.25rem] shrink-0"
                  aria-label="From date"
                />
                <LocaleDateInput
                  value={draftFilters.to}
                  onChange={(to) => {
                    const next = { ...draftFilters, to };
                    setDraftFilters(next);
                    replaceFilters(next);
                  }}
                  className="h-11 rounded-md border border-input bg-transparent px-2.5 text-sm sm:h-10"
                  wrapperClassName="w-[11.25rem] shrink-0"
                  aria-label="To date"
                />
              </div>
            </details>
          </form>

          {error ? (
            <OpsErrorCard
              title="Could not load feedback"
              message={error.message}
              onRetry={refresh}
              retrying={isFetching}
            />
          ) : null}

          {entries.length > 0 ? (
            <>
              <p className="text-sm text-[var(--ops-muted)]">
                {entries.length} message{entries.length === 1 ? "" : "s"}
              </p>
              <ul className="space-y-2 md:hidden">
                {entries.map((row) => (
                  <li key={row.id}>
                    <button
                      type="button"
                      className="w-full rounded-md border border-[var(--ops-border)] px-3 py-2 text-left"
                      onClick={() => openSheet(row.id)}
                    >
                      <FeedbackQueueFacts row={row} />
                    </button>
                  </li>
                ))}
              </ul>
              <div className="hidden md:block">
                <OpsTableFrame>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>When</TableHead>
                        <TableHead>Message</TableHead>
                        <TableHead>From</TableHead>
                        <TableHead>Reply</TableHead>
                        <TableHead>Status</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {entries.map((row) => (
                        <TableRow
                          key={row.id}
                          className="cursor-pointer"
                          onClick={() => openSheet(row.id)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter" || event.key === " ") {
                              event.preventDefault();
                              openSheet(row.id);
                            }
                          }}
                          tabIndex={0}
                          data-testid={`ops-feedback-row-${row.id}`}
                        >
                          <TableCell className="whitespace-nowrap text-sm text-[var(--ops-muted)]">
                            {formatOpsWhen(row.createdAt)}
                            {row.deletionSoon ? (
                              <span className="ml-2">Deletes soon</span>
                            ) : null}
                          </TableCell>
                          <TableCell className="max-w-[28rem] whitespace-normal">
                            <FeedbackMessageFacts row={row} />
                          </TableCell>
                          <TableCell className="max-w-[16rem] whitespace-normal text-sm">
                            <FeedbackFromFacts row={row} />
                          </TableCell>
                          <TableCell className="whitespace-nowrap text-sm">
                            {row.replyRequested ? "Asked" : "No"}
                            <span className="text-[var(--ops-muted)]">
                              {" "}
                              · {REPLY_SCAN_LABELS[row.replyStatus]}
                            </span>
                          </TableCell>
                          <TableCell>
                            <FeedbackStatusPill status={row.status} />
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </OpsTableFrame>
              </div>
            </>
          ) : !isLoading && !error ? (
            <OpsEmptyState
              title="No messages"
              message="Nothing matches these filters."
            />
          ) : isLoading ? (
            <p className="text-sm text-[var(--ops-muted)]" role="status">
              Loading…
            </p>
          ) : null}

          <FeedbackDetailSheet
            open={sheetOpen}
            onClose={closeSheet}
            loading={detailLoading}
            error={detailError instanceof Error ? detailError : null}
            detail={detail}
            parsed={detailParsed}
            pagePath={detailPage}
            nextOpenId={nextOpenId}
            canManage={canManage}
            onOpenId={openSheet}
            onTerminalStatus={goToNextOpen}
            actionShortcutRef={actionShortcutRef}
          />
        </>
      ) : null}
    </div>
  );
}

function FeedbackMessageFacts({ row }: { row: OpsFeedbackListItem }) {
  const page = feedbackDisplayPagePath(row.pageUrl);
  const trail = [page, row.hasScreenshot ? "Screenshot" : null]
    .filter(Boolean)
    .join(" · ");
  return (
    <div className="min-w-0 text-sm">
      <p className="flex min-w-0 items-baseline gap-x-2">
        <span aria-hidden className="shrink-0">
          {row.sentiment}
        </span>
        <span className="shrink-0 font-medium text-[var(--ops-fg)]">
          {OPS_FEEDBACK_TOPIC_LABELS[row.topic]}
        </span>
        <FeedbackPriorityMark priority={row.priority} />
        <span className="min-w-0 truncate text-[var(--ops-muted)]">
          {row.bodyPreview}
        </span>
      </p>
      {trail ? (
        <p className="truncate font-mono text-[var(--ops-muted)]">{trail}</p>
      ) : null}
    </div>
  );
}

function FeedbackFromFacts({ row }: { row: OpsFeedbackListItem }) {
  const plan = row.planId ? planLabel(row.planId) : null;
  const meta = [row.householdName, plan].filter(Boolean).join(" · ");
  return (
    <p className="truncate">
      {row.userEmail ?? "No account email"}
      {meta ? <span className="text-[var(--ops-muted)]"> · {meta}</span> : null}
    </p>
  );
}

function FeedbackQueueFacts({ row }: { row: OpsFeedbackListItem }) {
  return (
    <div className="space-y-1">
      <p className="text-sm text-[var(--ops-muted)]">
        {formatOpsWhen(row.createdAt)}
        {row.deletionSoon ? " · Deletes soon" : ""}
      </p>
      <FeedbackMessageFacts row={row} />
      <FeedbackFromFacts row={row} />
      <div className="flex flex-wrap items-center gap-2">
        <FeedbackStatusPill status={row.status} />
        <span className="text-sm text-[var(--ops-muted)]">
          {row.replyRequested ? "Asked" : "No"} ·{" "}
          {REPLY_SCAN_LABELS[row.replyStatus]}
        </span>
      </div>
    </div>
  );
}

function FeedbackRetentionNote() {
  return (
    <details className="max-w-prose text-sm text-[var(--ops-muted)]">
      <summary className="captain-focus-ring inline-flex min-h-11 cursor-pointer list-none items-center hover:text-[var(--ops-fg)] sm:min-h-9 [&::-webkit-details-marker]:hidden">
        Kept 12 months
      </summary>
      <p className="mt-1 leading-relaxed">
        Captain messages are deleted 12 months after they arrive. A daily job
        does that. Delete on a message removes it now, including the screenshot.
      </p>
    </details>
  );
}
