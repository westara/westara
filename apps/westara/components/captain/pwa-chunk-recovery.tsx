"use client";

import { useEffect } from "react";

import {
  PWA_CHUNK_RELOAD_SESSION_KEY,
  shouldReloadForVersionSkew,
} from "@/lib/captain/core/pwa-chunk-recovery-shared";

function chunkReloadLatched(): boolean {
  try {
    return sessionStorage.getItem(PWA_CHUNK_RELOAD_SESSION_KEY) === "1";
  } catch {
    // Private mode can throw. Reloading without a latch would loop.
    return true;
  }
}

function armChunkReloadLatch(): boolean {
  try {
    sessionStorage.setItem(PWA_CHUNK_RELOAD_SESSION_KEY, "1");
    return true;
  } catch {
    return false;
  }
}

/** One-shot hard reload when production chunks drift after deploy or a stale `next start`. */
export function PwaChunkRecovery() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production") return;

    function maybeReload(reason: unknown, message?: string) {
      if (!shouldReloadForVersionSkew(reason, message, chunkReloadLatched())) {
        return;
      }
      if (!armChunkReloadLatch()) return;
      window.location.reload();
    }

    const onRejection = (event: PromiseRejectionEvent) => {
      const reason = event.reason;
      maybeReload(
        reason,
        reason instanceof Error ? reason.message : String(reason ?? ""),
      );
    };

    const onError = (event: ErrorEvent) => {
      maybeReload(event.error, event.message);
    };

    window.addEventListener("unhandledrejection", onRejection);
    window.addEventListener("error", onError);

    return () => {
      window.removeEventListener("unhandledrejection", onRejection);
      window.removeEventListener("error", onError);
    };
  }, []);

  return null;
}
