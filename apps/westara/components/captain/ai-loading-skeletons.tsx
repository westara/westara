"use client";

import { useTranslations } from "next-intl";
import { Skeleton } from "@/components/ui/skeleton";

function AiInsightCardSkeleton() {
  return (
    <div
      className="ai-insight-card ai-insight-card--neutral space-y-2.5"
      aria-hidden
    >
      <Skeleton className="h-4 w-2/5" />
      <Skeleton className="h-3 w-full" />
      <Skeleton className="h-3 w-[92%]" />
      <div className="flex gap-2 pt-1">
        <Skeleton className="h-8 w-24 rounded-md" />
        <Skeleton className="h-8 w-28 rounded-md" />
      </div>
    </div>
  );
}

export function AiInsightsSkeleton() {
  const t = useTranslations("common.loading");
  const label = t("insights");

  return (
    <div
      className="ai-insights-skeleton space-y-4"
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={label}
    >
      <div className="rounded-xl border border-border/50 bg-muted/20 px-4 py-3 space-y-2">
        <Skeleton className="h-2.5 w-16" />
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-[88%]" />
        <Skeleton className="h-2.5 w-32" />
      </div>
      {(["one", "two", "three"] as const).map((id) => (
        <AiInsightCardSkeleton key={id} />
      ))}
      <p className="sr-only">{label}</p>
    </div>
  );
}

export function AiAssistantReplySkeleton() {
  const t = useTranslations("common.loading");
  const label = t("grokThinking");

  return (
    <div
      className="flex justify-start"
      role="status"
      aria-busy="true"
      aria-label={label}
    >
      <div className="max-w-[90%] min-w-0 space-y-2 rounded-xl border border-border/60 bg-muted/30 px-3 py-2">
        <Skeleton className="h-2.5 w-10" />
        <Skeleton className="h-3 w-full" />
        <Skeleton className="h-3 w-[94%]" />
        <Skeleton className="h-3 w-[78%]" />
      </div>
      <p className="sr-only">{label}</p>
    </div>
  );
}
