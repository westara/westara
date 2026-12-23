"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { FeedbackStatusPill } from "@/components/ops/feedback/feedback-status-pill";
import {
  OpsConfirmSheet,
  OpsDetailSheet,
  OpsSheetEmpty,
  OpsSheetError,
} from "@/components/ops/ops-detail-sheet";
import { OpsEmptyState } from "@/components/ops/ops-empty-state";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
import { HealthStatusPill, StatusPill } from "@/components/ops/status-pill";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  CONTACT_PLAN_LABELS,
  CONTACT_TOPIC_LABELS,
  CONTACT_WHERE_LABELS,
  type ContactInquiryDetail,
  type ContactInquiryListItem,
  type ContactInquiryStatus,
  isContactStatus,
  isContactTopic,
} from "@/lib/ops/contact-inbox-shared";
import { OPS_FEEDBACK_STATUS_LABELS } from "@/lib/ops/feedback-inbox-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  buildOpsSupportReplyTemplate,
  OPS_SUPPORT_REPLY_TEMPLATES,
  type OpsSupportReplyLocale,
  type OpsSupportReplyTemplateId,
  resolveOpsSupportReplyLocale,
} from "@/lib/ops/ops-support-composer-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { cn } from "@/lib/utils";

const STATUSES = ["new", "triaged", "resolved", "wont_fix"] as const;

type ContactFilters = {
  q: string;
  status: ContactInquiryStatus | "all";
  topic: string;
};

function filtersFromParams(params: URLSearchParams): ContactFilters {
  const statusRaw = params.get("status") ?? "new";
  const topicRaw = params.get("topic") ?? "";
  return {
    q: params.get("q") ?? "",
    status:
      statusRaw === "all"
        ? "all"
        : isContactStatus(statusRaw)
          ? statusRaw
          : "new",
    topic: isContactTopic(topicRaw) ? topicRaw : "",
  };
}

function listQuery(filters: ContactFilters): string {
  const params = new URLSearchParams();
  if (filters.q.trim()) params.set("q", filters.q.trim());
  if (filters.status !== "all") params.set("status", filters.status);
  if (filters.topic) params.set("topic", filters.topic);
  const qs = params.toString();
  return qs ? `?${qs}` : "";
}

export function OpsContactInboxPanel({
  canManage = false,
  embedded = false,
  onNewCount,
}: {
  canManage?: boolean;
  /** Rendered inside Feedback. Hides the page header and writes `source=website`. */
  embedded?: boolean;
  /** Reports latest count of unread/new contact inquiries to parent tab bar. */
  onNewCount?: (count: number) => void;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const filters = useMemo(
    () => filtersFromParams(searchParams),
    [searchParams],
  );
  const selectedId = searchParams.get("id");
  const filterKey = `${filters.q}|${filters.status}|${filters.topic}`;
  const [draftState, setDraftState] = useState(() => ({
    key: filterKey,
    q: filters.q,
  }));
  if (draftState.key !== filterKey) {
    setDraftState({ key: filterKey, q: filters.q });
  }

  const replaceUrl = (next: ContactFilters, id: string | null) => {
    const params = new URLSearchParams();
    if (embedded) params.set("source", "website");
    if (next.q.trim()) params.set("q", next.q.trim());
    if (next.status !== "new") params.set("status", next.status);
    if (next.topic) params.set("topic", next.topic);
    if (id) params.set("id", id);
    const qs = params.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };

  const queryString = listQuery(filters);
  const { data, isLoading, error, refetch, isFetching } = useQuery({
    queryKey: ["ops-contact-inbox", queryString],
    queryFn: () =>
      fetchOpsJson<{ entries: ContactInquiryListItem[]; newCount?: number }>(
        `/api/ops/contact${queryString}`,
      ),
  });
  const entries = data?.entries ?? [];
  const contactNewCount = data?.newCount;
  useEffect(() => {
    if (typeof contactNewCount === "number") {
      onNewCount?.(contactNewCount);
    }
  }, [contactNewCount, onNewCount]);

  const {
    data: detailData,
    isLoading: detailLoading,
    error: detailError,
  } = useQuery({
    queryKey: ["ops-contact-detail", selectedId],
    enabled: Boolean(selectedId),
    queryFn: () =>
      fetchOpsJson<{ entry: ContactInquiryDetail }>(
        `/api/ops/contact/${selectedId}`,
      ),
  });

  return (
    <div className="space-y-4">
      {embedded ? null : (
        <OpsPageHeader
          title="Contact"
          description="Messages from the website contact form. Email alerts follow the Feedback email switch. support@westara.io always gets a copy."
          backHref="/ops"
        />
      )}
      {!isLoading && !error && typeof data?.newCount === "number" ? (
        <WebsiteInboxStatus
          newCount={data.newCount}
          onShowNew={() =>
            replaceUrl({ ...filters, q: "", topic: "", status: "new" }, null)
          }
        />
      ) : null}

      <form
        className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center"
        onSubmit={(event) => {
          event.preventDefault();
          replaceUrl({ ...filters, q: draftState.q }, selectedId);
        }}
      >
        <Input
          value={draftState.q}
          onChange={(event) =>
            setDraftState((prev) => ({ ...prev, q: event.target.value }))
          }
          placeholder="Name, email, or message"
          aria-label="Search contact messages"
          className="captain-input h-11 sm:h-10 sm:max-w-xs"
        />
        <label className="sr-only" htmlFor="ops-contact-status">
          Status
        </label>
        <OpsSelect
          id="ops-contact-status"
          aria-label="Status"
          value={filters.status}
          onValueChange={(status) => {
            replaceUrl(
              {
                ...filters,
                status:
                  status === "all"
                    ? "all"
                    : isContactStatus(status)
                      ? status
                      : "new",
              },
              selectedId,
            );
          }}
          options={[
            ...STATUSES.map((status) => ({
              value: status,
              label: OPS_FEEDBACK_STATUS_LABELS[status],
            })),
            { value: "all", label: "All statuses" },
          ]}
        />
        <label className="sr-only" htmlFor="ops-contact-topic">
          Topic
        </label>
        <OpsSelect
          id="ops-contact-topic"
          aria-label="Topic"
          value={filters.topic}
          onValueChange={(topic) =>
            replaceUrl({ ...filters, topic }, selectedId)
          }
          options={[
            { value: "", label: "All topics" },
            ...Object.entries(CONTACT_TOPIC_LABELS).map(([id, label]) => ({
              value: id,
              label,
            })),
          ]}
        />
        <Button
          type="submit"
          variant="outline"
          className="min-h-11 sm:min-h-10"
        >
          Search
        </Button>
        {embedded ? null : (
          <Button
            type="button"
            variant="ghost"
            className="min-h-11 gap-1.5 sm:min-h-10"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            <RefreshCw
              className={cn("size-4", isFetching && "ops-spin")}
              aria-hidden
            />
            Refresh
          </Button>
        )}
      </form>

      {error ? (
        <OpsErrorCard
          title="Could not load contact"
          message={error instanceof Error ? error.message : "Try again."}
          onRetry={() => void refetch()}
          retrying={isFetching}
        />
      ) : null}

      {isLoading ? (
        <OpsEmptyState message="Loading messages…" />
      ) : !error && entries.length === 0 ? (
        <OpsEmptyState
          title="No messages"
          message="Nothing matches this filter."
        />
      ) : !error ? (
        <>
          <ul className="space-y-2 md:hidden">
            {entries.map((row) => (
              <li key={row.id}>
                <button
                  type="button"
                  className="w-full rounded-md border border-[var(--ops-border)] px-3 py-3 text-left"
                  onClick={() => replaceUrl(filters, row.id)}
                >
                  <p className="text-sm text-[var(--ops-muted)]">
                    {formatOpsWhen(row.createdAt)}
                  </p>
                  <p className="mt-1 text-sm font-medium text-[var(--ops-fg)]">
                    {CONTACT_TOPIC_LABELS[row.topic]}
                    {row.hasScreenshot ? " · Screenshot" : ""}
                  </p>
                  <p className="mt-1 line-clamp-3 text-sm text-[var(--ops-muted)]">
                    {row.messagePreview}
                  </p>
                  <p className="mt-2 text-sm text-[var(--ops-fg)]">
                    {row.name}
                  </p>
                  <p className="text-sm text-[var(--ops-muted)]">{row.email}</p>
                  <div className="mt-2">
                    <FeedbackStatusPill status={row.status} />
                  </div>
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
                    <TableHead>Status</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {entries.map((row) => (
                    <TableRow
                      key={row.id}
                      className="cursor-pointer"
                      tabIndex={0}
                      onClick={() => replaceUrl(filters, row.id)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter" || event.key === " ") {
                          event.preventDefault();
                          replaceUrl(filters, row.id);
                        }
                      }}
                    >
                      <TableCell className="whitespace-nowrap text-sm text-[var(--ops-muted)]">
                        {formatOpsWhen(row.createdAt)}
                      </TableCell>
                      <TableCell className="max-w-[24rem] text-sm">
                        <span className="block font-medium text-[var(--ops-fg)]">
                          {CONTACT_TOPIC_LABELS[row.topic]}
                          {row.hasScreenshot ? " · Screenshot" : ""}
                        </span>
                        <span className="mt-1 line-clamp-2 block text-[var(--ops-muted)]">
                          {row.messagePreview}
                        </span>
                      </TableCell>
                      <TableCell className="max-w-[14rem] text-sm">
                        <span className="block font-medium text-[var(--ops-fg)]">
                          {row.name}
                        </span>
                        <span className="block text-[var(--ops-muted)]">
                          {row.email}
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
      ) : null}

      <OpsDetailSheet
        open={Boolean(selectedId)}
        onOpenChange={(next) => {
          if (!next) replaceUrl(filters, null);
        }}
        title="Website message"
        description="Reply from Westara Support. A sent reply marks a new message as triaged."
        size="xl"
        loading={detailLoading}
        contentClassName="space-y-4"
      >
        {detailError ? (
          <OpsSheetError
            message={
              detailError instanceof Error
                ? detailError.message
                : "Could not open this message."
            }
          />
        ) : null}
        {!detailLoading && !detailError && !detailData?.entry ? (
          <OpsSheetEmpty message="Message not found." />
        ) : null}
        {detailData?.entry ? (
          <ContactDetail
            key={detailData.entry.id}
            detail={detailData.entry}
            canManage={canManage}
            onDeleted={() => replaceUrl(filters, null)}
          />
        ) : null}
      </OpsDetailSheet>
    </div>
  );
}

function ContactDetail({
  detail,
  canManage,
  onDeleted,
}: {
  detail: ContactInquiryDetail;
  canManage: boolean;
  onDeleted: () => void;
}) {
  const [revealed, setRevealed] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: () =>
      fetchOpsJson<{ ok: true; id: string }>(`/api/ops/contact/${detail.id}`, {
        method: "DELETE",
      }),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ops-contact-inbox"] });
      queryClient.removeQueries({
        queryKey: ["ops-contact-detail", detail.id],
      });
      toast.message("Message deleted");
      setConfirmOpen(false);
      onDeleted();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not delete");
    },
  });
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <FeedbackStatusPill status={detail.status} />
        <span className="text-sm text-[var(--ops-muted)]">
          {CONTACT_TOPIC_LABELS[detail.topic]}
          {detail.where ? ` · ${CONTACT_WHERE_LABELS[detail.where]}` : ""}
          {detail.plan ? ` · ${CONTACT_PLAN_LABELS[detail.plan]}` : ""}
          {` · ${detail.locale.toUpperCase()}`}
        </span>
        <span className="text-sm text-[var(--ops-muted)]">
          {formatOpsWhen(detail.createdAt)}
        </span>
      </div>
      <p className="text-base font-semibold text-[var(--ops-fg)]">
        {detail.name}
      </p>
      <div className="flex flex-wrap items-center gap-3 text-sm">
        <a
          className="captain-focus-ring text-[var(--ops-fg)] underline-offset-2 hover:underline"
          href={`mailto:${detail.email}`}
        >
          {detail.email}
        </a>
        <button
          type="button"
          className="captain-focus-ring min-h-11 text-sm text-[var(--ops-muted)] hover:text-[var(--ops-fg)] sm:min-h-8"
          onClick={() =>
            void copyOpsText(detail.email, "Email copied", "message")
          }
        >
          Copy
        </button>
        <Link
          href={`/ops/search?q=${encodeURIComponent(detail.email)}`}
          className="captain-focus-ring text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
        >
          Search tenant
        </Link>
        <Link
          href={`/ops/support?q=${encodeURIComponent(detail.email)}`}
          className="captain-focus-ring text-sm text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
        >
          Support tickets
        </Link>
      </div>
      <p className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-3 py-3 text-sm leading-relaxed">
        {detail.message}
      </p>
      <p className="text-sm text-[var(--ops-muted)]">
        {detail.confirmationSentAt
          ? `Confirmation sent ${formatOpsWhen(detail.confirmationSentAt)}`
          : "Confirmation email was not sent"}
      </p>
      {detail.screenshotDataUrl ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--ops-fg)]">Screenshot</p>
          <p className="text-sm text-[var(--ops-muted)]">
            May include a screen from the visitor. Reveal only when needed.
          </p>
          {revealed ? (
            <div className="overflow-hidden rounded-md border border-[var(--ops-border)]">
              <Image
                src={detail.screenshotDataUrl}
                alt="Screenshot from the website contact form"
                width={800}
                height={480}
                unoptimized
                className="h-auto max-h-80 w-full object-contain object-top"
              />
            </div>
          ) : (
            <Button
              type="button"
              variant="outline"
              className="min-h-11"
              onClick={() => setRevealed(true)}
            >
              Reveal screenshot
            </Button>
          )}
        </div>
      ) : null}
      {detail.replies.length > 0 ? (
        <div className="space-y-2">
          <p className="text-sm font-medium text-[var(--ops-fg)]">Replies</p>
          <ul className="space-y-2">
            {detail.replies.map((reply) => (
              <li
                key={`${reply.sentAt}-${reply.actorUserId}`}
                className="rounded-md border border-[var(--ops-border)] px-3 py-2"
              >
                <p className="text-sm text-[var(--ops-muted)]">
                  {formatOpsWhen(reply.sentAt)}
                </p>
                <p className="mt-1 whitespace-pre-wrap text-sm">{reply.body}</p>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {detail.resolvedAt ? (
        <p className="text-sm text-[var(--ops-muted)]">
          Closed {formatOpsWhen(detail.resolvedAt)}
          {detail.resolvedByEmail ? ` · ${detail.resolvedByEmail}` : ""}
        </p>
      ) : null}
      {canManage ? <ContactEditor detail={detail} /> : null}
      {canManage ? (
        <Button
          type="button"
          variant="outline"
          className="min-h-11"
          onClick={() => setConfirmOpen(true)}
        >
          Delete message
        </Button>
      ) : null}
      <OpsConfirmSheet
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title="Delete this message?"
        description="The message, the screenshot, and stored replies are removed. The visitor is not emailed. This cannot be undone."
        summary={
          <p className="text-sm text-[var(--ops-fg)]">
            {detail.name} · {detail.email}
          </p>
        }
        confirmLabel="Delete"
        busy={remove.isPending}
        onConfirm={() => remove.mutate()}
      />
    </div>
  );
}

function WebsiteInboxStatus({
  newCount,
  onShowNew,
}: {
  newCount: number;
  onShowNew: () => void;
}) {
  if (newCount === 0) {
    return (
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <HealthStatusPill status="ok" okLabel="No action" />
      </div>
    );
  }
  return (
    <button
      type="button"
      className="rounded-full"
      aria-label={`${newCount} new website messages. Show new only.`}
      onClick={onShowNew}
    >
      <StatusPill status="idle" label={`New · ${newCount}`} />
    </button>
  );
}

function ContactEditor({ detail }: { detail: ContactInquiryDetail }) {
  const queryClient = useQueryClient();
  const serverNote = detail.internalNote ?? "";
  const [note, setNote] = useState(serverNote);
  const [seenNote, setSeenNote] = useState(serverNote);
  const [status, setStatus] = useState<ContactInquiryStatus>(detail.status);
  const [seenStatus, setSeenStatus] = useState(detail.status);
  const [reply, setReply] = useState("");
  if (serverNote !== seenNote && note === seenNote) {
    setSeenNote(serverNote);
    setNote(serverNote);
  }
  if (detail.status !== seenStatus && status === seenStatus) {
    setSeenStatus(detail.status);
    setStatus(detail.status);
  }

  const patch = useMutation({
    mutationFn: (body: {
      status?: ContactInquiryStatus;
      internalNote?: string | null;
    }) =>
      fetchOpsJson<{ entry: ContactInquiryDetail }>(
        `/api/ops/contact/${detail.id}`,
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    onSuccess: (body) => {
      void queryClient.invalidateQueries({ queryKey: ["ops-contact-inbox"] });
      queryClient.setQueryData(["ops-contact-detail", detail.id], body);
      toast.message("Saved");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not save");
    },
  });

  const sendReply = useMutation({
    mutationFn: () =>
      fetchOpsJson<{ entry: ContactInquiryDetail }>(
        `/api/ops/contact/${detail.id}/reply`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ body: reply.trim() }),
        },
      ),
    onSuccess: (body) => {
      setReply("");
      setSelectedTemplate("");
      void queryClient.invalidateQueries({ queryKey: ["ops-contact-inbox"] });
      queryClient.setQueryData(["ops-contact-detail", detail.id], body);
      toast.message("Reply sent");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not send");
    },
  });

  const [replyLocale, setReplyLocale] = useState<OpsSupportReplyLocale>(() =>
    resolveOpsSupportReplyLocale(detail.locale),
  );
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const noteChanged = note.trim() !== serverNote.trim();

  function switchReplyLocale(nextLocale: OpsSupportReplyLocale) {
    if (nextLocale === replyLocale) return;
    if (selectedTemplate) {
      const prevTemplate = buildOpsSupportReplyTemplate(
        selectedTemplate as OpsSupportReplyTemplateId,
        replyLocale,
      );
      if (reply === prevTemplate) {
        setReply(
          buildOpsSupportReplyTemplate(
            selectedTemplate as OpsSupportReplyTemplateId,
            nextLocale,
          ),
        );
      }
    }
    setReplyLocale(nextLocale);
  }

  return (
    <div className="space-y-3 rounded-md border border-[var(--ops-border)] px-3 py-3">
      <p className="text-sm font-medium text-[var(--ops-fg)]">Triage</p>
      <div className="grid gap-1 text-sm">
        <label htmlFor="ops-contact-next-status">Status</label>
        <OpsSelect
          id="ops-contact-next-status"
          className="w-full"
          value={status}
          onValueChange={(next) => {
            if (isContactStatus(next)) {
              setStatus(next);
            }
          }}
          options={STATUSES.map((item) => ({
            value: item,
            label: OPS_FEEDBACK_STATUS_LABELS[item],
          }))}
        />
      </div>
      <label className="grid gap-1 text-sm" htmlFor="ops-contact-note">
        Internal note
        <Textarea
          id="ops-contact-note"
          value={note}
          maxLength={5000}
          rows={3}
          onChange={(event) => setNote(event.target.value)}
        />
      </label>
      <Button
        type="button"
        className="min-h-11"
        disabled={patch.isPending || (status === detail.status && !noteChanged)}
        onClick={() =>
          patch.mutate({
            ...(status !== detail.status ? { status } : {}),
            ...(noteChanged ? { internalNote: note.trim() || null } : {}),
          })
        }
      >
        Save
      </Button>
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <label className="text-sm" htmlFor="ops-contact-reply">
            Reply to {detail.name}
          </label>
          <div className="flex flex-wrap items-center gap-1.5">
            <OpsSelect
              size="sm"
              align="end"
              aria-label="Insert reply template"
              placeholder="Insert template…"
              value={selectedTemplate}
              className="h-8 max-w-[11.5rem] px-2.5 text-xs sm:h-8"
              onValueChange={(next) => {
                if (!next) return;
                setSelectedTemplate(next);
                setReply(
                  buildOpsSupportReplyTemplate(
                    next as OpsSupportReplyTemplateId,
                    replyLocale,
                  ),
                );
              }}
              options={OPS_SUPPORT_REPLY_TEMPLATES.map((tpl) => ({
                value: tpl.id,
                label: tpl.label[replyLocale],
              }))}
            />
            <div className="flex rounded-md border border-[var(--ops-border)] p-0.5">
              <Button
                type="button"
                size="sm"
                variant={replyLocale === "en" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                onClick={() => switchReplyLocale("en")}
              >
                EN
              </Button>
              <Button
                type="button"
                size="sm"
                variant={replyLocale === "de" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                onClick={() => switchReplyLocale("de")}
              >
                DE
              </Button>
            </div>
          </div>
        </div>
        <Textarea
          id="ops-contact-reply"
          value={reply}
          maxLength={5000}
          rows={5}
          placeholder="Your reply is sent as written, inside the Westara Support email."
          onChange={(event) => setReply(event.target.value)}
        />
      </div>
      <Button
        type="button"
        className="captain-button-gold min-h-11"
        disabled={sendReply.isPending || reply.trim().length === 0}
        onClick={() => sendReply.mutate()}
      >
        Send reply
      </Button>
    </div>
  );
}
