"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

import { OpsConfirmSheet } from "@/components/ops/ops-detail-sheet";
import { OpsSelect } from "@/components/ops/ops-select";
import {
  OpsSupportShortcutCard,
  setOpsSupportHelpOpen,
} from "@/components/ops/ops-support-shortcuts";
import { Button } from "@/components/ui/button";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Textarea } from "@/components/ui/textarea";
import { toast } from "@/lib/captain/toast/captain-toast";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import {
  buildOpsSupportReplyTemplate,
  OPS_SUPPORT_REPLY_TEMPLATES,
  type OpsSupportReplyLocale,
  type OpsSupportReplyTemplateId,
  opsSupportComposerIntent,
  opsSupportReplyPreview,
  resolveOpsSupportReplyLocale,
} from "@/lib/ops/ops-support-composer-shared";
import type { OpsSupportTicketDetail } from "@/lib/ops/ops-support-ticket-shared";

type ComposerMode = "reply" | "note";

export function OpsSupportComposer({
  detail,
  ticketRef,
}: {
  detail: OpsSupportTicketDetail;
  ticketRef: string;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<ComposerMode>("reply");
  const [body, setBody] = useState("");
  const [templateLocale, setTemplateLocale] = useState<OpsSupportReplyLocale>(
    () => resolveOpsSupportReplyLocale(detail.locale),
  );
  const [selectedTemplate, setSelectedTemplate] = useState("");
  const [confirmSend, setConfirmSend] = useState(false);
  const [confirmClose, setConfirmClose] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const spam = detail.status === "spam";
  const closed = detail.status === "closed" || spam;
  const text = body.trim();
  const sending = mode === "reply";

  function remember(next: OpsSupportTicketDetail) {
    queryClient.setQueryData(["ops-support-ticket", ticketRef], next);
    void queryClient.invalidateQueries({ queryKey: ["ops-support-queue"] });
  }

  const reply = useMutation({
    mutationFn: () =>
      fetchOpsJson<OpsSupportTicketDetail>(
        `/api/ops/support/tickets/${encodeURIComponent(ticketRef)}/reply`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ body: text }),
        },
      ),
    onSuccess: (next) => {
      setConfirmSend(false);
      setBody("");
      setSelectedTemplate("");
      remember(next);
      toast.message("Reply sent");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Could not send");
    },
  });

  const note = useMutation({
    mutationFn: () =>
      fetchOpsJson<OpsSupportTicketDetail>(
        `/api/ops/support/tickets/${encodeURIComponent(ticketRef)}/note`,
        {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ body: text }),
        },
      ),
    onSuccess: (next) => {
      setBody("");
      setSelectedTemplate("");
      remember(next);
      toast.message("Note saved");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Could not save the note",
      );
    },
  });

  const resolve = useMutation({
    mutationFn: () =>
      fetchOpsJson<OpsSupportTicketDetail>(
        `/api/ops/support/tickets/${encodeURIComponent(ticketRef)}`,
        {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            status: "closed",
            severity: detail.severity,
          }),
        },
      ),
    onSuccess: (next) => {
      setConfirmClose(false);
      remember(next);
      toast.message("Ticket closed");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Could not close the ticket",
      );
    },
  });

  useEffect(() => {
    setOpsSupportHelpOpen(helpOpen);
    return () => setOpsSupportHelpOpen(false);
  }, [helpOpen]);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target;
      const typing =
        target instanceof HTMLElement &&
        Boolean(
          target.closest("input, textarea, select, [contenteditable='true']"),
        );
      if (event.key === "Escape" && helpOpen) {
        event.preventDefault();
        setHelpOpen(false);
        return;
      }
      if (typing || helpOpen || confirmSend || confirmClose) return;
      if (event.key === "r") {
        event.preventDefault();
        setMode("reply");
        document.getElementById("ops-support-reply")?.focus();
        return;
      }
      if (event.key === "e" && !closed) {
        event.preventDefault();
        setConfirmClose(true);
        return;
      }
      if (event.key === "/") {
        event.preventDefault();
        router.push("/ops/support?focus=search");
        return;
      }
      if (event.key === "?") {
        event.preventDefault();
        setHelpOpen(true);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [closed, confirmClose, confirmSend, helpOpen, router]);

  const pending = reply.isPending || note.isPending || resolve.isPending;
  const intent = opsSupportComposerIntent({
    mode,
    body,
    spam,
    pending,
  });
  const canSend = intent === "confirm-reply";
  const canSave = intent === "save-note";

  function switchTemplateLocale(nextLocale: OpsSupportReplyLocale) {
    if (nextLocale === templateLocale) return;
    if (selectedTemplate) {
      const prevTemplate = buildOpsSupportReplyTemplate(
        selectedTemplate as OpsSupportReplyTemplateId,
        templateLocale,
      );
      if (body === prevTemplate) {
        setBody(
          buildOpsSupportReplyTemplate(
            selectedTemplate as OpsSupportReplyTemplateId,
            nextLocale,
          ),
        );
      }
    }
    setTemplateLocale(nextLocale);
  }

  return (
    <form
      className="space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        if (intent === "confirm-reply") {
          setConfirmSend(true);
          return;
        }
        if (intent === "save-note") note.mutate();
      }}
    >
      {helpOpen ? (
        <OpsSupportShortcutCard onClose={() => setHelpOpen(false)} />
      ) : null}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <SegmentedControl
          aria-label="Write"
          value={mode}
          disabled={pending}
          onChange={setMode}
          options={[
            { value: "reply", label: "Reply to requester" },
            { value: "note", label: "Internal note" },
          ]}
        />
        {sending && !spam ? (
          <div className="flex flex-wrap items-center gap-1.5">
            <OpsSelect
              size="sm"
              align="end"
              aria-label="Insert reply template"
              placeholder="Insert template…"
              value={selectedTemplate}
              disabled={pending}
              className="h-8 max-w-[12rem] px-2.5 text-xs sm:h-8"
              onValueChange={(next) => {
                if (!next) return;
                setSelectedTemplate(next);
                setBody(
                  buildOpsSupportReplyTemplate(
                    next as OpsSupportReplyTemplateId,
                    templateLocale,
                  ),
                );
              }}
              options={OPS_SUPPORT_REPLY_TEMPLATES.map((tpl) => ({
                value: tpl.id,
                label: tpl.label[templateLocale],
              }))}
            />
            <div className="flex rounded-md border border-[var(--ops-border)] p-0.5">
              <Button
                type="button"
                size="sm"
                variant={templateLocale === "en" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                onClick={() => switchTemplateLocale("en")}
              >
                EN
              </Button>
              <Button
                type="button"
                size="sm"
                variant={templateLocale === "de" ? "secondary" : "ghost"}
                className="h-7 px-2 text-xs"
                onClick={() => switchTemplateLocale("de")}
              >
                DE
              </Button>
            </div>
          </div>
        ) : null}
      </div>
      {spam && sending ? (
        <p className="text-sm text-[var(--ops-muted)]">
          Spam tickets are not mailed.
        </p>
      ) : (
        <Textarea
          value={body}
          disabled={pending}
          rows={5}
          maxLength={5000}
          id="ops-support-reply"
          aria-label={sending ? "Reply" : "Internal note"}
          placeholder={sending ? "Reply" : "Internal note"}
          className="min-h-28 text-base sm:text-sm"
          onChange={(event) => setBody(event.target.value)}
        />
      )}
      <div className="flex flex-wrap items-center gap-3">
        {sending ? (
          <Button
            type="submit"
            className="min-h-11 sm:min-h-9"
            disabled={!canSend}
          >
            {reply.isPending ? "Sending…" : "Send"}
          </Button>
        ) : (
          <Button
            type="submit"
            className="min-h-11 sm:min-h-9"
            disabled={!canSave}
          >
            {note.isPending ? "Saving…" : "Save note"}
          </Button>
        )}
        {sending ? (
          <p className="max-w-xs text-sm text-[var(--ops-muted)]">
            Send asks once, then mails this address. A send stays locked until
            it goes out.
          </p>
        ) : null}
        {closed ? null : (
          <Button
            type="button"
            variant="outline"
            className="min-h-11 sm:min-h-9 sm:ml-auto"
            disabled={pending}
            onClick={() => setConfirmClose(true)}
          >
            Mark resolved
          </Button>
        )}
      </div>
      <OpsConfirmSheet
        open={confirmSend}
        onOpenChange={setConfirmSend}
        title="Send this reply?"
        description="This mails the requester. The ticket moves to Waiting."
        confirmLabel="Send reply"
        confirmVariant="default"
        busy={reply.isPending}
        onConfirm={() => reply.mutate()}
        summary={
          <div className="space-y-2">
            <p className="break-all text-sm text-[var(--ops-fg)]">
              {detail.email}
            </p>
            <p className="whitespace-pre-wrap break-words text-sm text-[var(--ops-muted)]">
              {opsSupportReplyPreview(text)}
            </p>
          </div>
        }
      />
      <OpsConfirmSheet
        open={confirmClose}
        onOpenChange={setConfirmClose}
        title="Close this ticket?"
        description="It leaves the queue. The closed time is what retention uses."
        confirmLabel="Close ticket"
        confirmVariant="destructive"
        busy={resolve.isPending}
        onConfirm={() => resolve.mutate()}
        summary={
          <p className="text-sm text-[var(--ops-fg)]">
            {detail.ref}. {detail.subject}
          </p>
        }
      />
    </form>
  );
}
