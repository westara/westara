"use client";

/**
 * #360 S3-6: the import sheet asks before it forces an older Bargeld figure
 * (server 409 `staleAsOf`). An in-app AlertDialog replaces `window.confirm`.
 * The save path awaits `request(message)`; the dialog settles it.
 */

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * One pending yes/no answer. Each request resolves exactly once: by
 * `settle`, by a newer request (false), or by `cancelAll` (false).
 */
export function createStaleCashConfirmGate() {
  let pending: ((ok: boolean) => void) | null = null;
  const settle = (ok: boolean) => {
    const resolve = pending;
    pending = null;
    resolve?.(ok);
  };
  return {
    request(): Promise<boolean> {
      settle(false);
      return new Promise<boolean>((resolve) => {
        pending = resolve;
      });
    },
    settle,
    cancelAll: () => settle(false),
  };
}

export type BankCsvStaleCashConfirm = {
  /** Dialog text while a request is open; null when closed. */
  message: string | null;
  request: (message: string) => Promise<boolean>;
  settle: (ok: boolean) => void;
};

export function useBankCsvStaleCashConfirm(): BankCsvStaleCashConfirm {
  const gateRef = useRef<ReturnType<typeof createStaleCashConfirmGate> | null>(
    null,
  );
  if (gateRef.current == null) gateRef.current = createStaleCashConfirmGate();
  const [message, setMessage] = useState<string | null>(null);

  // Unmount (sheet closed mid-save) answers "no": never force silently.
  useEffect(() => {
    const gate = gateRef.current;
    return () => gate?.cancelAll();
  }, []);

  const requestIdRef = useRef(0);
  const request = useCallback((text: string) => {
    requestIdRef.current += 1;
    const id = requestIdRef.current;
    setMessage(text);
    return (gateRef.current as ReturnType<typeof createStaleCashConfirmGate>)
      .request()
      .finally(() => {
        // A newer request owns the dialog text; only the latest one closes it.
        if (requestIdRef.current === id) setMessage(null);
      });
  }, []);

  const settle = useCallback((ok: boolean) => {
    gateRef.current?.settle(ok);
  }, []);

  return { message, request, settle };
}
