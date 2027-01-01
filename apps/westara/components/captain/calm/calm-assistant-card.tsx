"use client";

import { Plug, X } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useCallback, useSyncExternalStore } from "react";

import { Button } from "@/components/ui/button";
import {
  readCalmAssistantChoice,
  saveCalmAssistantChoice,
  subscribeCalmAssistantChoice,
} from "@/lib/onboarding/calm-assistant-choice-client";

/**
 * One reminder to connect an AI client, shown only to someone who chose their
 * own client on the first screens. The page renders it only while the
 * connector is on; any other answer means no card.
 */
export function CalmAssistantCard({ userId }: { userId: string }) {
  const t = useTranslations("calmOnboarding.assistantCard");
  const choice = useSyncExternalStore(
    subscribeCalmAssistantChoice,
    useCallback(() => readCalmAssistantChoice(userId), [userId]),
    () => null,
  );
  if (choice !== "mcp") return null;

  return (
    <section
      aria-labelledby="calm-assistant-card-title"
      className="flex items-start gap-3 rounded-xl border border-border/80 bg-card py-3 pr-1.5 pl-4"
      data-testid="calm-assistant-card"
    >
      <Plug
        className="mt-2 size-6 shrink-0 text-foreground"
        strokeWidth={1.5}
        aria-hidden
      />
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-4 gap-y-3">
        <div className="min-w-[14rem] flex-1">
          <h2
            id="calm-assistant-card-title"
            className="text-sm font-semibold leading-snug text-card-foreground"
          >
            {t("title")}
          </h2>
          <p className="mt-0.5 text-sm leading-snug text-muted-foreground">
            {t("body")}
          </p>
        </div>
        <Button
          variant="outline"
          className="captain-touch h-10"
          render={<Link href="/settings/connected-apps" />}
          data-testid="calm-assistant-card-connect"
        >
          {t("cta")}
        </Button>
      </div>
      <button
        type="button"
        className="captain-touch captain-focus-ring inline-flex size-10 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:text-foreground"
        aria-label={t("dismiss")}
        onClick={() => saveCalmAssistantChoice(userId, null)}
        data-testid="calm-assistant-card-dismiss"
      >
        <X className="size-4" aria-hidden />
      </button>
    </section>
  );
}
