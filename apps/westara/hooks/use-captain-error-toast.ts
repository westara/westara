"use client";

import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import { useCallback } from "react";
import { useOptionalFeedbackSheet } from "@/components/captain/feedback/feedback-context";
import { captainErrorCopyKey } from "@/lib/api/captain-error-copy-shared";
import {
  buildCaptainErrorToastDescription,
  extractCaptainErrorMeta,
} from "@/lib/api/captain-error-toast-shared";
import { shouldOfferErrorFeedbackAction } from "@/lib/captain/feedback/error-feedback-shared";
import { showCaptainResultToast } from "@/lib/captain/toast/captain-result-toast";
import { captainResultNotesFromRunOn } from "@/lib/captain/toast/captain-result-toast-shared";
import { captainToast } from "@/lib/captain/toast/captain-toast";

type CaptainErrorToastOptions = {
  /** Fallback when err has no message. */
  fallbackMessage?: string;
  /** Override network failure description (else common.error.network). */
  networkMessage?: string;
  /** Extra description prefix before message/ref. */
  description?: string;
  /** Skip feedback action even when requestId is present. */
  skipFeedbackAction?: boolean;
};

/** Known English API text and machine codes → `common.error.api`. */
export function useLocalizeCaptainError() {
  const t = useTranslations("common.error");
  return useCallback(
    (message: string, code?: string | null) => {
      const key = captainErrorCopyKey({ message, code });
      if (!key) return message;
      const path = `api.${key}` as "api.syncPaused";
      if (typeof t.has === "function" && !t.has(path)) return message;
      const translated = t(path).trim();
      return translated || message;
    },
    [t],
  );
}

/**
 * Toast API failures with a support reference on 5xx / network errors.
 * On server failures with a requestId, offers “Send feedback” when inside captain shell.
 * Usage: `toastCaptainError(title, err)` in catch blocks.
 */
export function useCaptainErrorToast() {
  const t = useTranslations("common.error");
  const pathname = usePathname();
  const feedback = useOptionalFeedbackSheet();
  const localizeError = useLocalizeCaptainError();

  const formatRef = useCallback(
    (requestId: string) => t("requestRef", { requestId }),
    [t],
  );

  const toastCaptainError = useCallback(
    (title: string, err: unknown, options?: CaptainErrorToastOptions) => {
      const meta = extractCaptainErrorMeta(
        err,
        options?.fallbackMessage ?? t("fallback"),
      );
      const detail = buildCaptainErrorToastDescription(err, {
        fallbackMessage: options?.fallbackMessage ?? t("fallback"),
        networkMessage: options?.networkMessage ?? t("network"),
        formatRef,
        localizeMessage: ({ message, code }) => localizeError(message, code),
      });
      const description = options?.description
        ? options.description.includes(detail)
          ? options.description
          : `${options.description} · ${detail}`
        : detail;

      const offerFeedback =
        !options?.skipFeedbackAction &&
        feedback != null &&
        shouldOfferErrorFeedbackAction({
          isServerError: meta.isServerError,
          requestId: meta.requestId,
        });

      const notes = captainResultNotesFromRunOn(description);
      if (offerFeedback || notes.length > 1) {
        const openFeedback = feedback?.openFeedback.bind(feedback);
        showCaptainResultToast(
          {
            tone: "error",
            title,
            notes,
            actionLabel: offerFeedback ? t("sendFeedback") : undefined,
          },
          {
            onAction:
              offerFeedback && openFeedback
                ? () => {
                    openFeedback({
                      requestId: meta.requestId,
                      pageUrl: pathname,
                      topic: "bug",
                    });
                  }
                : undefined,
          },
        );
        return;
      }

      captainToast.error(title, {
        description: description || undefined,
        closeButton: true,
      });
    },
    [feedback, formatRef, localizeError, pathname, t],
  );

  return { toastCaptainError, formatRef, localizeError };
}
