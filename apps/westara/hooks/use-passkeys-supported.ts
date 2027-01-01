"use client";

import { browserSupportsWebAuthn } from "@simplewebauthn/browser";
import { useSyncExternalStore } from "react";

const subscribe = () => () => {};

/** Null on the server and during hydration, then the browser's answer. */
export function usePasskeysSupported(): boolean | null {
  return useSyncExternalStore<boolean | null>(
    subscribe,
    browserSupportsWebAuthn,
    () => null,
  );
}
