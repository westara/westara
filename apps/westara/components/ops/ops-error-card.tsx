"use client";

import { RefreshCw } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { cn } from "@/lib/utils";

type OpsErrorCardProps = {
  title: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
};

export function OpsErrorCard({
  title,
  message,
  onRetry,
  retrying,
}: OpsErrorCardProps) {
  return (
    <Card className="border-[var(--ops-destructive)]/30 bg-[var(--ops-panel)]">
      <CardContent className="flex flex-wrap items-center justify-between gap-3 pt-6">
        <div className="min-w-0 space-y-1">
          <p className="text-sm font-medium text-[var(--ops-destructive)]">
            {title}
          </p>
          <p className="text-sm text-[var(--ops-muted)]">{message}</p>
        </div>
        {onRetry ? (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            disabled={retrying}
            onClick={onRetry}
          >
            <RefreshCw
              className={cn("size-3.5", retrying && "ops-spin")}
              aria-hidden
            />
            Try again
          </Button>
        ) : null}
      </CardContent>
    </Card>
  );
}
