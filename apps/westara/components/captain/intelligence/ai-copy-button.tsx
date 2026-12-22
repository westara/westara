"use client";

import { Check, Copy } from "lucide-react";
import { useState } from "react";
import { useAiSharedLabels } from "@/components/captain/intelligence/ai-generated-label";
import { Button } from "@/components/ui/button";
import { useAiCopy } from "@/hooks/use-ai-copy";
import { appendAiCopySuffix } from "@/lib/captain/ai/ai-generated-marking-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type AiCopyButtonProps = {
  text: string;
  label: string;
  successMessage?: string;
  className?: string;
  /**
   * Model text: the copied text ends with "— KI-generiert (Westara)"
   * (`aiShared.copySuffix`, AI Act Art. 50). Off for computed/local text.
   */
  aiGenerated?: boolean;
};

export function AiCopyButton({
  text,
  label,
  successMessage,
  className,
  aiGenerated = false,
}: AiCopyButtonProps) {
  const aiCopy = useAiCopy();
  const { copySuffix } = useAiSharedLabels();
  const [copied, setCopied] = useState(false);
  const resolvedSuccess = successMessage ?? aiCopy.defaultSuccess;

  async function handleCopy() {
    if (!text.trim()) return;
    try {
      await navigator.clipboard.writeText(
        aiGenerated ? appendAiCopySuffix(text, copySuffix) : text,
      );
      setCopied(true);
      toast.success(resolvedSuccess);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(aiCopy.copyFailedTitle, {
        description: aiCopy.copyFailedDescription,
      });
    }
  }

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      className={cn(
        "captain-touch shrink-0 text-muted-foreground hover:text-foreground focus-visible:ring-2 focus-visible:ring-[var(--captain-gold)]/35",
        className,
      )}
      onClick={() => void handleCopy()}
      aria-label={label}
    >
      {copied ? (
        <Check
          className="size-3.5 text-[var(--captain-positive)]"
          aria-hidden
        />
      ) : (
        <Copy className="size-3.5" aria-hidden />
      )}
    </Button>
  );
}
