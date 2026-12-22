"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useSession } from "next-auth/react";
import { type MutableRefObject, useCallback, useEffect, useState } from "react";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  OPS_FEEDBACK_STATUS_HINTS,
  OPS_FEEDBACK_STATUS_LABELS,
  type OpsFeedbackDetail,
  type OpsFeedbackStatus,
} from "@/lib/ops/feedback-inbox-shared";
import {
  buildFeedbackClaimNoteLine,
  feedbackNoteHasClaim,
  isTerminalFeedbackStatusForQueue,
  mergeFeedbackInternalNote,
  mergeIncomingReplyStamps,
} from "@/lib/ops/feedback-ops-care-shared";

export type FeedbackTriageActionRef = {
  resolve: (() => void) | null;
  claim: (() => void) | null;
};

export function FeedbackTriageEditor({
  detail,
  onTerminalStatus,
  actionShortcutRef,
}: {
  detail: OpsFeedbackDetail;
  /** After resolve / won't fix — hop to next open or close. */
  onTerminalStatus?: (entryId: string) => void;
  /** Parent keyboard shortcut: resolve / claim. */
  actionShortcutRef?: MutableRefObject<FeedbackTriageActionRef | null>;
}) {
  const queryClient = useQueryClient();
  const { data: session } = useSession();
  const serverNote = detail.internalNote ?? "";
  const [draftNote, setDraftNote] = useState(serverNote);
  const [seenServerNote, setSeenServerNote] = useState(serverNote);
  if (serverNote !== seenServerNote) {
    setSeenServerNote(serverNote);
    if (draftNote.trim() === seenServerNote.trim()) {
      setDraftNote(serverNote);
    } else {
      setDraftNote(mergeIncomingReplyStamps(draftNote, serverNote));
    }
  }

  const saveMutation = useMutation({
    mutationFn: async (input: {
      id: string;
      status?: OpsFeedbackStatus;
      internal_note?: string | null;
    }) => {
      const body = await captainFetchJson<{
        entry?: OpsFeedbackDetail;
      }>(`/api/ops/feedback/${input.id}`, {
        method: "PATCH",
        body: JSON.stringify({
          status: input.status,
          internal_note: input.internal_note,
        }),
      });
      return body.entry ?? null;
    },
    onSuccess: (entry, variables) => {
      if (!entry) return;
      void queryClient.invalidateQueries({ queryKey: ["ops-feedback-inbox"] });
      void queryClient.setQueryData(["ops-feedback-detail", entry.id], {
        entry,
      });
      if (
        variables.status === "triaged" &&
        entry.internalNote?.includes("Claimed")
      ) {
        toast.message("You're on it");
      } else {
        const label = variables.status
          ? OPS_FEEDBACK_STATUS_LABELS[variables.status]
          : "Note saved";
        toast.message(label);
      }
      if (
        variables.status &&
        isTerminalFeedbackStatusForQueue(variables.status)
      ) {
        onTerminalStatus?.(entry.id);
      }
    },
  });

  const noteChanged = draftNote.trim() !== (detail.internalNote ?? "").trim();

  const markAnswered = useMutation({
    mutationFn: async () => {
      const note = noteChanged
        ? mergeIncomingReplyStamps(
            draftNote.trim() || "",
            detail.internalNote,
          ) || null
        : undefined;
      const body = await captainFetchJson<{ entry?: OpsFeedbackDetail }>(
        `/api/ops/feedback/${detail.id}/answered`,
        {
          method: "POST",
          body: JSON.stringify(
            note !== undefined ? { internal_note: note } : {},
          ),
        },
      );
      return body.entry ?? null;
    },
    onSuccess: (entry) => {
      if (!entry) return;
      void queryClient.invalidateQueries({ queryKey: ["ops-feedback-inbox"] });
      void queryClient.setQueryData(["ops-feedback-detail", entry.id], {
        entry,
      });
      toast.message("Als beantwortet markiert");
    },
  });

  const saveWithStatus = useCallback(
    (status: OpsFeedbackStatus, noteOverride?: string) => {
      const note =
        noteOverride !== undefined
          ? mergeIncomingReplyStamps(noteOverride, detail.internalNote)
          : noteChanged
            ? mergeIncomingReplyStamps(
                draftNote.trim() || "",
                detail.internalNote,
              ) || null
            : undefined;
      saveMutation.mutate({
        id: detail.id,
        status,
        ...(note !== undefined ? { internal_note: note } : {}),
      });
    },
    [detail.id, detail.internalNote, draftNote, noteChanged, saveMutation],
  );

  const claimIt = useCallback(() => {
    if (
      feedbackNoteHasClaim(draftNote) ||
      feedbackNoteHasClaim(detail.internalNote)
    ) {
      // Already claimed — still ensure status is triaged, no duplicate stamp.
      if (detail.status === "new") {
        saveWithStatus("triaged");
      }
      toast.message("Already claimed");
      return;
    }
    const claimLine = buildFeedbackClaimNoteLine({
      operatorLabel: session?.user?.email ?? session?.user?.name ?? null,
    });
    const merged = mergeFeedbackInternalNote(draftNote, claimLine);
    setDraftNote(merged);
    saveWithStatus("triaged", merged);
  }, [
    detail.internalNote,
    detail.status,
    draftNote,
    saveWithStatus,
    session?.user?.email,
    session?.user?.name,
  ]);

  useEffect(() => {
    if (!actionShortcutRef) return;
    actionShortcutRef.current = {
      resolve: () => {
        if (detail.status === "new" || detail.status === "triaged") {
          saveWithStatus("resolved");
        }
      },
      claim: () => {
        if (detail.status === "new") {
          claimIt();
        }
      },
    };
    return () => {
      actionShortcutRef.current = null;
    };
  }, [actionShortcutRef, claimIt, detail.status, saveWithStatus]);

  const saveNoteOnly = () => {
    if (!noteChanged) return;
    saveMutation.mutate({
      id: detail.id,
      internal_note:
        mergeIncomingReplyStamps(draftNote.trim() || "", detail.internalNote) ||
        null,
    });
  };

  return (
    <div className="space-y-3 rounded-md border border-[var(--ops-border)] px-3 py-3">
      <p className="text-xs font-medium uppercase tracking-wide text-[var(--ops-muted)]">
        Operator actions
      </p>

      <div className="flex flex-wrap gap-2">
        {detail.status === "new" ? (
          <Button
            type="button"
            size="sm"
            disabled={saveMutation.isPending}
            onClick={claimIt}
          >
            I&apos;m on it
          </Button>
        ) : null}
        {detail.status === "new" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saveMutation.isPending}
            title={OPS_FEEDBACK_STATUS_HINTS.triaged}
            onClick={() => saveWithStatus("triaged")}
          >
            Mark triaged
          </Button>
        ) : null}
        {detail.status === "new" || detail.status === "triaged" ? (
          <Button
            type="button"
            size="sm"
            variant={detail.status === "new" ? "outline" : "default"}
            disabled={saveMutation.isPending}
            onClick={() => saveWithStatus("resolved")}
          >
            Resolve
          </Button>
        ) : null}
        {detail.status === "new" || detail.status === "triaged" ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={saveMutation.isPending}
            onClick={() => saveWithStatus("wont_fix")}
          >
            Won&apos;t fix
          </Button>
        ) : null}
        {detail.status === "resolved" || detail.status === "wont_fix" ? (
          <Button
            type="button"
            size="sm"
            variant="ghost"
            disabled={saveMutation.isPending}
            onClick={() => saveWithStatus("triaged")}
          >
            Reopen
          </Button>
        ) : null}
      </div>
      <p className="text-[11px] text-[var(--ops-muted)]">
        Shortcuts: <kbd className="font-mono">N</kbd> next ·{" "}
        <kbd className="font-mono">R</kbd> resolve
        {detail.status === "new" ? (
          <>
            {" "}
            · <kbd className="font-mono">C</kbd> claim
          </>
        ) : null}
      </p>

      <div className="space-y-2">
        <label htmlFor="feedback-internal-note" className="text-sm font-medium">
          Interne Notiz
        </label>
        <Textarea
          id="feedback-internal-note"
          value={draftNote}
          onChange={(event) => setDraftNote(event.target.value)}
          rows={3}
          placeholder="Nur fürs Team. Geht nicht an die Person."
          className="min-h-[4.5rem] resize-y text-sm"
        />
      </div>

      {saveMutation.error ? (
        <OpsErrorCard
          title="Could not save"
          message={saveMutation.error.message}
          onRetry={() => {
            if (noteChanged) saveNoteOnly();
          }}
          retrying={saveMutation.isPending}
        />
      ) : null}
      {markAnswered.error ? (
        <OpsErrorCard
          title="Konnte nicht markieren"
          message={markAnswered.error.message}
          onRetry={() => markAnswered.mutate()}
          retrying={markAnswered.isPending}
        />
      ) : null}

      {detail.replyStatus !== "beantwortet" ? (
        <Button
          type="button"
          size="sm"
          disabled={saveMutation.isPending || markAnswered.isPending}
          onClick={() => markAnswered.mutate()}
        >
          Als beantwortet markieren
        </Button>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={saveMutation.isPending || !noteChanged}
          onClick={saveNoteOnly}
        >
          {saveMutation.isPending ? "Saving…" : "Save note"}
        </Button>
        <p className="text-xs text-[var(--ops-muted)]">
          Status: {OPS_FEEDBACK_STATUS_LABELS[detail.status]}
          {detail.status === "triaged" ? (
            <span className="opacity-80">
              {" "}
              · {OPS_FEEDBACK_STATUS_HINTS.triaged}
            </span>
          ) : null}
        </p>
      </div>
    </div>
  );
}
