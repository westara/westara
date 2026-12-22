"use client";

/**
 * Quiet AIS trust strip — whisper + collapsed “Is this safe?” + Help link.
 * SaaS live-connect only. Do not render when the adapter is off (Sovereign).
 */

import { aispLegalNamesForProviders } from "@captain/marketing-shared";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useLocale } from "next-intl";
import { useState } from "react";
import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { BANK_AIS_SAFETY_HELP_HREF } from "@/lib/captain/bank-ais/bank-ais-ui-shared";
import { cn } from "@/lib/utils";

type BankAisSafetyDisclosureProps = {
  defaultOpen?: boolean;
  /** Hide the always-on whisper (sheet header already shows it). */
  showWhisper?: boolean;
  /** AISP ids for this consent (picker row or live adapters). Empty → both. */
  providers?: readonly string[] | null;
  className?: string;
};

export function BankAisSafetyDisclosure({
  defaultOpen = false,
  showWhisper = true,
  providers,
  className,
}: BankAisSafetyDisclosureProps) {
  const copy = useBankAisCopy();
  const locale = useLocale();
  const aisp = aispLegalNamesForProviders(providers ?? [], locale);
  const [userOpen, setUserOpen] = useState<boolean | null>(null);
  const open = userOpen ?? defaultOpen;

  return (
    <div className={cn("space-y-1.5", className)} data-testid="bank-ais-safety">
      {showWhisper ? (
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {copy.connectSafetyWhisper}
        </p>
      ) : null}
      <details
        className="group"
        open={open}
        onToggle={(event) => {
          setUserOpen(event.currentTarget.open);
        }}
      >
        <summary
          className={cn(
            "captain-focus-ring relative inline-flex cursor-pointer list-none items-center gap-1 rounded-md",
            "text-sm font-medium text-[var(--captain-gold-dim)] underline-offset-2",
            "transition-colors duration-captain-whisper ease-captain-calm",
            "hover:text-[var(--captain-gold)] hover:underline",
            "[&::-webkit-details-marker]:hidden",
          )}
        >
          <span
            className="absolute -inset-y-2 -inset-x-1.5 min-h-11"
            aria-hidden
          />
          <span className="relative">{copy.safetyTitle}</span>
          <ChevronDown
            className="relative size-3.5 shrink-0 transition-transform duration-200 ease-out group-open:rotate-180 motion-reduce:transition-none"
            aria-hidden
          />
        </summary>
        <div className="space-y-2 pb-1">
          <ul className="space-y-2">
            {copy.safetyLines(aisp).map((line) => (
              <li
                key={line}
                className="flex gap-2 captain-type-meta leading-relaxed text-muted-foreground"
              >
                <span
                  className="mt-2 size-1 shrink-0 rounded-full bg-[var(--captain-gold)]"
                  aria-hidden
                />
                <span>{line}</span>
              </li>
            ))}
          </ul>
          <Link
            href={BANK_AIS_SAFETY_HELP_HREF}
            className="captain-touch captain-focus-ring inline-flex min-h-11 items-center captain-type-meta text-[var(--captain-gold-dim)] underline-offset-2 hover:text-foreground hover:underline"
          >
            {copy.safetyHelpLink}
          </Link>
        </div>
      </details>
    </div>
  );
}
