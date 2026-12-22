"use client";

import { Cloud, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";

import { Button } from "@/components/ui/button";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useDeployment } from "@/hooks/use-deployment";
import {
  dismissSovereignOfflineExplainer,
  isSovereignOfflineExplainerDismissed,
} from "@/lib/captain/budget/budget-outbox-conflict-shared";

export function SovereignOfflineExplainer() {
  const deployment = useDeployment();
  const copy = useBudgetCopy().offlineExplainer;
  const [dismissed, setDismissed] = useState(() =>
    isSovereignOfflineExplainerDismissed(),
  );
  const visible = deployment.mode === "sovereign" && !dismissed;

  if (!visible) return null;

  function dismiss() {
    dismissSovereignOfflineExplainer();
    setDismissed(true);
  }

  return (
    <div
      className="mx-4 mb-4 rounded-xl border border-[var(--captain-gold)]/30 bg-[var(--captain-gold)]/8 px-4 py-4 motion-safe:animate-in motion-safe:fade-in motion-reduce:animate-none"
      role="note"
    >
      <div className="flex items-start gap-3">
        <Cloud
          className="mt-0.5 size-5 shrink-0 text-[var(--captain-gold)]"
          aria-hidden
        />
        <div className="min-w-0 flex-1 space-y-2">
          <p className="text-sm font-medium text-foreground">{copy.title}</p>
          <p className="text-sm leading-relaxed text-muted-foreground">
            {copy.body}
          </p>
          <Button
            variant="outline"
            size="sm"
            className="captain-touch"
            render={<Link href="/help" />}
            aria-label={copy.helpLink}
          >
            {copy.helpLink}
          </Button>
        </div>
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          className="captain-touch shrink-0"
          onClick={dismiss}
          aria-label={copy.dismissAria}
        >
          <X className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}
