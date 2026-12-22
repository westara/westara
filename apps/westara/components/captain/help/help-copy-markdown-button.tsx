"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";

import { toast } from "@/lib/captain/toast/captain-toast";

type HelpCopyMarkdownButtonProps = {
  markdown: string;
  label: string;
  copiedMessage: string;
  failedTitle: string;
  failedDescription: string;
  /** Icon-only (article) vs labeled text (topic / library). */
  variant?: "icon" | "text";
  testId?: string;
};

export function HelpCopyMarkdownButton({
  markdown,
  label,
  copiedMessage,
  failedTitle,
  failedDescription,
  variant = "icon",
  testId = "help-copy-markdown",
}: HelpCopyMarkdownButtonProps) {
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!markdown.trim()) return;
    try {
      await navigator.clipboard.writeText(markdown);
      setCopied(true);
      toast.success(copiedMessage);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(failedTitle, { description: failedDescription });
    }
  }

  if (variant === "text") {
    return (
      <button
        type="button"
        onClick={() => void handleCopy()}
        className="captain-focus-ring captain-touch inline-flex h-9 items-center gap-1.5 rounded-md captain-type-meta font-medium text-muted-foreground hover:text-foreground"
        data-testid={testId}
      >
        {copied ? (
          <Check
            className="size-3.5 text-[var(--captain-positive)]"
            aria-hidden
          />
        ) : (
          <Copy className="size-3.5" aria-hidden />
        )}
        {label}
      </button>
    );
  }

  return (
    <button
      type="button"
      onClick={() => void handleCopy()}
      className="captain-focus-ring captain-touch inline-flex size-9 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
      aria-label={label}
      data-testid={testId}
    >
      {copied ? (
        <Check
          className="size-3.5 text-[var(--captain-positive)]"
          aria-hidden
        />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
    </button>
  );
}
