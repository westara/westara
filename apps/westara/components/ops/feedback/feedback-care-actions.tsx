"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  type OpsFeedbackDetail,
  staffFeedbackReplyRecipient,
  staffMayReplyToFeedback,
} from "@/lib/ops/feedback-inbox-shared";
import {
  buildFeedbackReplyMailto,
  buildFeedbackReplyMessage,
  FEEDBACK_REPLY_BODY_MAX,
  FEEDBACK_REPLY_COOLDOWN_MS,
  FEEDBACK_REPLY_TEMPLATE_LABELS,
  type FeedbackReplyLocale,
  type FeedbackReplyTemplateId,
  feedbackReplySendBlocked,
  parseFeedbackBodyForOps,
  resolveFeedbackPagePath,
} from "@/lib/ops/feedback-ops-care-shared";

export function FeedbackCareActions({
  detail,
  canManage = false,
}: {
  detail: OpsFeedbackDetail;
  canManage?: boolean;
}) {
  const queryClient = useQueryClient();
  const parsed = parseFeedbackBodyForOps(detail.body);
  const pagePath = resolveFeedbackPagePath({
    pageUrl: detail.pageUrl,
    pageFromBody: parsed.pageFromBody,
  });
  const [locale, setLocale] = useState<FeedbackReplyLocale>("en");
  const [template, setTemplate] =
    useState<FeedbackReplyTemplateId>("looking_into");
  const templateKey = `${locale}\0${template}`;
  const templateBody = buildFeedbackReplyMessage({ locale, template });
  const [edit, setEdit] = useState<{ key: string; text: string } | null>(null);
  const body = edit?.key === templateKey ? edit.text : templateBody;
  const [localSentAtMs, setLocalSentAtMs] = useState<number | null>(null);

  useEffect(() => {
    if (localSentAtMs === null) return;
    const wait = localSentAtMs + FEEDBACK_REPLY_COOLDOWN_MS - Date.now();
    const timer = window.setTimeout(
      () => setLocalSentAtMs(null),
      Math.max(0, wait),
    );
    return () => window.clearTimeout(timer);
  }, [localSentAtMs]);

  const replyTo = staffFeedbackReplyRecipient({
    replyRequested: detail.replyRequested,
    userEmail: detail.userEmail,
  });
  const mailto = buildFeedbackReplyMailto({
    userEmail: replyTo,
    userMessage: parsed.userMessage,
    pageUrl: pagePath,
    supportRequestId: parsed.supportRequestId,
    locale,
    template,
    message: body,
  });

  const sendMutation = useMutation({
    mutationFn: async () => {
      const result = await captainFetchJson<{
        entry?: OpsFeedbackDetail;
        noteStamped?: boolean;
      }>(`/api/ops/feedback/${detail.id}/reply`, {
        method: "POST",
        body: JSON.stringify({
          locale,
          template,
          body,
        }),
      });
      return result;
    },
    onSuccess: (result) => {
      if (result.entry) {
        void queryClient.invalidateQueries({
          queryKey: ["ops-feedback-inbox"],
        });
        void queryClient.setQueryData(
          ["ops-feedback-detail", result.entry.id],
          {
            entry: result.entry,
          },
        );
      }
      setLocalSentAtMs(Date.now());
      toast.message("Reply sent");
    },
    onError: (error) => {
      if (error instanceof CaptainFetchError && error.status === 409) {
        setLocalSentAtMs(Date.now());
        void queryClient.invalidateQueries({
          queryKey: ["ops-feedback-detail", detail.id],
        });
        void queryClient.invalidateQueries({
          queryKey: ["ops-feedback-inbox"],
        });
        toast.message("Already sent");
        return;
      }
      toast.error(error instanceof Error ? error.message : "Could not send");
    },
  });

  const overLimit = body.length > FEEDBACK_REPLY_BODY_MAX;
  const alreadySent = feedbackReplySendBlocked({
    note: detail.internalNote,
    localSentAtMs,
  });
  const canSend =
    Boolean(replyTo) && body.trim().length > 0 && !alreadySent && !overLimit;

  if (!staffMayReplyToFeedback(detail.replyRequested)) {
    return (
      <p className="text-xs text-[var(--ops-muted)]">No reply requested</p>
    );
  }

  if (!canManage) {
    if (!replyTo) {
      return (
        <p className="text-xs text-[var(--ops-muted)]">
          No email on file for reply
        </p>
      );
    }
    return mailto ? (
      <a
        href={mailto}
        className="captain-focus-ring text-xs text-[var(--ops-muted)] hover:text-[var(--ops-fg)]"
      >
        Open in Zoho
      </a>
    ) : null;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <p className="text-xs font-medium uppercase tracking-wide text-[var(--ops-muted)]">
          Reply
        </p>
        <label className="sr-only" htmlFor="feedback-reply-template">
          Reply template
        </label>
        <select
          id="feedback-reply-template"
          value={template}
          onChange={(event) =>
            setTemplate(event.target.value as FeedbackReplyTemplateId)
          }
          className="ml-auto h-8 max-w-[11rem] rounded-md border border-[var(--ops-border)] bg-transparent px-2 text-xs"
        >
          {(
            Object.keys(
              FEEDBACK_REPLY_TEMPLATE_LABELS,
            ) as FeedbackReplyTemplateId[]
          ).map((id) => (
            <option key={id} value={id}>
              {FEEDBACK_REPLY_TEMPLATE_LABELS[id][locale]}
            </option>
          ))}
        </select>
        <div className="flex rounded-md border border-[var(--ops-border)] p-0.5">
          <Button
            type="button"
            size="sm"
            variant={locale === "en" ? "secondary" : "ghost"}
            className="h-7 px-2 text-xs"
            onClick={() => setLocale("en")}
          >
            EN
          </Button>
          <Button
            type="button"
            size="sm"
            variant={locale === "de" ? "secondary" : "ghost"}
            className="h-7 px-2 text-xs"
            onClick={() => setLocale("de")}
          >
            DE
          </Button>
        </div>
      </div>

      {replyTo ? (
        <>
          <label className="sr-only" htmlFor="feedback-reply-body">
            Reply body
          </label>
          <Textarea
            id="feedback-reply-body"
            value={body}
            onChange={(event) =>
              setEdit({ key: templateKey, text: event.target.value })
            }
            rows={6}
            className="min-h-[7.5rem] resize-y text-sm leading-relaxed"
            maxLength={FEEDBACK_REPLY_BODY_MAX}
          />
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
            <p className="text-xs text-[var(--ops-muted)]">
              From support@westara.io · Reply-To support@
              {overLimit
                ? ` · ${FEEDBACK_REPLY_BODY_MAX.toLocaleString("en-US")} character max`
                : ""}
            </p>
            <div className="ml-auto flex flex-wrap items-center gap-3">
              {mailto ? (
                <a
                  href={mailto}
                  className="captain-focus-ring text-xs text-[var(--ops-muted)] hover:text-[var(--ops-fg)]"
                >
                  Open in Zoho
                </a>
              ) : null}
              <Button
                type="button"
                size="sm"
                className="gap-1.5"
                disabled={!canSend || sendMutation.isPending}
                onClick={() => {
                  if (sendMutation.isPending || alreadySent) return;
                  sendMutation.mutate();
                }}
              >
                <Mail className="size-3.5" aria-hidden />
                {sendMutation.isPending
                  ? "Sending…"
                  : alreadySent
                    ? "Sent"
                    : "Send"}
              </Button>
            </div>
          </div>
        </>
      ) : (
        <p className="text-xs text-[var(--ops-muted)]">
          No email on file for reply
        </p>
      )}
    </div>
  );
}
