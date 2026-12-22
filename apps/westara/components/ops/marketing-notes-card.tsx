"use client";

import { useMutation, useQuery } from "@tanstack/react-query";
import { Mail } from "lucide-react";
import { useMemo, useState } from "react";

import { Field } from "@/components/ops/marketing-gtm-ui-shared";
import {
  OpsDetailSheet,
  OpsSheetActions,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { EmailNotesOpsCounts } from "@/lib/captain/comms/email-notes-consent-shared";
import type {
  NotesDraftPreviewResult,
  NotesDraftSendResult,
} from "@/lib/captain/comms/email-notes-send-shared";
import {
  EMAIL_NOTES_DRAFT_BODY_MAX,
  EMAIL_NOTES_DRAFT_SEND_CAP,
  EMAIL_NOTES_DRAFT_SUBJECT_MAX,
} from "@/lib/captain/comms/email-notes-send-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

const EMPTY_DRAFT = {
  subject: "",
  body: "",
};

type Props = {
  /** Live send needs billing:publish_gtm. Preview stays on billing:comped. */
  canPublish?: boolean;
};

export function OpsMarketingNotesCard({ canPublish = false }: Props) {
  const [sheetOpen, setSheetOpen] = useState(false);
  const [draft, setDraft] = useState(EMPTY_DRAFT);
  const [preview, setPreview] = useState<NotesDraftPreviewResult | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ["ops-notes-audience"],
    queryFn: async () => {
      return captainFetchJson<{ counts: EmailNotesOpsCounts }>(
        "/api/ops/comms/notes-stats",
      );
    },
    staleTime: 60_000,
  });

  const counts = data?.counts;

  const previewMut = useMutation({
    mutationFn: async () => {
      return captainFetchJson<NotesDraftPreviewResult>(
        "/api/ops/comms/notes-send",
        {
          method: "POST",
          body: JSON.stringify({
            subject: draft.subject,
            body: draft.body,
            dryRun: true,
          }),
        },
      );
    },
    onSuccess: (result) => {
      setDraft({ subject: result.subject, body: result.body });
      setPreview(result);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const sendMut = useMutation({
    mutationFn: async () => {
      if (!preview) {
        throw new Error("Preview the audience first");
      }
      return captainFetchJson<NotesDraftSendResult>(
        "/api/ops/comms/notes-send",
        {
          method: "POST",
          body: JSON.stringify({
            subject: draft.subject,
            body: draft.body,
            dryRun: false,
            confirmCount: preview.audience.eligible,
          }),
        },
      );
    },
    onSuccess: (result) => {
      if (result.failed > 0) {
        toast.error(
          `Sent ${result.sent}, failed ${result.failed}${result.skipped > 0 ? `, skipped ${result.skipped}` : ""}`,
        );
      } else {
        toast.success(
          `Sent to ${result.sent} confirmed captain${result.sent === 1 ? "" : "s"}`,
        );
      }
      setSheetOpen(false);
      setDraft(EMPTY_DRAFT);
      setPreview(null);
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const audience = preview?.audience;
  const canSend = Boolean(
    canPublish &&
      audience &&
      audience.eligible > 0 &&
      !audience.overCap &&
      preview.subject === draft.subject.trim() &&
      preview.body === draft.body.trim(),
  );

  const confirmLabel = useMemo(() => {
    if (!canPublish) return "Preview audience";
    if (!canSend || !audience) return "Send to confirmed";
    return `Send to ${audience.eligible} confirmed`;
  }, [audience, canPublish, canSend]);

  return (
    <>
      <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)]">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <CardTitle className="flex items-center gap-2 text-base">
                <Mail className="size-4 text-[var(--ops-muted)]" />
                Notes audience
              </CardTitle>
              <CardDescription>
                Confirmed notes only, via Resend. This list is the newsletter.
              </CardDescription>
            </div>
            <Button
              type="button"
              variant="outline"
              className="ops-sheet-btn-outline min-h-10"
              onClick={() => {
                setPreview(null);
                setSheetOpen(true);
              }}
            >
              {canPublish ? "Send draft" : "Preview draft"}
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-3 lg:grid-cols-6">
            {(
              [
                ["Pending", counts?.pending],
                ["Confirmed", counts?.confirmed],
                ["Welcome sent", counts?.welcomeSent],
                ["Withdrawn", counts?.withdrawn],
                ["Not now", counts?.dismissed],
                ["Never asked", counts?.neverAsked],
              ] as const
            ).map(([label, value]) => (
              <div key={label}>
                <dt className="text-xs text-[var(--ops-muted)]">{label}</dt>
                <dd className="mt-0.5 font-medium tabular-nums">
                  {isLoading ? "…" : (value ?? 0)}
                </dd>
              </div>
            ))}
          </dl>
        </CardContent>
      </Card>

      <OpsDetailSheet
        open={sheetOpen}
        onOpenChange={(open) => {
          setSheetOpen(open);
          if (!open) setPreview(null);
        }}
        title={canPublish ? "Send notes draft" : "Preview notes draft"}
        description="Plain text via Resend to confirmed notes, with a one-click unsubscribe. This list is the newsletter. No household or portfolio amounts"
        size="lg"
        footer={
          <OpsSheetActions
            onCancel={() => setSheetOpen(false)}
            confirmLabel={preview ? confirmLabel : "Preview audience"}
            onConfirm={() => {
              if (!preview || !canSend) {
                previewMut.mutate();
                return;
              }
              sendMut.mutate();
            }}
            confirmDisabled={
              draft.subject.trim().length < 4 ||
              draft.body.trim().length < 20 ||
              (Boolean(preview) && !canSend) ||
              previewMut.isPending ||
              sendMut.isPending
            }
            busy={previewMut.isPending || sendMut.isPending}
          />
        }
      >
        <div className="space-y-4">
          <Field label="Subject" htmlFor="notes-draft-subject">
            <Input
              id="notes-draft-subject"
              className="captain-input h-10"
              maxLength={EMAIL_NOTES_DRAFT_SUBJECT_MAX}
              value={draft.subject}
              onChange={(e) => {
                setDraft((current) => ({
                  ...current,
                  subject: e.target.value,
                }));
                setPreview(null);
              }}
              placeholder="A quieter Overview"
            />
          </Field>
          <Field
            label="Body"
            htmlFor="notes-draft-body"
            hint="Education and product news only. Amounts are blocked"
          >
            <Textarea
              id="notes-draft-body"
              className="min-h-[160px]"
              maxLength={EMAIL_NOTES_DRAFT_BODY_MAX}
              value={draft.body}
              onChange={(e) => {
                setDraft((current) => ({ ...current, body: e.target.value }));
                setPreview(null);
              }}
              placeholder="We shipped a quieter Overview this week…"
            />
          </Field>

          {audience ? (
            <OpsSheetSummary>
              <OpsSheetMetaList>
                <OpsSheetMetaItem label="Will send">
                  {audience.eligible} confirmed
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Cap">{audience.cap}</OpsSheetMetaItem>
                <OpsSheetMetaItem label="Pending excluded">
                  {audience.pending}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Withdrawn excluded">
                  {audience.withdrawn}
                </OpsSheetMetaItem>
                <OpsSheetMetaItem label="Never asked">
                  {audience.neverAsked}
                </OpsSheetMetaItem>
                {audience.skippedUnverified > 0 ? (
                  <OpsSheetMetaItem label="Unverified skipped">
                    {audience.skippedUnverified}
                  </OpsSheetMetaItem>
                ) : null}
                {audience.skippedFixture > 0 ? (
                  <OpsSheetMetaItem label="Test tenants skipped">
                    {audience.skippedFixture}
                  </OpsSheetMetaItem>
                ) : null}
              </OpsSheetMetaList>
              {audience.overCap ? (
                <p className="mt-3 text-sm text-[var(--ops-muted)]">
                  Audience is over the {EMAIL_NOTES_DRAFT_SEND_CAP} send cap
                </p>
              ) : null}
              {audience.eligible === 0 ? (
                <p className="mt-3 text-sm text-[var(--ops-muted)]">
                  No confirmed tenants to send to
                </p>
              ) : null}
            </OpsSheetSummary>
          ) : (
            <p className="text-sm text-[var(--ops-muted)]">
              Preview counts the live confirmed audience before anything is sent
            </p>
          )}
          {canPublish ? null : (
            <p className="text-sm text-[var(--ops-muted)]">
              Preview is open. A live send needs publish permission.
            </p>
          )}
        </div>
      </OpsDetailSheet>
    </>
  );
}
