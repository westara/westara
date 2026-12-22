"use client";

/**
 * Captain toast API — Sonner under the hood with Westara durations and close policy.
 * Prefer this over raw `toast` from sonner in product and ops UI.
 */

import type { ReactNode } from "react";
import { type ExternalToast, toast as sonnerToast } from "sonner";

import {
  CAPTAIN_TOAST_DURATION_MS,
  CAPTAIN_TOAST_PERSIST,
  captainToastCloseButton,
} from "@/lib/captain/toast/captain-toast-shared";

type CaptainToastOptions = ExternalToast;

function mergeOptions(
  kind: "success" | "message" | "info" | "warning" | "error" | "loading",
  options?: CaptainToastOptions,
): CaptainToastOptions {
  // Sonner skips the auto-close timer when type === "loading" or duration === Infinity.
  // Prefer Infinity (not Number.POSITIVE_INFINITY for clarity) — never omit for loading.
  const duration =
    kind === "loading"
      ? CAPTAIN_TOAST_PERSIST
      : CAPTAIN_TOAST_DURATION_MS[kind];
  const hasAction = options?.action != null || options?.cancel != null;
  return {
    ...options,
    duration: options?.duration ?? duration,
    closeButton:
      options?.closeButton ??
      captainToastCloseButton({ type: kind, hasAction }),
  };
}

function captainToastMessage(
  message: string | ReactNode,
  options?: CaptainToastOptions,
) {
  return sonnerToast.message(message, mergeOptions("message", options));
}

/**
 * Promise toasts get a calm default duration. Prefer success/error message
 * strings; for full error chrome use a follow-up captainToast.error.
 */
function captainToastPromise(
  ...args: Parameters<typeof sonnerToast.promise>
): ReturnType<typeof sonnerToast.promise> {
  const [promise, data] = args;
  return sonnerToast.promise(promise, {
    ...data,
    duration: data?.duration ?? CAPTAIN_TOAST_DURATION_MS.success,
  });
}

/** Callable default = neutral message; also `captainToast.success|error|…`. */
export const captainToast = Object.assign(captainToastMessage, {
  success(message: string | ReactNode, options?: CaptainToastOptions) {
    return sonnerToast.success(message, mergeOptions("success", options));
  },

  message: captainToastMessage,

  info(message: string | ReactNode, options?: CaptainToastOptions) {
    return sonnerToast.info(message, mergeOptions("info", options));
  },

  warning(message: string | ReactNode, options?: CaptainToastOptions) {
    return sonnerToast.warning(message, mergeOptions("warning", options));
  },

  error(message: string | ReactNode, options?: CaptainToastOptions) {
    return sonnerToast.error(message, mergeOptions("error", options));
  },

  loading(message: string | ReactNode, options?: CaptainToastOptions) {
    return sonnerToast.loading(message, mergeOptions("loading", options));
  },

  promise: captainToastPromise,

  custom: sonnerToast.custom.bind(sonnerToast),

  dismiss: sonnerToast.dismiss.bind(sonnerToast),
});

/** Alias so call sites can `import { toast } from "@/lib/captain/toast/captain-toast"`. */
export const toast = captainToast;
