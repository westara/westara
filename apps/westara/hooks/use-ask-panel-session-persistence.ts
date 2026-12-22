"use client";

import type { UIMessage } from "ai";
import { useCallback, useEffect, useMemo, useRef } from "react";
import {
  type AskPanelSessionScope,
  clearAskPanelSession,
  clearAskPanelSessionUnlessScope,
  normalizeAskPanelSessionScope,
  readAskPanelSession,
  writeAskPanelSession,
} from "@/lib/captain/ai/ai-ask-panel-session-shared";

export type AskPanelSessionRestore = {
  messages: UIMessage[];
  surface: "ask" | "recap";
  draft: string;
  scrollTop: number;
};

type UseAskPanelSessionPersistenceInput = {
  userId: string | null | undefined;
  conversationKey: string;
  open: boolean;
  hydrated: boolean;
  setHydrated: (value: boolean) => void;
  surface: "ask" | "recap";
  draft: string;
  messages: UIMessage[];
  scrollRef: React.RefObject<HTMLDivElement | null>;
  initialSurface: "ask" | "recap";
  onRestore: (restore: AskPanelSessionRestore) => void;
};

const PERSIST_DEBOUNCE_MS = 400;

function scopeFromInput(
  userId: string | null | undefined,
  conversationKey: string,
): AskPanelSessionScope | null {
  const id = userId?.trim();
  if (!id) return null;
  return normalizeAskPanelSessionScope({ userId: id, conversationKey });
}

export function useAskPanelSessionPersistence({
  userId,
  conversationKey,
  open,
  hydrated,
  setHydrated,
  surface,
  draft,
  messages,
  scrollRef,
  initialSurface,
  onRestore,
}: UseAskPanelSessionPersistenceInput) {
  const scope = useMemo(
    () => scopeFromInput(userId, conversationKey),
    [userId, conversationKey],
  );
  const scopeKey = useMemo(
    () => (scope ? `${scope.userId}:${scope.conversationKey}` : null),
    [scope],
  );
  const hydratedScopeKeyRef = useRef<string | null>(null);
  const pendingScrollTopRef = useRef(0);
  const skipNextAutoScrollRef = useRef(false);
  const persistTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistSnapshot = useCallback(() => {
    if (!scope) return;
    writeAskPanelSession({
      version: 1,
      savedAt: Date.now(),
      userId: scope.userId,
      conversationKey: scope.conversationKey,
      surface,
      draft,
      scrollTop: scrollRef.current?.scrollTop ?? 0,
      messages,
    });
  }, [scope, surface, draft, messages, scrollRef]);

  const schedulePersistSnapshot = useCallback(() => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
    }
    persistTimerRef.current = setTimeout(() => {
      persistTimerRef.current = null;
      persistSnapshot();
    }, PERSIST_DEBOUNCE_MS);
  }, [persistSnapshot]);

  const resetConversationSession = useCallback(() => {
    if (persistTimerRef.current) {
      clearTimeout(persistTimerRef.current);
      persistTimerRef.current = null;
    }
    clearAskPanelSession();
    hydratedScopeKeyRef.current = null;
    setHydrated(false);
  }, [setHydrated]);

  useEffect(() => {
    if (!scope) return;
    clearAskPanelSessionUnlessScope(scope);
  }, [scope]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: scopeKey must reset hydration when view or user changes
  useEffect(() => {
    hydratedScopeKeyRef.current = null;
    setHydrated(false);
  }, [scopeKey, setHydrated]);

  useEffect(() => {
    if (!open) return;
    if (!scope || !scopeKey) {
      queueMicrotask(() => {
        onRestore({
          messages: [],
          surface: initialSurface,
          draft: "",
          scrollTop: 0,
        });
        setHydrated(true);
      });
      return;
    }
    if (hydratedScopeKeyRef.current === scopeKey && hydrated) return;

    queueMicrotask(() => {
      const stored = readAskPanelSession(scope);
      if (stored) {
        pendingScrollTopRef.current = stored.scrollTop;
        skipNextAutoScrollRef.current = stored.scrollTop > 0;
        onRestore({
          messages: stored.messages,
          surface: stored.surface,
          draft: stored.draft,
          scrollTop: stored.scrollTop,
        });
      } else {
        pendingScrollTopRef.current = 0;
        skipNextAutoScrollRef.current = false;
        onRestore({
          messages: [],
          surface: initialSurface,
          draft: "",
          scrollTop: 0,
        });
      }
      hydratedScopeKeyRef.current = scopeKey;
      setHydrated(true);
    });
  }, [open, scope, scopeKey, hydrated, initialSurface, onRestore, setHydrated]);

  useEffect(() => {
    if (!hydrated || !scope) return;
    schedulePersistSnapshot();
    return () => {
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
    };
  }, [hydrated, scope, schedulePersistSnapshot]);

  const prevOpenRef = useRef(open);
  useEffect(() => {
    if (prevOpenRef.current && !open && hydrated) {
      if (persistTimerRef.current) {
        clearTimeout(persistTimerRef.current);
        persistTimerRef.current = null;
      }
      persistSnapshot();
    }
    prevOpenRef.current = open;
  }, [open, hydrated, persistSnapshot]);

  const shouldSkipAutoScrollToBottom = useCallback(() => {
    if (!skipNextAutoScrollRef.current) return false;
    skipNextAutoScrollRef.current = false;
    return true;
  }, []);

  const applyPendingScrollRestore = useCallback(() => {
    const top = pendingScrollTopRef.current;
    pendingScrollTopRef.current = 0;
    if (top <= 0) return;
    requestAnimationFrame(() => {
      scrollRef.current?.scrollTo({ top });
    });
  }, [scrollRef]);

  return {
    resetConversationSession,
    shouldSkipAutoScrollToBottom,
    applyPendingScrollRestore,
    persistSnapshot,
  };
}
