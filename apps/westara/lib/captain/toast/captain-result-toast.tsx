"use client";

import { Check, CircleAlert, Info, X } from "lucide-react";
import { useTranslations } from "next-intl";
import { type PointerEvent, useEffect, useRef } from "react";
import {
  type CaptainResultModel,
  type CaptainResultTone,
  captainResultDuration,
  captainResultLiveRole,
} from "@/lib/captain/toast/captain-result-toast-shared";
import { toast } from "@/lib/captain/toast/captain-toast";

const TONE_ICON = {
  success: Check,
  warning: CircleAlert,
  error: X,
  info: Info,
} as const;

/**
 * Sonner's toast root captures the pointer on pointerdown and starts a swipe,
 * which retargets the click while the toast is still sliding in (~400 ms).
 * Controls inside the card keep their pointerdown to themselves so a click
 * lands at once; the card itself still swipes away from its other areas.
 */
function keepPointerOnControl(event: PointerEvent<HTMLButtonElement>) {
  event.stopPropagation();
}

function ResultFigure({
  figure,
  label,
  className,
}: {
  figure: string;
  label: string;
  className: string;
}) {
  return (
    <p className={className}>
      <span className="captain-result-card__figure">{figure}</span>
      {label ? <span>{label}</span> : null}
    </p>
  );
}

export function CaptainResultToast({
  model,
  onDismiss,
  onAction,
}: {
  model: CaptainResultModel;
  onDismiss: () => void;
  onAction?: () => void;
}) {
  const t = useTranslations("common");
  const dismissRef = useRef(onDismiss);
  const rootRef = useRef<HTMLDivElement>(null);
  const Icon = TONE_ICON[model.tone];
  const facts = model.facts ?? [];
  const notes = (model.notes ?? []).filter(Boolean);

  useEffect(() => {
    dismissRef.current = onDismiss;
  }, [onDismiss]);

  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape" || event.defaultPrevented) return;
      const root = rootRef.current;
      const toastEl = root?.closest("[data-sonner-toast]");
      if (toastEl?.getAttribute("data-front") !== "true") return;
      const openOverlay = document.querySelector(
        '[role="dialog"][data-state="open"], [role="alertdialog"][data-state="open"], [role="menu"][data-state="open"], [role="listbox"][data-state="open"]',
      );
      if (openOverlay) return;
      event.preventDefault();
      dismissRef.current();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, []);

  return (
    <div
      ref={rootRef}
      className="captain-result-card"
      data-tone={model.tone}
      data-testid="captain-result-toast"
      role={captainResultLiveRole(model.tone)}
    >
      <header className="captain-result-card__head">
        <span className="captain-result-card__mark" data-tone={model.tone}>
          <Icon aria-hidden className="size-4" strokeWidth={2.25} />
        </span>
        <p className="captain-result-card__title">{model.title}</p>
        <button
          type="button"
          className="captain-result-card__close"
          aria-label={t("undo.dismissAria")}
          onPointerDown={keepPointerOnControl}
          onClick={onDismiss}
        >
          <X aria-hidden className="size-4" strokeWidth={2} />
        </button>
      </header>
      {model.hero ? (
        <ResultFigure
          className="captain-result-card__hero"
          figure={model.hero.figure}
          label={model.hero.label}
        />
      ) : null}
      {model.support ? (
        typeof model.support === "string" ? (
          <p className="captain-result-card__support">{model.support}</p>
        ) : (
          <ResultFigure
            className="captain-result-card__support"
            figure={model.support.figure}
            label={model.support.label}
          />
        )
      ) : null}
      {facts.length > 0 ? (
        <ul className="captain-result-card__facts">
          {facts.map((fact) => (
            <li
              key={`${fact.label}:${fact.value}`}
              className="captain-result-card__fact"
            >
              <span className="captain-result-card__fact-label">
                {fact.label}
              </span>
              <span
                className="captain-result-card__fact-value"
                data-tone={fact.tone}
              >
                {fact.tone === "ok" ? (
                  <Check
                    aria-hidden
                    className="captain-result-card__fact-check"
                    strokeWidth={2.5}
                  />
                ) : null}
                {fact.value}
                {fact.detail ? (
                  <span className="captain-result-card__fact-detail">
                    {fact.detail}
                  </span>
                ) : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {notes.length > 0 ? (
        <div className="captain-result-card__notes">
          {notes.map((note) => (
            <p key={note} className="captain-result-card__note">
              {note}
            </p>
          ))}
        </div>
      ) : null}
      {model.actionLabel && onAction ? (
        <button
          type="button"
          className="captain-result-card__action"
          onPointerDown={keepPointerOnControl}
          onClick={onAction}
        >
          {model.actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function showCaptainResultToast(
  model: CaptainResultModel,
  options?: {
    onAction?: () => void;
    duration?: number;
    id?: string;
  },
): string | number {
  const duration = captainResultDuration(model.tone, options?.duration);
  return toast.custom(
    (id) => (
      <CaptainResultToast
        model={model}
        onDismiss={() => toast.dismiss(id)}
        onAction={
          model.actionLabel && options?.onAction
            ? () => {
                options.onAction?.();
                toast.dismiss(id);
              }
            : undefined
        }
      />
    ),
    {
      id: options?.id,
      duration,
      icon: null,
      classNames: { toast: "captain-result-toast" },
    },
  );
}

export type { CaptainResultTone };
