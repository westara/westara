"use client";

import { X } from "lucide-react";
import Image from "next/image";
import { useEffect, useId, useRef } from "react";

import { Button } from "@/components/ui/button";
import {
  WESTARA_BRAND_ASSETS,
  westaraPwaIconSrc,
} from "@/lib/captain/brand/captain-mark-tokens";
import { cn } from "@/lib/utils";

export type PwaInstallCardCopy = {
  title: string;
  description: string;
  installButton: string;
  howToButton: string;
  notNow: string;
  dismissAria: string;
  dialogAria: string;
  hint: string;
};

type PwaInstallCardProps = {
  copy: PwaInstallCardCopy;
  /** BIP: install; manual: open coach */
  mode: "bip" | "manual";
  onPrimary: () => void;
  onDismiss: () => void;
  /**
   * Focus primary CTA on mount — only for intentional recovery opens
   * (Profile). Soft auto-prompts stay non-modal and do not steal focus.
   */
  autoFocus?: boolean;
  className?: string;
};

/**
 * Soft install prompt card — brand tile, one gold CTA, quiet dismiss.
 * Chromium BIP and manual (iOS/Safari) entry share this surface.
 */
export function PwaInstallCard({
  copy,
  mode,
  onPrimary,
  onDismiss,
  autoFocus = false,
  className,
}: PwaInstallCardProps) {
  const titleId = useId();
  const descId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  const primaryRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!autoFocus) return;
    primaryRef.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      const root = rootRef.current;
      const active = document.activeElement;
      // Only dismiss when focus is inside the card — do not steal Escape
      // from command palette, sheets, or form fields elsewhere.
      if (!root || !active || !root.contains(active)) return;
      event.preventDefault();
      onDismiss();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onDismiss]);

  const primaryLabel = mode === "bip" ? copy.installButton : copy.howToButton;

  return (
    <div
      className={cn(
        "fixed z-40 left-3 right-3 md:left-auto md:right-6 md:max-w-sm lg:right-8",
        // Phone: always above the in-flow tab bar.
        "captain-fixed-above-mobile-nav md:bottom-6 lg:bottom-8",
        "motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-200",
        className,
      )}
    >
      <div
        ref={rootRef}
        role="dialog"
        aria-modal="false"
        aria-labelledby={titleId}
        aria-describedby={descId}
        aria-label={copy.dialogAria}
        className={cn(
          "fleet-command-panel relative flex gap-3 rounded-2xl border border-[var(--captain-gold)]/25",
          "bg-card/95 p-4 shadow-lg backdrop-blur-md",
        )}
      >
        <span className="relative size-11 shrink-0 overflow-hidden rounded-xl border border-[var(--captain-gold)]/25 bg-black shadow-sm">
          <Image
            src={westaraPwaIconSrc(WESTARA_BRAND_ASSETS.pwa192)}
            alt=""
            width={44}
            height={44}
            className="size-full object-cover"
            unoptimized
            draggable={false}
          />
        </span>

        <div className="min-w-0 flex-1 space-y-3 pr-6">
          <div className="space-y-1">
            <p
              id={titleId}
              className="text-sm font-semibold tracking-tight text-foreground"
            >
              {copy.title}
            </p>
            <p
              id={descId}
              className="text-xs leading-relaxed text-muted-foreground"
            >
              {copy.description}
            </p>
            {copy.hint ? (
              <p className="captain-type-meta text-muted-foreground/80">
                {copy.hint}
              </p>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="gold"
              ref={primaryRef}
              type="button"
              size="sm"
              className="captain-touch shrink-0 captain-bg-gold captain-bg-gold-hover captain-text-on-gold"
              onClick={onPrimary}
            >
              {primaryLabel}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="captain-touch shrink-0 text-muted-foreground"
              onClick={onDismiss}
            >
              {copy.notNow}
            </Button>
          </div>
        </div>

        <Button
          type="button"
          size="icon-sm"
          variant="ghost"
          className="captain-touch absolute top-2.5 right-2.5 size-8 text-muted-foreground"
          aria-label={copy.dismissAria}
          onClick={onDismiss}
        >
          <X className="size-3.5" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
