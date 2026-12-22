"use client";

import { createContext, useContext } from "react";

import type { ErrorFeedbackDraft } from "@/lib/captain/feedback/error-feedback-shared";

/**
 * Sheet open/close state. Lives outside the provider so the error toast can
 * read it without a value-import back through the sheet.
 */
export type FeedbackOpenOptions = ErrorFeedbackDraft;

export type FeedbackContextValue = {
  openFeedback: (options?: FeedbackOpenOptions) => void;
  closeFeedback: () => void;
  isOpen: boolean;
};

export const FeedbackContext = createContext<FeedbackContextValue | null>(null);

export function useFeedbackSheet(): FeedbackContextValue {
  const ctx = useContext(FeedbackContext);
  if (ctx === null) {
    throw new Error("useFeedbackSheet must be used within FeedbackProvider");
  }
  return ctx;
}

/** Returns null outside captain shell / help provider — mailto fallback remains valid. */
export function useOptionalFeedbackSheet(): FeedbackContextValue | null {
  return useContext(FeedbackContext);
}
