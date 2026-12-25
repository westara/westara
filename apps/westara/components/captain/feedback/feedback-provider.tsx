"use client";

import { type ReactNode, useCallback, useMemo, useState } from "react";

import {
  FeedbackContext,
  type FeedbackOpenOptions,
} from "@/components/captain/feedback/feedback-context";
import { FeedbackSheet } from "@/components/captain/feedback/feedback-sheet-switch";

export type { FeedbackOpenOptions } from "@/components/captain/feedback/feedback-context";
export {
  useFeedbackSheet,
  useOptionalFeedbackSheet,
} from "@/components/captain/feedback/feedback-context";

type FeedbackProviderProps = {
  children: ReactNode;
};

export function FeedbackProvider({ children }: FeedbackProviderProps) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<FeedbackOpenOptions | null>(null);

  const openFeedback = useCallback((options?: FeedbackOpenOptions) => {
    setDraft(options ?? null);
    setOpen(true);
  }, []);

  const closeFeedback = useCallback(() => {
    setOpen(false);
  }, []);

  const handleOpenChange = useCallback((next: boolean) => {
    setOpen(next);
    if (!next) setDraft(null);
  }, []);

  const value = useMemo(
    () => ({
      openFeedback,
      closeFeedback,
      isOpen: open,
    }),
    [open, openFeedback, closeFeedback],
  );

  return (
    <FeedbackContext.Provider value={value}>
      {children}
      <FeedbackSheet
        open={open}
        onOpenChange={handleOpenChange}
        draft={draft}
      />
    </FeedbackContext.Provider>
  );
}
