"use client";

import { WESTARA_PRODUCT_VERSION } from "@captain/brand-shared";
import { useLocale, useTranslations } from "next-intl";
import { useId, useMemo, useState } from "react";
import QRCode from "react-qr-code";

import { SelfHostTipBlock } from "@/components/captain/feedback/self-host-tip-block";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useAppLegalPageHrefs } from "@/hooks/use-app-legal-hrefs";
import { useDeployment } from "@/hooks/use-deployment";
import { useIsMobile } from "@/hooks/use-mobile";
import type { ErrorFeedbackDraft } from "@/lib/captain/feedback/error-feedback-shared";
import {
  FEEDBACK_BODY_USER_MAX,
  FEEDBACK_TOPIC_IDS,
  type FeedbackTopicId,
} from "@/lib/captain/feedback/feedback-shared";
import {
  buildSelfHostMail,
  getOrCreateSelfHostInstanceId,
  SELF_HOST_FEEDBACK_EMAIL,
} from "@/lib/captain/feedback/self-host-mail-shared";
import { resolveSelfHostTipAddresses } from "@/lib/captain/feedback/self-host-tips-shared";
import { copyTextToClipboard } from "@/lib/copy-text-to-clipboard";
import { formatMessage } from "@/lib/i18n/message-format";
import { cn } from "@/lib/utils";

type SelfHostFeedbackSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  draft?: ErrorFeedbackDraft | null;
};

const LINK_CLASS =
  "captain-focus-ring rounded-sm underline underline-offset-2 hover:text-foreground";

function initialTopic(draft?: ErrorFeedbackDraft | null): FeedbackTopicId {
  return draft?.topic === "bug" || draft?.requestId?.trim() ? "bug" : "general";
}

function SelfHostFeedbackBody({
  draft,
}: {
  draft?: ErrorFeedbackDraft | null;
}) {
  const t = useTranslations("feedback");
  const tm = useTranslations("feedback.selfHostMail");
  const locale = useLocale();
  const formId = useId();
  const runtime = useDeployment();
  const { privacyHref, imprintHref } = useAppLegalPageHrefs();

  const [topic, setTopic] = useState<FeedbackTopicId>(() =>
    initialTopic(draft),
  );
  const [message, setMessage] = useState(draft?.body ?? "");
  const [showQr, setShowQr] = useState(false);
  const [copyState, setCopyState] = useState<"idle" | "copied" | "failed">(
    "idle",
  );
  // Created once per install; the sheet body only mounts on the client.
  const [instanceId] = useState(() =>
    typeof window === "undefined" ? "" : getOrCreateSelfHostInstanceId(),
  );

  const mail = useMemo(
    () =>
      buildSelfHostMail({
        labels: {
          subjectTemplate: tm.raw("mail.subject"),
          labelTopic: tm("mail.labelTopic"),
          labelVersion: tm("mail.labelVersion"),
          labelInstanceId: tm("mail.labelInstanceId"),
          labelLanguage: tm("mail.labelLanguage"),
          reminder: tm("mail.reminder"),
        },
        topic: t(`topics.${topic}`),
        message,
        version: WESTARA_PRODUCT_VERSION,
        instanceId,
        language: locale,
        locale,
      }),
    [tm, t, topic, message, instanceId, locale],
  );

  const isEmpty = message.trim().length === 0;
  const tips = resolveSelfHostTipAddresses(runtime.selfHostTips ?? {});

  async function copyText() {
    setCopyState(
      (await copyTextToClipboard(mail.copyText)) ? "copied" : "failed",
    );
  }

  return (
    <div
      className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 py-5 md:px-7"
      data-testid="self-host-feedback"
    >
      <div className="space-y-2">
        <Label htmlFor={`${formId}-topic`}>{t("topicLabel")}</Label>
        <select
          id={`${formId}-topic`}
          value={topic}
          data-testid="self-host-feedback-topic"
          onChange={(e) => {
            setTopic(e.target.value as FeedbackTopicId);
            setCopyState("idle");
          }}
          className="captain-focus-ring h-11 w-full rounded-md border bg-background px-3 text-base sm:h-10 sm:text-sm"
        >
          {FEEDBACK_TOPIC_IDS.map((id) => (
            <option key={id} value={id}>
              {t(`topics.${id}`)}
            </option>
          ))}
        </select>
      </div>

      <div className="space-y-2">
        <Label htmlFor={`${formId}-body`}>{t("bodyLabel")}</Label>
        <Textarea
          id={`${formId}-body`}
          value={message}
          rows={5}
          maxLength={FEEDBACK_BODY_USER_MAX}
          placeholder={t("bodyPlaceholder")}
          autoComplete="off"
          data-testid="self-host-feedback-body"
          aria-describedby={`${formId}-warning`}
          onChange={(e) => {
            setMessage(e.target.value);
            setCopyState("idle");
          }}
          className="min-h-[9rem] resize-y px-3.5 py-3.5 text-base leading-relaxed sm:text-sm"
        />
        <p
          id={`${formId}-warning`}
          data-testid="self-host-feedback-warning"
          className="captain-type-meta text-pretty text-muted-foreground"
        >
          {tm("warning")}
        </p>
      </div>

      <section
        className="feedback-well space-y-3 rounded-lg border p-4"
        data-testid="self-host-feedback-preview"
      >
        <h3 className="text-sm font-medium text-foreground">
          {tm("previewTitle")}
        </h3>
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {tm("previewLead")}
        </p>
        <dl className="space-y-2 text-sm">
          <div>
            <dt className="captain-type-meta text-muted-foreground">
              {tm("previewTo")}
            </dt>
            <dd data-testid="self-host-feedback-to">{mail.to}</dd>
          </div>
          <div>
            <dt className="captain-type-meta text-muted-foreground">
              {tm("previewSubject")}
            </dt>
            <dd data-testid="self-host-feedback-subject">{mail.subject}</dd>
          </div>
          <div>
            <dt className="captain-type-meta text-muted-foreground">
              {tm("previewBody")}
            </dt>
            <dd>
              <pre
                data-testid="self-host-feedback-mail-body"
                className="whitespace-pre-wrap break-words font-sans text-sm"
              >
                {mail.body}
              </pre>
            </dd>
          </div>
        </dl>
      </section>

      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          {isEmpty ? (
            <Button
              type="button"
              variant="gold"
              className="captain-touch h-11 sm:h-10"
              disabled
              aria-disabled="true"
              data-testid="self-host-open-mail"
            >
              {tm("openMailApp")}
            </Button>
          ) : (
            <Button
              variant="gold"
              className="captain-touch h-11 sm:h-10"
              render={
                <a href={mail.mailto} data-testid="self-host-open-mail" />
              }
              nativeButton={false}
            >
              {tm("openMailApp")}
            </Button>
          )}
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 sm:h-10"
            disabled={isEmpty}
            data-testid="self-host-copy-text"
            onClick={() => void copyText()}
          >
            {tm("copyText")}
          </Button>
          <Button
            type="button"
            variant="outline"
            className="captain-touch h-11 sm:h-10"
            aria-expanded={showQr}
            data-testid="self-host-toggle-qr"
            onClick={() => setShowQr((v) => !v)}
          >
            {showQr ? tm("hideQr") : tm("showQr")}
          </Button>
        </div>

        <p
          role="status"
          aria-live="polite"
          data-testid="self-host-copy-status"
          className={cn(
            "captain-type-meta",
            copyState === "failed"
              ? "text-destructive"
              : "text-muted-foreground",
          )}
        >
          {copyState === "copied" ? tm("copied") : null}
          {copyState === "failed" ? tm("copyFailed") : null}
        </p>

        {showQr ? (
          mail.qrTooLong ? (
            <p
              className="captain-type-meta text-pretty text-muted-foreground"
              data-testid="self-host-qr-too-long"
            >
              {tm("qrTooLong")}
            </p>
          ) : (
            <div className="space-y-2" data-testid="self-host-qr">
              <div className="inline-block rounded-xl border border-border/70 bg-white p-3">
                <QRCode
                  value={mail.mailto}
                  size={192}
                  level="L"
                  bgColor="#ffffff"
                  fgColor="#0a0a0a"
                  aria-label={formatMessage(tm.raw("qrAlt"), {
                    email: SELF_HOST_FEEDBACK_EMAIL,
                  })}
                />
              </div>
              <p className="captain-type-meta text-muted-foreground">
                {tm("qrHint")}
              </p>
            </div>
          )
        ) : null}
      </div>

      <div className="space-y-2 captain-type-meta text-pretty text-muted-foreground">
        <p>
          {formatMessage(tm.raw("noMailAppHelp"), {
            email: SELF_HOST_FEEDBACK_EMAIL,
          })}
        </p>
        <p>{tm("senderNote")}</p>
        <p>
          {formatMessage(tm.raw("retention"), {
            email: SELF_HOST_FEEDBACK_EMAIL,
          })}
        </p>
        <p className="flex flex-wrap gap-x-4 gap-y-1">
          <a
            href={privacyHref}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
          >
            {tm("privacyLink")}
          </a>
          <a
            href={imprintHref}
            target="_blank"
            rel="noopener noreferrer"
            className={LINK_CLASS}
          >
            {tm("imprintLink")}
          </a>
        </p>
      </div>

      {tips ? (
        <SelfHostTipBlock
          addresses={tips}
          imprintHref={imprintHref}
          imprintLabel={tm("imprintLink")}
        />
      ) : null}
    </div>
  );
}

/**
 * Feedback sheet for self-hosted installs: the user's own mail app sends the
 * message. No endpoint and no network call.
 */
export function SelfHostFeedbackSheet({
  open,
  onOpenChange,
  draft = null,
}: SelfHostFeedbackSheetProps) {
  const tm = useTranslations("feedback.selfHostMail");
  const isMobile = useIsMobile();
  const isBottom = isMobile;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side={isBottom ? "bottom" : "right"}
        dismiss="drag"
        data-testid="feedback-sheet"
        className={cn(
          "captain-sheet captain-trade-sheet feedback-sheet flex w-full flex-col gap-0 overflow-hidden overscroll-y-contain border-l border-[var(--captain-gold)]/15 p-0",
          isBottom && "max-h-[min(92dvh,640px)] rounded-t-[1.25rem] border-b-0",
        )}
      >
        <SheetHeader className="shrink-0 space-y-1 border-b px-6 py-5 pr-12 text-left md:px-7">
          <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
            {tm("title")}
          </SheetTitle>
          <SheetDescription className="captain-type-meta leading-relaxed text-muted-foreground text-pretty">
            {tm("lead")}
          </SheetDescription>
        </SheetHeader>
        {open ? <SelfHostFeedbackBody draft={draft} /> : null}
      </SheetContent>
    </Sheet>
  );
}
