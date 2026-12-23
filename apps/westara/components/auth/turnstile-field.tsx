"use client";

import { Shield } from "lucide-react";
import Script from "next/script";
import { useLocale, useTranslations } from "next-intl";
import {
  useCallback,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";

import {
  getTurnstileSiteKey,
  isTurnstileUiEnabled,
  type TurnstileAction,
} from "@/lib/auth/turnstile-shared";
import { cn } from "@/lib/utils";
import { useOptionalDeploymentRuntime } from "@/providers/deployment-provider";

type TurnstileWidgetId = string;

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      action: string;
      theme?: "auto" | "light" | "dark";
      size?: "normal" | "compact" | "flexible";
      appearance?: "always" | "execute" | "interaction-only";
      execution?: "render" | "execute";
      language?: string;
      callback: (token: string) => void;
      "error-callback"?: () => void;
      "expired-callback"?: () => void;
      "before-interactive-callback"?: () => void;
      "after-interactive-callback"?: () => void;
    },
  ) => TurnstileWidgetId;
  reset: (widgetId: TurnstileWidgetId) => void;
  remove?: (widgetId: TurnstileWidgetId) => void;
  execute?: (widgetId?: TurnstileWidgetId) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

export type TurnstileAppearanceMode = "interaction-only" | "execute";

export type TurnstileFieldProps = {
  action: TurnstileAction;
  onTokenChange: (token: string) => void;
  className?: string;
  /**
   * `interaction-only` (default) — challenge runs on render; expands only if
   * Cloudflare needs a human check. Preferred for login (token ready before CTA).
   * `execute` — no work until parent calls `execute()` (rare deferred flows).
   */
  mode?: TurnstileAppearanceMode;
  /** Imperative execute for `mode="execute"` (parent stores via onReady). */
  onReady?: (api: { execute: () => void }) => void;
  /** Called when the widget reports an error or expiry (token cleared). */
  onStatusChange?: (status: "ready" | "error" | "expired") => void;
};

type ChallengePhase = "pending" | "interactive" | "verified" | "error";

const TOKEN_WAIT_MS = 12_000;

function resolveTurnstileTheme(): "light" | "dark" {
  if (typeof document === "undefined") return "light";
  return document.documentElement.classList.contains("dark") ? "dark" : "light";
}

/**
 * Explicit-render Turnstile.
 *
 * Default (interaction-only + execution render): Cloudflare’s recommended path —
 * start verification as soon as the page loads so a token is ready when the
 * visitor submits. Quiet trust chrome; expands only if a human check is needed.
 *
 * Parent remounts via `reset()` after submit failures (tokens are single-use).
 */
export function TurnstileField({
  action,
  onTokenChange,
  className,
  mode = "interaction-only",
  onReady,
  onStatusChange,
}: TurnstileFieldProps) {
  const siteKey = getTurnstileSiteKey();
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<TurnstileWidgetId | null>(null);
  const onReadyRef = useRef(onReady);
  const onTokenChangeRef = useRef(onTokenChange);
  const onStatusChangeRef = useRef(onStatusChange);
  // Lazy init: after remount, api.js may already be present (Script skips onLoad).
  const [scriptReady, setScriptReady] = useState(
    () => typeof window !== "undefined" && Boolean(window.turnstile),
  );
  const [phase, setPhase] = useState<ChallengePhase>("pending");
  const reactId = useId();
  const locale = useLocale();
  const t = useTranslations("auth.form");
  const deferred = mode === "execute";

  // Keep latest parent callbacks without re-subscribing mount/theme effects.
  useEffect(() => {
    onReadyRef.current = onReady;
    onTokenChangeRef.current = onTokenChange;
    onStatusChangeRef.current = onStatusChange;
  }, [onReady, onTokenChange, onStatusChange]);

  // Poll only — never sync setState in the effect body (react-hooks/set-state-in-effect).
  // Covers Script onLoad races when the global appears after first paint.
  useEffect(() => {
    if (scriptReady || typeof window === "undefined") return;
    let attempts = 0;
    const timer = window.setInterval(() => {
      attempts += 1;
      if (window.turnstile) {
        setScriptReady(true);
        window.clearInterval(timer);
      } else if (attempts >= 60) {
        window.clearInterval(timer);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [scriptReady]);

  const execute = useCallback(() => {
    const id = widgetIdRef.current;
    if (id === null || !window.turnstile?.execute) return;
    try {
      window.turnstile.execute(id);
    } catch {
      /* widget not ready */
    }
  }, []);

  // Effect Event: always sees latest action/locale/callbacks; identity is stable
  // so rAF retry + theme MutationObserver do not re-subscribe every parent render.
  const renderWidget = useEffectEvent((): boolean => {
    const el = containerRef.current;
    if (!siteKey || !el || !window.turnstile) return false;
    if (widgetIdRef.current !== null) return true;

    // Avoid zero-size mount (auth flex can defer layout one frame).
    if (el.offsetParent === null && el.getClientRects().length === 0) {
      return false;
    }

    try {
      widgetIdRef.current = window.turnstile.render(el, {
        sitekey: siteKey,
        action,
        theme: resolveTurnstileTheme(),
        size: "flexible",
        // Eager: background check on render; expand only if human needed.
        // Deferred: challenge only after turnstile.execute() (post-CTA).
        appearance: deferred ? "execute" : "interaction-only",
        execution: deferred ? "execute" : "render",
        // Cloudflare speaks every language of the app.
        language: locale,
        callback: (token) => {
          onTokenChangeRef.current(token);
          setPhase("verified");
          onStatusChangeRef.current?.("ready");
        },
        "error-callback": () => {
          onTokenChangeRef.current("");
          setPhase("error");
          onStatusChangeRef.current?.("error");
        },
        "expired-callback": () => {
          onTokenChangeRef.current("");
          setPhase("pending");
          onStatusChangeRef.current?.("expired");
        },
        "before-interactive-callback": () => {
          setPhase("interactive");
        },
        "after-interactive-callback": () => {
          // Keep interactive chrome until success/error settles the phase.
        },
      });
      onReadyRef.current?.({ execute });
      return true;
    } catch {
      widgetIdRef.current = null;
      return false;
    }
  });

  useEffect(() => {
    if (!scriptReady) return;

    let cancelled = false;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const tryRender = () => {
      if (cancelled) return;
      if (renderWidget()) return;
      attempts += 1;
      if (attempts < 40) {
        timer = setTimeout(tryRender, 50);
      }
    };

    // Double rAF: wait for auth split layout paint under overflow constraints.
    requestAnimationFrame(() => {
      requestAnimationFrame(tryRender);
    });

    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [scriptReady]);

  // Re-render when theme class flips so managed widget stays legible.
  useEffect(() => {
    if (!scriptReady || typeof document === "undefined") return;

    const root = document.documentElement;
    const observer = new MutationObserver(() => {
      const id = widgetIdRef.current;
      if (id === null || !window.turnstile) return;
      try {
        window.turnstile.remove?.(id);
      } catch {
        /* already gone */
      }
      widgetIdRef.current = null;
      onTokenChangeRef.current("");
      setPhase("pending");
      renderWidget();
    });
    observer.observe(root, {
      attributes: true,
      attributeFilter: ["class"],
    });
    return () => observer.disconnect();
  }, [scriptReady]);

  useEffect(() => {
    return () => {
      const id = widgetIdRef.current;
      if (id !== null && window.turnstile?.remove) {
        try {
          window.turnstile.remove(id);
        } catch {
          // widget already gone
        }
      }
      widgetIdRef.current = null;
    };
  }, []);

  const runtime = useOptionalDeploymentRuntime();
  if (!isTurnstileUiEnabled(runtime?.turnstileEnforced)) {
    return null;
  }

  // Host node always mounts so explicit render can attach. Visual slot opens
  // when CF needs a challenge, on error, or (deferred) after success feedback.
  const showWidgetSlot =
    phase === "interactive" ||
    phase === "error" ||
    (deferred && phase === "verified");
  // Quiet trust line while pending/error; hide when verified (sr-only).
  const showTrustLabel = phase === "pending" || phase === "error";
  const trustLabel =
    phase === "error" ? t("turnstileRetry") : t("turnstileTrust");

  return (
    <div
      className={cn(
        "auth-turnstile-shell",
        deferred && "auth-turnstile-shell--deferred",
        phase === "verified" && "auth-turnstile-shell--quiet",
        phase === "interactive" && "auth-turnstile-shell--challenge",
        className,
      )}
      data-phase={phase}
      data-mode={mode}
      aria-live="polite"
    >
      <Script
        id={`turnstile-api-${reactId}`}
        src="https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
        strategy="afterInteractive"
        onReady={() => setScriptReady(true)}
        onLoad={() => setScriptReady(true)}
      />

      {showTrustLabel ? (
        <div className="auth-turnstile-trust">
          <Shield className="auth-turnstile-trust-icon" aria-hidden />
          <span className="auth-turnstile-trust-label">{trustLabel}</span>
        </div>
      ) : phase === "verified" ? (
        <span className="sr-only">{t("turnstileVerified")}</span>
      ) : null}

      <div
        className={cn(
          "auth-turnstile-widget",
          showWidgetSlot && "auth-turnstile-widget--open",
          deferred &&
            phase === "pending" &&
            "auth-turnstile-widget--deferred-host",
        )}
      >
        <div
          ref={containerRef}
          className="auth-turnstile-host"
          data-turnstile-action={action}
        />
      </div>
    </div>
  );
}

type TokenWaiter = {
  resolve: (token: string) => void;
  reject: (error: Error) => void;
  timer: ReturnType<typeof setTimeout>;
};

export type UseTurnstileOptions = {
  /**
   * @deprecated Prefer the default eager path. When true, CTA is not gated on
   * a pre-fetched token and the widget uses appearance/execution `execute`.
   * Login should use the default (token ready before submit).
   */
  deferUntilSubmit?: boolean;
};

/**
 * Hook that owns token state + reset for one auth surface.
 * Remounts the widget after `reset()` so siteverify single-use tokens are replaced.
 *
 * Eager (default): gate the CTA with `ready` and pass `token` on submit.
 * Deferred: call `waitForToken()` after the user submits.
 */
export function useTurnstile(
  action: TurnstileAction,
  options?: UseTurnstileOptions,
) {
  const deferUntilSubmit = options?.deferUntilSubmit === true;
  const runtime = useOptionalDeploymentRuntime();
  const [token, setTokenState] = useState("");
  const tokenRef = useRef("");
  const executeRef = useRef<(() => void) | null>(null);
  const waitersRef = useRef<TokenWaiter[]>([]);
  const fieldKeyRef = useRef(0);
  /** Last turnstile.execute() while waiters are pending — throttle re-executes. */
  const lastExecuteAtRef = useRef(0);
  const [fieldKey, setFieldKey] = useState(0);

  const flushWaiters = useCallback((next: string | Error) => {
    const waiters = waitersRef.current;
    waitersRef.current = [];
    for (const w of waiters) {
      clearTimeout(w.timer);
      if (typeof next === "string") w.resolve(next);
      else w.reject(next);
    }
  }, []);

  const setToken = useCallback(
    (next: string) => {
      tokenRef.current = next;
      setTokenState(next);
      if (next) {
        flushWaiters(next);
        return;
      }
      // error-callback / expired clear the token — fail waiters fast instead of
      // hanging until TOKEN_WAIT_MS.
      if (waitersRef.current.length > 0) {
        flushWaiters(new Error("cleared"));
      }
    },
    [flushWaiters],
  );

  const reset = useCallback(() => {
    tokenRef.current = "";
    setTokenState("");
    flushWaiters(new Error("reset"));
    executeRef.current = null;
    lastExecuteAtRef.current = 0;
    // Remount field so Turnstile re-renders a fresh challenge (token is single-use).
    fieldKeyRef.current += 1;
    setFieldKey(fieldKeyRef.current);
  }, [flushWaiters]);

  const setExecute = useCallback((api: { execute: () => void }) => {
    executeRef.current = api.execute;
    // Deferred only: widget may mount after submit already started waiting.
    if (waitersRef.current.length > 0 && !tokenRef.current) {
      try {
        api.execute();
        lastExecuteAtRef.current = Date.now();
      } catch {
        /* widget not ready yet — waitForToken recovers on interval */
      }
    }
  }, []);

  const waitForToken = useCallback(
    (timeoutMs = TOKEN_WAIT_MS): Promise<string> => {
      if (!isTurnstileUiEnabled(runtime?.turnstileEnforced)) {
        return Promise.resolve("");
      }
      if (tokenRef.current) return Promise.resolve(tokenRef.current);

      lastExecuteAtRef.current = 0;

      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          waitersRef.current = waitersRef.current.filter(
            (w) => w.timer !== timer,
          );
          reject(new Error("timeout"));
        }, timeoutMs);
        waitersRef.current.push({ resolve, reject, timer });

        // Poll for readiness; invoke execute at most once every 2s (deferred).
        // Eager widgets resolve via setToken when the render callback fires.
        const EXECUTE_COOLDOWN_MS = 2_000;
        const POLL_MS = 200;

        const tick = () => {
          if (tokenRef.current) return;
          if (!waitersRef.current.some((w) => w.timer === timer)) return;

          const now = Date.now();
          const due =
            lastExecuteAtRef.current === 0 ||
            now - lastExecuteAtRef.current >= EXECUTE_COOLDOWN_MS;
          if (due && executeRef.current) {
            try {
              executeRef.current();
              lastExecuteAtRef.current = now;
            } catch {
              /* not ready */
            }
          }
          window.setTimeout(tick, POLL_MS);
        };
        tick();
      });
    },
    [runtime?.turnstileEnforced],
  );

  const enabled = isTurnstileUiEnabled(runtime?.turnstileEnforced);

  // Eager widgets that never mint a token leave the CTA disabled forever.
  // Remount once after a stall window — avoid a remount loop if CF stays down.
  const stallRemountedRef = useRef(false);
  useEffect(() => {
    if (!enabled || deferUntilSubmit) return;
    if (token.length > 0) {
      stallRemountedRef.current = false;
      return;
    }
    if (stallRemountedRef.current) return;
    const timer = window.setTimeout(() => {
      if (tokenRef.current || stallRemountedRef.current) return;
      stallRemountedRef.current = true;
      reset();
    }, 12_000);
    return () => window.clearTimeout(timer);
  }, [enabled, deferUntilSubmit, token, reset]);

  // Eager: need token before submit. Deferred: CTA stays available.
  const ready = !enabled || deferUntilSubmit || token.length > 0;

  /** Latest token from ref (safe to call at submit; avoids stale React state). */
  const getToken = useCallback((): string => tokenRef.current, []);

  return {
    action,
    token,
    getToken,
    setToken,
    reset,
    fieldKey,
    enabled,
    ready,
    deferUntilSubmit,
    waitForToken,
    setExecute,
    mode: (deferUntilSubmit
      ? "execute"
      : "interaction-only") as TurnstileAppearanceMode,
  };
}
