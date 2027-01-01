"use client";

import { X } from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const LINK_CLASS =
  "captain-touch captain-focus-ring inline-flex min-h-10 items-center rounded-sm text-sm font-medium text-foreground underline underline-offset-4";

/**
 * One line above the page title: a sentence, one thing to do, and a close.
 * Only one shows at a time. On a phone the action goes under the sentence.
 */
export function CaptainNoticeLine({
  text,
  action,
  href,
  onAction,
  busy = false,
  secondary,
  closeLabel,
  onClose,
  testId,
}: {
  text: string;
  action: string;
  /** Where the action leads. Without it, `onAction` does the thing here. */
  href?: string;
  onAction?: () => void;
  busy?: boolean;
  /** Another way to the same end, as a quieter link. */
  secondary?: { label: string; href: string };
  closeLabel: string;
  onClose: () => void;
  testId?: string;
}) {
  return (
    <div
      className="mb-4 flex items-start gap-2 rounded-xl border border-border/80 bg-card py-1.5 pr-1.5 pl-4"
      role="status"
      data-testid={testId}
    >
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4">
        <p className="min-w-[14rem] flex-1 py-2 text-sm leading-snug text-pretty text-card-foreground">
          {text}
        </p>
        {href ? (
          <Link href={href} className={LINK_CLASS}>
            {action}
          </Link>
        ) : (
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pb-1.5 sm:pb-0">
            <Button
              type="button"
              variant="gold"
              className="captain-touch h-10"
              disabled={busy}
              onClick={onAction}
            >
              {action}
            </Button>
            {secondary ? (
              <Link
                href={secondary.href}
                className={cn(LINK_CLASS, "font-normal text-muted-foreground")}
              >
                {secondary.label}
              </Link>
            ) : null}
          </div>
        )}
      </div>
      <button
        type="button"
        className="captain-touch captain-focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        aria-label={closeLabel}
        onClick={onClose}
      >
        <X className="size-4" aria-hidden />
      </button>
    </div>
  );
}
