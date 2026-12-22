"use client";

import {
  type CompositionEvent,
  useDeferredValue,
  useEffect,
  useMemo,
  useState,
} from "react";

import {
  CAPTAIN_SEARCH_PENDING_HINT_MS,
  CAPTAIN_SEARCH_REMOTE_DELAY_MS,
  captainSearchSource,
} from "@/lib/captain/core/search-draft-shared";

export type CaptainSearchCompositionProps = {
  onCompositionStart: () => void;
  onCompositionEnd: (event: CompositionEvent<HTMLInputElement>) => void;
};

type UseCaptainSearchQueryOptions = {
  /**
   * Trailing wait before `remoteQuery` updates.
   * Omit for an in-memory list: `remoteQuery` then matches the source immediately.
   */
  remoteDelayMs?: number;
  /**
   * Bump after Back/Forward or any external replace of the draft so the remote
   * query publishes on that render instead of waiting out a stale word.
   */
  syncEpoch?: number;
  /** Final composed text. Called on compositionend so the draft matches the field. */
  onDraft?: (value: string) => void;
};

/**
 * Draft stays on the input. `deferredQuery` is what an in-memory list filters.
 * `remoteQuery` is what a request or a shareable URL follows.
 * Neither update is allowed to block the next letter.
 */
export function useCaptainSearchQuery(
  draft: string,
  options?: UseCaptainSearchQueryOptions,
) {
  const remoteDelayMs = options?.remoteDelayMs;
  const remoteEnabled = remoteDelayMs != null;
  const delay = remoteDelayMs ?? CAPTAIN_SEARCH_REMOTE_DELAY_MS;
  const syncEpoch = options?.syncEpoch ?? 0;
  const onDraft = options?.onDraft;

  const [composing, setComposing] = useState(false);
  const [frozen, setFrozen] = useState<string | null>(null);
  const source = captainSearchSource(draft, composing, frozen);

  const deferredQuery = useDeferredValue(source);
  const [remoteQuery, setRemoteQuery] = useState(source);
  const [syncedEpoch, setSyncedEpoch] = useState(syncEpoch);
  const [hintFor, setHintFor] = useState<string | null>(null);

  if (remoteEnabled && syncEpoch !== syncedEpoch) {
    setSyncedEpoch(syncEpoch);
    if (remoteQuery !== source) setRemoteQuery(source);
  } else if (remoteEnabled && source.trim() === "" && remoteQuery !== source) {
    setRemoteQuery(source);
  }

  useEffect(() => {
    if (!remoteEnabled) return;
    if (source.trim() === "") return;
    const timer = window.setTimeout(() => setRemoteQuery(source), delay);
    return () => window.clearTimeout(timer);
  }, [delay, remoteEnabled, source]);

  const pending = remoteEnabled
    ? source !== remoteQuery
    : source !== deferredQuery;

  useEffect(() => {
    if (!pending) return;
    const timer = window.setTimeout(
      () => setHintFor(source),
      CAPTAIN_SEARCH_PENDING_HINT_MS,
    );
    return () => window.clearTimeout(timer);
  }, [pending, source]);

  const compositionProps = useMemo<CaptainSearchCompositionProps>(
    () => ({
      onCompositionStart() {
        setFrozen(draft);
        setComposing(true);
      },
      onCompositionEnd(event) {
        setComposing(false);
        setFrozen(null);
        onDraft?.(event.currentTarget.value);
      },
    }),
    [draft, onDraft],
  );

  return {
    /** In-memory filter. Interruptible, so the next letter wins. */
    deferredQuery,
    /** Request or shareable URL. Immediate when `remoteDelayMs` is omitted. */
    remoteQuery: remoteEnabled ? remoteQuery : source,
    pending,
    hintPending: pending && hintFor === source,
    compositionProps,
  };
}
