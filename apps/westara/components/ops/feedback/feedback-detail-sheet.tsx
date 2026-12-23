"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Copy } from "lucide-react";
import Link from "next/link";
import { type RefObject, useState } from "react";
import { FeedbackCareActions } from "@/components/ops/feedback/feedback-care-actions";
import {
  FeedbackPriorityMark,
  FeedbackStatusPill,
} from "@/components/ops/feedback/feedback-status-pill";
import {
  type FeedbackTriageActionRef,
  FeedbackTriageEditor,
} from "@/components/ops/feedback/feedback-triage-editor";
import {
  OpsConfirmSheet,
  OpsDetailSheet,
  OpsSheetEmpty,
  OpsSheetError,
} from "@/components/ops/ops-detail-sheet";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { copyOpsText } from "@/components/ops/staff-mfa-copy";
import { Button } from "@/components/ui/button";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  OPS_FEEDBACK_TOPIC_LABELS,
  type OpsFeedbackDetail,
  staffFeedbackReplyRecipient,
} from "@/lib/ops/feedback-inbox-shared";
import {
  feedbackPageAreaLabel,
  type parseFeedbackBodyForOps,
} from "@/lib/ops/feedback-ops-care-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import { buildOpsTenantDetailPath } from "@/lib/ops/tenant-search-shared";

type ParsedBody = ReturnType<typeof parseFeedbackBodyForOps>;

export function FeedbackDetailSheet({
  open,
  onClose,
  loading,
  error,
  detail,
  parsed,
  pagePath,
  nextOpenId,
  canManage,
  onOpenId,
  onTerminalStatus,
  actionShortcutRef,
}: {
  open: boolean;
  onClose: () => void;
  loading: boolean;
  error: Error | null;
  detail: OpsFeedbackDetail | null;
  parsed: ParsedBody | null;
  pagePath: string | null;
  nextOpenId: string | null;
  canManage: boolean;
  onOpenId: (id: string) => void;
  onTerminalStatus: (fromId: string) => void;
  actionShortcutRef: RefObject<FeedbackTriageActionRef | null>;
}) {
  const replyTo = detail
    ? staffFeedbackReplyRecipient({
        replyRequested: detail.replyRequested,
        userEmail: detail.userEmail,
      })
    : null;
  const detailId = detail?.id ?? null;
  const [confirmFor, setConfirmFor] = useState<string | null>(null);
  const confirmOpen = confirmFor != null && confirmFor === detailId;
  const queryClient = useQueryClient();
  const remove = useMutation({
    mutationFn: (id: string) =>
      fetchOpsJson<{ ok: true; id: string }>(`/api/ops/feedback/${id}`, {
        method: "DELETE",
      }),
    onSuccess: (_body, id) => {
      void queryClient.invalidateQueries({ queryKey: ["ops-feedback-inbox"] });
      queryClient.removeQueries({ queryKey: ["ops-feedback-detail", id] });
      toast.message("Message deleted");
      setConfirmFor(null);
      onClose();
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not delete");
    },
  });

  return (
    <>
      <OpsDetailSheet
        open={open}
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title="Feedback"
        description="Reply only to the account email"
        size="xl"
        mobileFullBleed
        loading={loading}
        contentClassName="space-y-4"
      >
        {error ? <OpsSheetError message={error.message} /> : null}
        {!loading && !error && !detail ? (
          <OpsSheetEmpty message="Feedback entry not found." />
        ) : null}
        {detail && parsed ? (
          <>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xl leading-none" aria-hidden>
                  {detail.sentiment}
                </span>
                <FeedbackStatusPill status={detail.status} />
                <FeedbackPriorityMark priority={detail.priority} />
                <span className="text-sm text-[var(--ops-muted)]">
                  {formatOpsWhen(detail.createdAt)}
                </span>
                {feedbackPageAreaLabel(pagePath) ? (
                  <OpsMetricChip className="text-sm">
                    {feedbackPageAreaLabel(pagePath)}
                  </OpsMetricChip>
                ) : null}
                {detail.topic !== "general" ? (
                  <OpsMetricChip className="text-sm">
                    {OPS_FEEDBACK_TOPIC_LABELS[detail.topic]}
                  </OpsMetricChip>
                ) : null}
                {nextOpenId ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    className="ml-auto"
                    onClick={() => onOpenId(nextOpenId)}
                  >
                    Next open
                  </Button>
                ) : null}
              </div>
              <div className="space-y-2 text-sm">
                <p>
                  {detail.replyRequested
                    ? "Asked for a reply"
                    : "No reply asked"}
                  {detail.answeredAt
                    ? ` · Answered ${formatOpsWhen(detail.answeredAt)}${
                        detail.answeredByEmail
                          ? ` · ${detail.answeredByEmail}`
                          : ""
                      }`
                    : ""}
                </p>
                {detail.deletionSoon ? (
                  <p className="text-[var(--ops-muted)]">
                    Deletes within a month
                  </p>
                ) : null}
                {detail.userEmail ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <span>{detail.userEmail}</span>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() =>
                        void copyOpsText(
                          detail.userEmail ?? "",
                          "Email copied",
                          "message",
                        )
                      }
                    >
                      Copy
                    </Button>
                    {replyTo ? (
                      <a
                        className="captain-focus-ring text-sm underline"
                        href={`mailto:${replyTo}`}
                      >
                        Email
                      </a>
                    ) : null}
                    {detail.householdId ? (
                      <Link
                        href={buildOpsTenantDetailPath(detail.householdId)}
                        className="captain-focus-ring text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                      >
                        Open tenant
                      </Link>
                    ) : null}
                    <Link
                      href={`/ops/support?q=${encodeURIComponent(detail.userEmail)}`}
                      className="captain-focus-ring text-sm text-[var(--ops-muted)] underline-offset-2 hover:text-[var(--ops-fg)] hover:underline"
                    >
                      Support tickets
                    </Link>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <p className="text-[var(--ops-muted)]">No account email</p>
                    {detail.householdId ? (
                      <Link
                        href={buildOpsTenantDetailPath(detail.householdId)}
                        className="captain-focus-ring text-sm font-medium text-[var(--ops-fg)] underline-offset-2 hover:underline"
                      >
                        Open tenant
                      </Link>
                    ) : null}
                  </div>
                )}
                <p className="text-[var(--ops-muted)]">
                  Deleted 12 months after it arrived.
                </p>
              </div>
              <p className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-3 py-3 text-sm leading-relaxed">
                {parsed.userMessage || (
                  <span className="text-[var(--ops-muted)]">
                    (No message text — metadata only)
                  </span>
                )}
              </p>
            </div>

            {(parsed.supportRequestId || pagePath) && (
              <div className="flex flex-wrap gap-2">
                {parsed.supportRequestId ? (
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-2.5 py-1.5 font-mono text-sm text-[var(--ops-fg)] transition-colors hover:bg-[var(--ops-hover)] sm:min-h-9"
                    onClick={() =>
                      void copyOpsText(
                        parsed.supportRequestId ?? "",
                        "Support reference copied",
                        "message",
                      )
                    }
                  >
                    <span className="text-[var(--ops-muted)]">Ref</span>
                    {parsed.supportRequestId}
                    <Copy
                      className="size-3 text-[var(--ops-muted)]"
                      aria-hidden
                    />
                  </button>
                ) : null}
                {pagePath ? (
                  <button
                    type="button"
                    className="inline-flex min-h-11 items-center gap-1.5 rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-2.5 py-1.5 font-mono text-sm text-[var(--ops-fg)] transition-colors hover:bg-[var(--ops-hover)] sm:min-h-9"
                    onClick={() =>
                      void copyOpsText(pagePath, "Page path copied", "message")
                    }
                  >
                    <span className="text-[var(--ops-muted)]">Page</span>
                    {pagePath}
                    <Copy
                      className="size-3 text-[var(--ops-muted)]"
                      aria-hidden
                    />
                  </button>
                ) : null}
              </div>
            )}

            <FeedbackCareActions
              key={`care-${detail.id}`}
              detail={detail}
              canManage={canManage}
            />

            {canManage ? (
              <>
                <FeedbackTriageEditor
                  key={`triage-${detail.id}`}
                  detail={detail}
                  onTerminalStatus={onTerminalStatus}
                  actionShortcutRef={actionShortcutRef}
                />
                <Button
                  type="button"
                  variant="outline"
                  className="min-h-11"
                  onClick={() => setConfirmFor(detail.id)}
                >
                  Delete message
                </Button>
              </>
            ) : detail.internalNote ? (
              <div className="space-y-2">
                <p className="text-sm font-medium text-[var(--ops-fg)]">
                  Internal note
                </p>
                <p className="whitespace-pre-wrap rounded-md border border-[var(--ops-border)] bg-[var(--ops-bg)] px-3 py-2 text-sm leading-relaxed">
                  {detail.internalNote}
                </p>
              </div>
            ) : null}
          </>
        ) : null}
      </OpsDetailSheet>
      {detail ? (
        <OpsConfirmSheet
          open={confirmOpen}
          onOpenChange={(next) => {
            if (!next) setConfirmFor(null);
          }}
          title="Delete this message?"
          description="The message, the screenshot, and the internal note are removed. This cannot be undone."
          summary={
            <p className="text-sm text-[var(--ops-fg)]">
              {OPS_FEEDBACK_TOPIC_LABELS[detail.topic]}
              {detail.userEmail ? ` · ${detail.userEmail}` : ""}
            </p>
          }
          confirmLabel="Delete"
          busy={remove.isPending}
          onConfirm={() => remove.mutate(detail.id)}
        />
      ) : null}
    </>
  );
}
