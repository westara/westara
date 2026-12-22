"use client";

import { Shield } from "lucide-react";

import { useAuthCopy } from "@/hooks/use-auth-copy";
import { cn } from "@/lib/utils";

type GrokPrivacyDisclosureProps = {
  className?: string;
  defaultOpen?: boolean;
};

export function GrokPrivacyDisclosure({
  className,
  defaultOpen = false,
}: GrokPrivacyDisclosureProps) {
  const auth = useAuthCopy();
  const grok = auth.grokPrivacy;

  return (
    <details
      data-testid="grok-privacy-disclosure"
      className={cn(
        "captain-disclosure group rounded-xl border border-border/60 bg-muted/15 text-sm",
        className,
      )}
      open={defaultOpen || undefined}
    >
      <summary className="captain-touch flex cursor-pointer list-none items-start gap-2 px-4 py-3 font-medium text-foreground [&::-webkit-details-marker]:hidden">
        <Shield
          className="mt-0.5 size-4 shrink-0 text-emerald-600/90 dark:text-emerald-400/90"
          aria-hidden
        />
        <span className="min-w-0 flex-1 leading-snug">{grok.title}</span>
        <span className="captain-type-meta shrink-0 pt-0.5 text-muted-foreground group-open:hidden">
          {grok.expand}
        </span>
      </summary>
      <div className="captain-disclosure__panel">
        <div className="space-y-3 border-t border-border/50 px-4 pb-4 pt-3">
          <p className="leading-relaxed text-muted-foreground">
            {grok.summary}
          </p>
          <ul className="space-y-2 text-muted-foreground">
            {grok.bullets.map((line) => (
              <li key={line} className="flex gap-2 leading-relaxed">
                <span className="mt-2 size-1 shrink-0 rounded-full bg-[var(--captain-gold)]" />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <p className="captain-type-meta leading-relaxed text-muted-foreground/80">
            {grok.footnote}
          </p>
        </div>
      </div>
    </details>
  );
}
