"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/** Long enough for the browser to ask "Open in ...?" or switch apps. */
export const APP_LINK_WAIT_MS = 1500;

/**
 * A `lightning:` or `bitcoin:` link does nothing when no app on the device
 * handles it, and the browser reports no error. If the page still has the focus
 * after a moment, no app took over: `unopened` turns true. A slow app that
 * comes up later takes it back.
 */
export function useAppLinkFallback() {
  const [unopened, setUnopened] = useState(false);
  const stop = useRef<(() => void) | null>(null);

  const reset = useCallback(() => {
    stop.current?.();
    setUnopened(false);
  }, []);

  const onOpen = useCallback(() => {
    reset();
    const left = () => {
      detach();
      setUnopened(false);
    };
    const detach = () => {
      window.clearTimeout(timer);
      window.removeEventListener("blur", left);
      window.removeEventListener("pagehide", left);
      document.removeEventListener("visibilitychange", left);
      stop.current = null;
    };
    const timer = window.setTimeout(() => setUnopened(true), APP_LINK_WAIT_MS);
    window.addEventListener("blur", left);
    window.addEventListener("pagehide", left);
    document.addEventListener("visibilitychange", left);
    stop.current = detach;
  }, [reset]);

  useEffect(() => () => stop.current?.(), []);

  return { unopened, onOpen, reset };
}
