"use client";

import Image from "next/image";
import { useMemo } from "react";

import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import {
  WESTARA_BRAND_ASSETS,
  westaraPwaIconSrc,
} from "@/lib/captain/brand/captain-mark-tokens";
import type { PwaInstallCoachVariant } from "@/lib/captain/core/pwa-install-shared";
import { cn } from "@/lib/utils";

export type PwaInstallCoachCopy = {
  title: string;
  description: string;
  descriptionDesktop: string;
  descriptionFirefoxDesktop: string;
  gotIt: string;
  steps: {
    ios: [string, string, string];
    iosChrome: [string, string, string];
    macSafari: [string, string, string];
    chromeDesktop: [string, string, string];
    chromeAndroid: [string, string, string];
    edgeDesktop: [string, string, string];
    firefoxDesktop: [string, string, string];
    desktop: [string, string, string];
  };
  iosChromeNote: string;
  iosChromeAddressBarNote: string;
  chromeDesktopInstalledNote: string;
};

type PwaInstallCoachSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  variant: PwaInstallCoachVariant;
  copy: PwaInstallCoachCopy;
};

function descriptionForVariant(
  variant: PwaInstallCoachVariant,
  copy: PwaInstallCoachCopy,
): string {
  if (variant === "firefox-desktop") return copy.descriptionFirefoxDesktop;
  if (
    variant === "ios" ||
    variant === "ios-chrome" ||
    variant === "chrome-android"
  ) {
    return copy.description;
  }
  return copy.descriptionDesktop;
}

function stepsForVariant(
  variant: PwaInstallCoachVariant,
  copy: PwaInstallCoachCopy,
): [string, string, string] {
  if (variant === "ios") return copy.steps.ios;
  if (variant === "ios-chrome") return copy.steps.iosChrome;
  if (variant === "mac-safari") return copy.steps.macSafari;
  if (variant === "chrome-desktop") return copy.steps.chromeDesktop;
  if (variant === "chrome-android") return copy.steps.chromeAndroid;
  if (variant === "edge-desktop") return copy.steps.edgeDesktop;
  if (variant === "firefox-desktop") return copy.steps.firefoxDesktop;
  return copy.steps.desktop;
}

function noteForVariant(
  variant: PwaInstallCoachVariant,
  copy: PwaInstallCoachCopy,
): string | null {
  if (variant === "ios") return copy.iosChromeNote;
  if (variant === "ios-chrome") return copy.iosChromeAddressBarNote;
  if (variant === "chrome-desktop" || variant === "edge-desktop") {
    return copy.chromeDesktopInstalledNote;
  }
  return null;
}

export function resolvePwaInstallCoachContent(
  variant: PwaInstallCoachVariant,
  copy: PwaInstallCoachCopy,
): {
  description: string;
  steps: [string, string, string];
  note: string | null;
} {
  return {
    description: descriptionForVariant(variant, copy),
    steps: stepsForVariant(variant, copy),
    note: noteForVariant(variant, copy),
  };
}

/**
 * Manual install coach — browser-tailored steps for iOS Safari/Chrome,
 * macOS Safari Dock, Desktop Chrome (⋮ → Cast, save, and share), Android
 * Chrome, Edge, Firefox, and generic desktop fallback.
 *
 * Closing the sheet (X, backdrop, Got it) notifies the parent once via
 * `onOpenChange(false)`. Parent owns side effects: soft session hide is
 * preferred; hard snooze only for explicit “Not now” on the card.
 */
export function PwaInstallCoachSheet({
  open,
  onOpenChange,
  variant,
  copy,
}: PwaInstallCoachSheetProps) {
  const { description, steps, note } = useMemo(
    () => resolvePwaInstallCoachContent(variant, copy),
    [variant, copy],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="bottom"
        dismiss="drag"
        showCloseButton
        data-testid="pwa-install-coach-sheet"
        data-coach-variant={variant}
        className={cn(
          "captain-sheet max-h-[min(85dvh,36rem)] gap-0 rounded-t-2xl border-border/70 bg-card p-0 pb-[max(1rem,env(safe-area-inset-bottom))]",
          "sm:mx-auto sm:max-w-md sm:rounded-2xl",
        )}
      >
        <SheetHeader className="gap-3 border-b border-border/30 px-6 pb-4 pt-5 text-left">
          <div className="flex items-start gap-3">
            <span className="relative size-12 shrink-0 overflow-hidden rounded-xl border border-[var(--captain-gold)]/25 bg-black shadow-sm">
              <Image
                src={westaraPwaIconSrc(WESTARA_BRAND_ASSETS.pwa192)}
                alt=""
                width={48}
                height={48}
                className="size-full object-cover"
                unoptimized
                draggable={false}
              />
            </span>
            <div className="min-w-0 space-y-1">
              <SheetTitle className="text-base font-semibold tracking-tight">
                {copy.title}
              </SheetTitle>
              <SheetDescription className="text-sm leading-relaxed">
                {description}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <ol className="space-y-3 px-6 py-5">
          {steps.map((step, index) => (
            <li key={step} className="flex gap-3">
              <span
                className={cn(
                  "mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-full",
                  "border border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/10",
                  "text-xs font-semibold tabular-nums text-[var(--captain-gold)]",
                )}
                aria-hidden
              >
                {index + 1}
              </span>
              <p className="min-w-0 pt-1 text-sm leading-relaxed text-foreground">
                {step}
              </p>
            </li>
          ))}
        </ol>

        {note ? (
          <p className="captain-type-meta px-6 pb-2 leading-relaxed text-muted-foreground">
            {note}
          </p>
        ) : null}

        <SheetFooter className="border-t border-border/30 px-6 pt-4">
          <Button
            variant="gold"
            type="button"
            className="captain-touch h-11 min-h-11 w-full captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10 sm:min-h-10"
            onClick={() => onOpenChange(false)}
          >
            {copy.gotIt}
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
