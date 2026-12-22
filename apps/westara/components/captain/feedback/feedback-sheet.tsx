"use client";

import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { ProfileToggleSwitch } from "@/components/captain/settings/profile-toggle-switch";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useIsMobile } from "@/hooks/use-mobile";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  buildErrorFeedbackSubmitBody,
  type ErrorFeedbackDraft,
} from "@/lib/captain/feedback/error-feedback-shared";
import {
  type FeedbackErrorI18nKey,
  feedbackImageErrorI18nKey,
  mapFeedbackZodErrors,
} from "@/lib/captain/feedback/feedback-field-errors-shared";
import {
  FEEDBACK_HELP_HREF,
  feedbackBodyRemaining,
  isFeedbackFormDirty,
  shouldShowFeedbackBodyCount,
  shouldShowFeedbackHelpLink,
} from "@/lib/captain/feedback/feedback-form-shared";
import {
  FeedbackImageError,
  type FeedbackImageResult,
  type FeedbackImageSource,
  normalizeFeedbackCaptureDataUrl,
  normalizeFeedbackImageFile,
  pickImageFileFromClipboardItems,
  pickImageFileFromDataTransfer,
  pickImageFileFromFileList,
} from "@/lib/captain/feedback/feedback-image-shared";
import { sanitizeFeedbackPagePath } from "@/lib/captain/feedback/feedback-page-path-shared";
import { shouldAttachFeedbackPasteImage } from "@/lib/captain/feedback/feedback-paste-shared";
import { encodeFeedbackScreenshotStorage } from "@/lib/captain/feedback/feedback-screenshot-codec-shared";
import {
  FEEDBACK_BODY_USER_MAX,
  FEEDBACK_SENTIMENT_DEFAULT,
  FEEDBACK_SENTIMENTS,
  type FeedbackSentiment,
  type FeedbackSubmitInput,
  type FeedbackTopicId,
  feedbackSubmitSchema,
} from "@/lib/captain/feedback/feedback-shared";
import { resolveFeedbackTopicForSubmit } from "@/lib/captain/feedback/feedback-topic-infer-shared";
import { loadHtml2Canvas } from "@/lib/captain/feedback/html2canvas-lazy";
import { LOGBOOK_FORM_BTN_GOLD } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const HTML2CANVAS_OPTIONS = {
  scale: 1.6,
  useCORS: true,
  logging: false,
} as const;

type FeedbackSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Prefill when opened from a 5xx toast or similar. */
  draft?: ErrorFeedbackDraft | null;
};

function resolveTopic(draft?: ErrorFeedbackDraft | null): FeedbackTopicId {
  if (draft?.topic === "bug" || draft?.requestId?.trim()) return "bug";
  if (draft?.topic === "general") return "general";
  return "general";
}

function emptyFormState(pathname: string, draft?: ErrorFeedbackDraft | null) {
  const page =
    sanitizeFeedbackPagePath(draft?.pageUrl?.trim() || pathname) ?? pathname;
  return {
    topic: resolveTopic(draft),
    body: draft?.body?.trim() ?? "",
    sentiment: FEEDBACK_SENTIMENT_DEFAULT,
    page_url: page,
    screenshot_data: null as string | null,
    supportRequestId: draft?.requestId?.trim() || null,
  };
}

async function waitFrames(count: number): Promise<void> {
  for (let i = 0; i < count; i += 1) {
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => resolve());
    });
  }
}

/** Prefer the overlay that belongs to this sheet (previous sibling in portal). */
function findSheetOverlayForContent(root: HTMLElement): HTMLElement | null {
  const prev = root.previousElementSibling;
  if (
    prev instanceof HTMLElement &&
    prev.getAttribute("data-slot") === "sheet-overlay"
  ) {
    return prev;
  }
  // Fallback: nearest overlay in the same portal parent
  const parent = root.parentElement;
  if (parent) {
    const nested = parent.querySelector<HTMLElement>(
      '[data-slot="sheet-overlay"]',
    );
    if (nested) return nested;
  }
  return document.querySelector<HTMLElement>('[data-slot="sheet-overlay"]');
}

async function withFeedbackChromeHidden<T>(
  root: HTMLElement | null,
  run: () => Promise<T>,
): Promise<T> {
  if (!root) return run();

  const nodes: HTMLElement[] = [root];
  const overlay = findSheetOverlayForContent(root);
  if (overlay) nodes.push(overlay);

  const previous = nodes.map((el) => ({
    el,
    visibility: el.style.visibility,
    pointerEvents: el.style.pointerEvents,
  }));

  for (const el of nodes) {
    el.style.visibility = "hidden";
    el.style.pointerEvents = "none";
  }

  try {
    await waitFrames(2);
    return await run();
  } finally {
    for (const entry of previous) {
      entry.el.style.visibility = entry.visibility;
      entry.el.style.pointerEvents = entry.pointerEvents;
    }
  }
}

export function FeedbackSheet({
  open,
  onOpenChange,
  draft = null,
}: FeedbackSheetProps) {
  const t = useTranslations("feedback");
  const tNav = useTranslations("nav.items");
  const pathname = usePathname();
  const isMobile = useIsMobile();
  const { toastCaptainError } = useCaptainErrorToast();
  const side = isMobile ? "bottom" : "right";
  const isBottom = side === "bottom";
  const formId = useId();
  const wasOpenRef = useRef(false);
  const lastPathnameRef = useRef(pathname);
  const forceCloseRef = useRef(false);
  const sheetContentRef = useRef<HTMLDivElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const bodyRef = useRef<HTMLTextAreaElement | null>(null);

  const [topic, setTopic] = useState<FeedbackTopicId>("general");
  const [body, setBody] = useState("");
  const [sentiment, setSentiment] = useState<FeedbackSentiment | "">(
    FEEDBACK_SENTIMENT_DEFAULT,
  );
  const [pageUrl, setPageUrl] = useState(
    () => sanitizeFeedbackPagePath(pathname) ?? pathname,
  );
  const [supportRequestId, setSupportRequestId] = useState<string | null>(null);
  const [screenshotData, setScreenshotData] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const [attachPhase, setAttachPhase] = useState<
    "idle" | "capture" | "optimize"
  >("idle");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [discardOpen, setDiscardOpen] = useState(false);
  const [shotMenuOpen, setShotMenuOpen] = useState(false);
  const [shotDragOver, setShotDragOver] = useState(false);
  // LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
  // Default off. Labels live in namespace snippets as feedback.replyRequested:
  // en I'd like a reply · de Ich möchte eine Antwort · ru Хочу получить ответ
  // es Me gustaría una respuesta · fr Je souhaiterais une réponse
  // it Vorrei una risposta · pt Gostaria de uma resposta
  // nl Ik wil graag een antwoord · da Jeg vil gerne have et svar
  // pl Chcę otrzymać odpowiedź · el Θα ήθελα μια απάντηση
  const [replyRequested, setReplyRequested] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<
    Partial<Record<string, FeedbackErrorI18nKey>>
  >({});

  const isDirty =
    isFeedbackFormDirty({
      body,
      hasScreenshot: screenshotData !== null,
    }) || replyRequested;

  const showBodyCount = shouldShowFeedbackBodyCount(body.length);
  const bodyRemaining = feedbackBodyRemaining(body.length);
  const showHelpLink = shouldShowFeedbackHelpLink(pathname);

  const errorMessage = useCallback(
    (key: FeedbackErrorI18nKey) => t(`errors.${key}`),
    [t],
  );

  const forceClose = useCallback(() => {
    forceCloseRef.current = true;
    setDiscardOpen(false);
    setShotMenuOpen(false);
    onOpenChange(false);
  }, [onOpenChange]);

  const requestClose = useCallback(() => {
    if (forceCloseRef.current) {
      forceCloseRef.current = false;
      setDiscardOpen(false);
      onOpenChange(false);
      return;
    }
    if (!isDirty || isSubmitting) {
      setDiscardOpen(false);
      onOpenChange(false);
      return;
    }
    setDiscardOpen(true);
  }, [isDirty, isSubmitting, onOpenChange]);

  const handleSheetOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        onOpenChange(true);
        return;
      }
      requestClose();
    },
    [onOpenChange, requestClose],
  );

  useEffect(() => {
    if (!open || !isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [open, isDirty]);

  useEffect(() => {
    if (!open) {
      lastPathnameRef.current = pathname;
      return;
    }
    if (lastPathnameRef.current !== pathname) {
      lastPathnameRef.current = pathname;
      forceCloseRef.current = true;
      onOpenChange(false);
    }
  }, [open, pathname, onOpenChange]);

  useEffect(() => {
    if (open) {
      if (!wasOpenRef.current) {
        const next = emptyFormState(pathname, draft);
        setTopic(next.topic);
        setBody(next.body);
        setSentiment(next.sentiment);
        setPageUrl(next.page_url);
        setSupportRequestId(next.supportRequestId);
        setScreenshotData(next.screenshot_data);
        setPreviewUrl(null);
        setFieldErrors({});
        setAttachPhase("idle");
        setDiscardOpen(false);
        setShotMenuOpen(false);
        setShotDragOver(false);
        setReplyRequested(false);
        forceCloseRef.current = false;
      }
      wasOpenRef.current = true;
      return;
    }
    wasOpenRef.current = false;
  }, [open, pathname, draft]);

  const applyImageResult = useCallback(
    (result: FeedbackImageResult, opts?: { silent?: boolean }) => {
      setScreenshotData(
        encodeFeedbackScreenshotStorage(result.base64, result.mime),
      );
      setPreviewUrl(result.dataUrl);
      setShotMenuOpen(false);
      setFieldErrors((prev) => {
        if (!prev.screenshot_data) return prev;
        const next = { ...prev };
        delete next.screenshot_data;
        return next;
      });
      if (!opts?.silent) {
        toast.message(t("screenshotAttachedToast"));
      }
    },
    [t],
  );

  const handleImageError = useCallback(
    (err: unknown) => {
      if (err instanceof FeedbackImageError) {
        const key = feedbackImageErrorI18nKey(err.code);
        toast.error(errorMessage(key));
        setFieldErrors((prev) => ({ ...prev, screenshot_data: key }));
        return;
      }
      const message = err instanceof Error ? err.message : t("captureError");
      toast.error(t("captureError"), { description: message });
    },
    [errorMessage, t],
  );

  const handleRemoveScreenshot = useCallback(() => {
    setScreenshotData(null);
    setPreviewUrl(null);
    setShotMenuOpen(false);
    if (fileInputRef.current) {
      fileInputRef.current.value = "";
    }
  }, []);

  const ingestFile = useCallback(
    async (file: File, source: FeedbackImageSource) => {
      await withBusy(setIsAttaching, async () => {
        setAttachPhase("optimize");
        try {
          const result = await normalizeFeedbackImageFile(file, source);
          applyImageResult(result);
        } catch (err) {
          handleImageError(err);
        } finally {
          setAttachPhase("idle");
        }
      });
    },
    [applyImageResult, handleImageError],
  );

  const handleAttachScreenshot = useCallback(async () => {
    await withBusy(setIsAttaching, async () => {
      setAttachPhase("capture");
      try {
        const html2canvas = await loadHtml2Canvas();
        const dataUrl = await withFeedbackChromeHidden(
          sheetContentRef.current,
          async () => {
            const mainEl = document.querySelector("main");
            const target =
              mainEl instanceof HTMLElement ? mainEl : document.body;
            const canvas = await html2canvas(target, HTML2CANVAS_OPTIONS);
            const blob = await new Promise<Blob>((resolve, reject) => {
              canvas.toBlob((b) => {
                if (b !== null) {
                  resolve(b);
                  return;
                }
                reject(new FeedbackImageError("COMPRESS_FAILED"));
              }, "image/png");
            });
            return new Promise<string>((resolve, reject) => {
              const reader = new FileReader();
              reader.onload = () => {
                if (typeof reader.result === "string") {
                  resolve(reader.result);
                  return;
                }
                reject(new FeedbackImageError("READ_FAILED"));
              };
              reader.onerror = () =>
                reject(new FeedbackImageError("READ_FAILED"));
              reader.readAsDataURL(blob);
            });
          },
        );

        setAttachPhase("optimize");
        const result = await normalizeFeedbackCaptureDataUrl(dataUrl);
        applyImageResult(result, { silent: true });
      } catch (err) {
        handleImageError(err);
      } finally {
        setAttachPhase("idle");
      }
    });
  }, [applyImageResult, handleImageError]);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  const onFileInputChange = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = pickImageFileFromFileList(event.target.files);
      event.target.value = "";
      if (!file) {
        toast.error(errorMessage("imageInvalidType"));
        return;
      }
      void ingestFile(file, "file");
    },
    [errorMessage, ingestFile],
  );

  // Paste image while sheet is open — never steal text paste into the note field.
  useEffect(() => {
    if (!open) return;

    const onPaste = (event: ClipboardEvent) => {
      const file = pickImageFileFromClipboardItems(event.clipboardData?.items);
      const target = event.target;
      const targetIsTextField =
        target instanceof HTMLElement &&
        (target.tagName === "TEXTAREA" ||
          target.tagName === "INPUT" ||
          target.isContentEditable);
      const hasTextPlain = Boolean(
        event.clipboardData?.getData("text/plain")?.trim(),
      );

      if (
        !shouldAttachFeedbackPasteImage({
          hasImageFile: file !== null,
          targetIsTextField,
          hasTextPlain,
        })
      ) {
        return;
      }

      event.preventDefault();
      if (file) void ingestFile(file, "paste");
    };

    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [open, ingestFile]);

  // Drop image onto sheet body (no heavy dropzone UI).
  useEffect(() => {
    if (!open) return;
    const root = sheetContentRef.current;
    if (!root) return;

    const onDragOver = (event: DragEvent) => {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
    };
    const onDrop = (event: DragEvent) => {
      if (!event.dataTransfer) return;
      const file = pickImageFileFromDataTransfer(event.dataTransfer);
      if (!file) return;
      event.preventDefault();
      void ingestFile(file, "drop");
    };

    root.addEventListener("dragover", onDragOver);
    root.addEventListener("drop", onDrop);
    return () => {
      root.removeEventListener("dragover", onDragOver);
      root.removeEventListener("drop", onDrop);
    };
  }, [open, ingestFile]);

  const handleSubmit = useCallback(
    async (event: React.FormEvent) => {
      event.preventDefault();
      setFieldErrors({});

      const composedBody = buildErrorFeedbackSubmitBody({
        userBody: body,
        requestId: supportRequestId,
        pageUrl,
      });

      const resolvedTopic = resolveFeedbackTopicForSubmit({
        explicitTopic: topic,
        pageUrl,
        body: composedBody,
      });

      const payload: FeedbackSubmitInput = {
        topic: resolvedTopic,
        body: composedBody,
        sentiment: sentiment || FEEDBACK_SENTIMENT_DEFAULT,
        page_url: pageUrl,
        screenshot_data: screenshotData,
        reply_requested: replyRequested,
      };

      const parsed = feedbackSubmitSchema.safeParse(payload);
      if (!parsed.success) {
        const nextErrors = mapFeedbackZodErrors(parsed.error);
        setFieldErrors(nextErrors);
        if (nextErrors.body) {
          bodyRef.current?.focus();
        }
        return;
      }

      await withBusy(setIsSubmitting, async () => {
        try {
          const submitted = await captainFetchJson<{
            ok: true;
            emailed?: boolean;
          }>("/api/feedback", {
            method: "POST",
            body: JSON.stringify(parsed.data),
          });
          toast.success(
            supportRequestId
              ? t("thankYouToastWithRef")
              : submitted.emailed
                ? t("thankYouToastEmailed")
                : t("thankYouToast"),
          );
          forceClose();
        } catch (err) {
          toastCaptainError(t("submitError"), err, {
            skipFeedbackAction: true,
          });
        }
      });
    },
    [
      body,
      forceClose,
      pageUrl,
      replyRequested,
      screenshotData,
      sentiment,
      supportRequestId,
      t,
      toastCaptainError,
      topic,
    ],
  );

  const attachBusyLabel =
    attachPhase === "optimize"
      ? t("screenshotOptimizing")
      : t("screenshotCapturing");

  const bodyErrorId = `${formId}-body-error`;
  const bodyCountId = `${formId}-body-count`;
  const noSecretsHintId = `${formId}-no-secrets`;
  const bodyDescribedBy = [
    noSecretsHintId,
    fieldErrors.body ? bodyErrorId : null,
    showBodyCount ? bodyCountId : null,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <>
      <Sheet
        open={open}
        disablePointerDismissal={discardOpen || shotMenuOpen}
        onOpenChange={handleSheetOpenChange}
      >
        <SheetContent
          ref={sheetContentRef}
          side={side}
          dismiss="drag"
          data-testid="feedback-sheet"
          className={cn(
            "captain-sheet captain-trade-sheet feedback-sheet flex w-full flex-col gap-0 overflow-hidden overscroll-y-contain border-l border-[var(--captain-gold)]/15 p-0",
            isBottom && "max-h-[min(92dvh,640px)]",
            isBottom && "rounded-t-[1.25rem] border-b-0",
          )}
          style={{
            paddingBottom: isBottom
              ? "env(safe-area-inset-bottom, 0px)"
              : undefined,
          }}
        >
          <SheetHeader className="shrink-0 space-y-1 border-b px-6 py-5 pr-12 text-left md:px-7">
            <SheetTitle className="truncate font-[family-name:var(--font-captain-display)] text-base font-semibold tracking-tight sm:text-lg">
              {t("title")}
            </SheetTitle>
            <SheetDescription className="captain-type-meta leading-relaxed text-muted-foreground text-pretty">
              {supportRequestId ? t("dialogLeadError") : t("dialogLead")}
            </SheetDescription>
          </SheetHeader>

          <form
            id={formId}
            onSubmit={(event) => {
              void handleSubmit(event);
            }}
            className="flex min-h-0 flex-1 flex-col"
            autoComplete="off"
          >
            <div className="min-h-0 flex-1 space-y-6 overflow-y-auto overscroll-contain px-6 py-5 md:px-7">
              {supportRequestId ? (
                <div
                  className="feedback-well rounded-lg border px-3 py-2 captain-type-meta text-muted-foreground"
                  role="status"
                >
                  <span className="font-medium text-foreground/80">
                    {t("supportRefLabel")}
                  </span>{" "}
                  <code className="font-mono text-[0.8125rem] text-foreground">
                    {supportRequestId}
                  </code>
                </div>
              ) : null}

              {/* Sentiment first — soft underdot + opacity, no circle chrome */}
              <fieldset className="m-0 min-w-0 border-0 p-0">
                <legend className="sr-only">{t("sentimentAria")}</legend>
                <div
                  className="flex items-end justify-between gap-1 px-0.5 sm:justify-start sm:gap-2.5"
                  data-testid="feedback-sentiment"
                >
                  {FEEDBACK_SENTIMENTS.map((emo) => {
                    const selected = sentiment === emo;
                    return (
                      <Button
                        key={emo}
                        type="button"
                        variant="ghost"
                        className={cn(
                          "group relative flex h-12 min-h-12 w-11 shrink-0 touch-manipulation flex-col items-center justify-end gap-1.5 rounded-lg bg-transparent p-0 hover:bg-transparent",
                          "transition-[opacity,transform] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)]",
                          "active:scale-[0.97] motion-reduce:active:scale-100",
                          selected
                            ? "opacity-100"
                            : "opacity-[0.42] hover:opacity-80",
                        )}
                        aria-pressed={selected}
                        aria-label={`${t("sentimentAria")}: ${emo}`}
                        onClick={() =>
                          setSentiment((prev) => (prev === emo ? "" : emo))
                        }
                      >
                        <span
                          className={cn(
                            "text-[1.5rem] leading-none transition-transform duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)]",
                            selected && "scale-110 motion-reduce:scale-100",
                          )}
                          aria-hidden
                        >
                          {emo}
                        </span>
                        <span
                          className={cn(
                            "h-1 w-1 rounded-full transition-[background-color,box-shadow,transform,opacity] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)]",
                            selected
                              ? "scale-100 bg-[var(--captain-gold)] opacity-100 shadow-[0_0_8px_color-mix(in_srgb,var(--captain-gold)_45%,transparent)]"
                              : "scale-75 bg-transparent opacity-0 group-hover:scale-100 group-hover:bg-muted-foreground/35 group-hover:opacity-100",
                          )}
                          aria-hidden
                        />
                      </Button>
                    );
                  })}
                </div>
              </fieldset>

              <div className="space-y-2 pt-2 sm:pt-3">
                <Label htmlFor={`${formId}-body`} className="sr-only">
                  {t("bodyLabel")}
                </Label>
                <Textarea
                  ref={bodyRef}
                  id={`${formId}-body`}
                  name="feedback-body"
                  value={body}
                  onChange={(e) => setBody(e.target.value)}
                  rows={5}
                  placeholder={t("bodyPlaceholder")}
                  maxLength={FEEDBACK_BODY_USER_MAX}
                  autoComplete="off"
                  data-testid="feedback-body"
                  className="min-h-[9rem] resize-y px-3.5 py-3.5 text-base leading-relaxed sm:min-h-[10rem] sm:px-4 sm:py-4 sm:text-sm"
                  aria-invalid={fieldErrors.body ? true : undefined}
                  aria-describedby={bodyDescribedBy}
                />
                <p
                  id={noSecretsHintId}
                  data-testid="feedback-no-secrets-hint"
                  className="captain-type-meta text-pretty text-muted-foreground"
                >
                  {t("noSecretsHint")}
                </p>
                {fieldErrors.body ? (
                  <p
                    id={bodyErrorId}
                    className="text-sm text-destructive"
                    role="alert"
                  >
                    {errorMessage(fieldErrors.body)}
                  </p>
                ) : null}
                {showBodyCount ? (
                  <p
                    id={bodyCountId}
                    className={cn(
                      "captain-type-meta tabular-nums",
                      bodyRemaining <= 200
                        ? "text-destructive"
                        : "text-muted-foreground",
                    )}
                    aria-live="polite"
                  >
                    {formatMessage(t.raw("bodyCharsRemaining"), {
                      n: bodyRemaining,
                    })}
                  </p>
                ) : null}
              </div>

              {/* Screenshot: quiet link → large subtle drop surface */}
              <div className="space-y-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
                  className="sr-only"
                  tabIndex={-1}
                  aria-label={t("screenshotUpload")}
                  data-testid="feedback-screenshot-input"
                  onChange={onFileInputChange}
                />

                {previewUrl !== null ? (
                  <div
                    className="feedback-well flex items-center gap-3 rounded-xl border p-2"
                    data-testid="feedback-screenshot-preview"
                  >
                    <Image
                      src={previewUrl}
                      alt={t("screenshotPreviewAlt")}
                      width={72}
                      height={48}
                      className="h-12 w-[4.5rem] shrink-0 rounded-md object-cover object-top"
                      unoptimized
                    />
                    <div className="min-w-0 flex-1" />
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-sm"
                      className="touch-manipulation shrink-0 text-muted-foreground"
                      disabled={isAttaching}
                      data-testid="feedback-screenshot-remove"
                      aria-label={t("screenshotRemove")}
                      onClick={handleRemoveScreenshot}
                    >
                      <X className="size-4" aria-hidden />
                    </Button>
                  </div>
                ) : isAttaching ? (
                  <p className="flex items-center gap-2 captain-type-meta text-muted-foreground">
                    <Loader2
                      className="size-3.5 animate-spin text-[var(--captain-gold)] motion-reduce:animate-none"
                      aria-hidden
                    />
                    {attachBusyLabel}
                  </p>
                ) : shotMenuOpen ? (
                  <div
                    className="relative space-y-2"
                    data-testid="feedback-attachment-card"
                  >
                    <section
                      aria-label={t("screenshotDropTitle")}
                      data-feedback-attach=""
                      data-drag={shotDragOver ? "true" : "false"}
                      className="feedback-well rounded-xl border border-dashed px-4 py-8 text-center transition-[border-color,background-color] duration-[var(--duration-captain-whisper)] ease-[var(--ease-captain-calm)] sm:py-9"
                      onDragEnter={(event) => {
                        event.preventDefault();
                        setShotDragOver(true);
                      }}
                      onDragOver={(event) => {
                        event.preventDefault();
                        setShotDragOver(true);
                      }}
                      onDragLeave={(event) => {
                        event.preventDefault();
                        const related = event.relatedTarget;
                        if (
                          related instanceof Node &&
                          event.currentTarget.contains(related)
                        ) {
                          return;
                        }
                        setShotDragOver(false);
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        setShotDragOver(false);
                        const file = pickImageFileFromDataTransfer(
                          event.dataTransfer,
                        );
                        if (!file) {
                          toast.error(errorMessage("imageInvalidType"));
                          return;
                        }
                        void ingestFile(file, "drop");
                      }}
                    >
                      <div
                        className={cn(
                          "mx-auto mb-3 flex size-11 items-center justify-center rounded-xl border transition-colors duration-[var(--duration-captain-whisper)]",
                          shotDragOver
                            ? "border-[var(--captain-gold)]/35 bg-[var(--captain-gold)]/10 text-[var(--captain-gold-dim)]"
                            : "border-border/45 bg-muted/20 text-muted-foreground",
                        )}
                        aria-hidden
                      >
                        <ImagePlus className="size-5" strokeWidth={1.5} />
                      </div>
                      <p className="text-sm font-medium tracking-tight text-foreground text-pretty">
                        {t("screenshotDropTitle")}
                      </p>
                      <p className="mx-auto mt-1 max-w-[16rem] captain-type-meta text-muted-foreground text-pretty">
                        {t("screenshotDropHint")}
                      </p>
                      <div className="mt-4 flex flex-wrap items-center justify-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="captain-touch h-10 gap-1.5 touch-manipulation rounded-full border-border/70 sm:h-9"
                          data-testid="feedback-browse"
                          onClick={openFilePicker}
                        >
                          {t("screenshotUpload")}
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          className="captain-touch h-10 gap-1.5 touch-manipulation text-muted-foreground sm:h-9"
                          data-testid="feedback-capture"
                          onClick={() => {
                            void handleAttachScreenshot();
                          }}
                        >
                          <Camera className="size-3.5" aria-hidden />
                          {t("screenshotCapture")}
                        </Button>
                      </div>
                    </section>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="captain-touch h-9 touch-manipulation text-muted-foreground"
                        aria-label={t("screenshotDismiss")}
                        onClick={() => {
                          setShotMenuOpen(false);
                          setShotDragOver(false);
                        }}
                      >
                        {t("screenshotDismiss")}
                      </Button>
                    </div>
                  </div>
                ) : (
                  <Button
                    type="button"
                    variant="ghost"
                    className="captain-touch h-10 gap-2 px-2 touch-manipulation text-muted-foreground hover:text-foreground"
                    data-testid="feedback-add-screenshot"
                    onClick={() => setShotMenuOpen(true)}
                  >
                    <ImagePlus className="size-4" aria-hidden />
                    {t("screenshotAdd")}
                  </Button>
                )}

                {fieldErrors.screenshot_data ? (
                  <p className="text-sm text-destructive" role="alert">
                    {errorMessage(fieldErrors.screenshot_data)}
                  </p>
                ) : null}
              </div>

              {showHelpLink ? (
                <Link
                  href={FEEDBACK_HELP_HREF}
                  data-testid="feedback-help-link"
                  aria-label={t("helpInsteadAria")}
                  className="captain-touch captain-focus-ring flex h-10 w-fit items-center px-2 captain-type-meta text-muted-foreground hover:text-foreground"
                  onClick={forceClose}
                >
                  {tNav("helpFaq")}
                </Link>
              ) : null}
            </div>

            <SheetFooter className="shrink-0 flex-col gap-3 rounded-none border-t px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom,0px))] sm:flex-col sm:py-4 sm:pb-4">
              <div className="flex w-full items-center justify-between gap-4">
                <Label
                  htmlFor={`${formId}-reply`}
                  className="text-sm font-medium leading-snug text-foreground text-pretty"
                >
                  {t("replyRequested")}
                </Label>
                <div
                  data-testid="feedback-reply-requested"
                  className="shrink-0"
                >
                  <ProfileToggleSwitch
                    id={`${formId}-reply`}
                    checked={replyRequested}
                    disabled={isSubmitting}
                    ariaLabel={t("replyRequested")}
                    onCheckedChange={setReplyRequested}
                  />
                </div>
              </div>
              <CaptainDecisionRow>
                <Button
                  type="button"
                  variant="outline"
                  className="captain-touch h-11 touch-manipulation sm:h-10"
                  disabled={isSubmitting}
                  data-testid="feedback-cancel"
                  onClick={requestClose}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="submit"
                  variant="gold"
                  className={cn(
                    LOGBOOK_FORM_BTN_GOLD,
                    "captain-touch h-11 touch-manipulation sm:h-10",
                  )}
                  disabled={isSubmitting || isAttaching}
                  aria-busy={isSubmitting || undefined}
                  data-testid="feedback-submit"
                >
                  {isSubmitting ? t("sending") : t("send")}
                </Button>
              </CaptainDecisionRow>
            </SheetFooter>
          </form>
        </SheetContent>
      </Sheet>

      <CaptainConfirmDialog
        open={open && discardOpen}
        onOpenChange={setDiscardOpen}
        title={t("discardTitle")}
        description={t("discardDescription")}
        confirmLabel={t("discardConfirm")}
        cancelLabel={t("discardKeepEditing")}
        variant="destructive"
        confirmTestId="feedback-discard-confirm"
        onConfirm={forceClose}
      />
    </>
  );
}
