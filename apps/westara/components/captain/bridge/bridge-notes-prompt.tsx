"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";

import { NotesConsentCheckbox } from "@/components/captain/notes-consent-checkbox";
import { useDeployment } from "@/hooks/use-deployment";
import { useProfileNotesPromptCopy } from "@/hooks/use-profile-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { NOTES_CHECKBOX_TEXT_KEY } from "@/lib/captain/comms/email-notes-checkbox-shared";
import type { EmailNotesConsentSnapshot } from "@/lib/captain/comms/email-notes-consent-shared";
import { shouldShowNotesPrompt } from "@/lib/captain/comms/email-notes-consent-shared";
import { cn } from "@/lib/utils";

const QUERY_KEY = ["settings-email-notes"] as const;

type BridgeNotesPromptProps = {
  visible: boolean;
  className?: string;
};

export function BridgeNotesPrompt({
  visible: visibleProp,
  className,
}: BridgeNotesPromptProps) {
  // Self-hosted servers send no email, so there is nothing to opt in to.
  const selfHosted = useDeployment().mode === "sovereign";
  const visible = visibleProp && !selfHosted;
  const copy = useProfileNotesPromptCopy();
  const queryClient = useQueryClient();
  const [ticked, setTicked] = useState(false);

  const { data } = useQuery({
    queryKey: QUERY_KEY,
    queryFn: () =>
      captainFetchJson<{ notesConsent: EmailNotesConsentSnapshot }>(
        "/api/settings/email-notes",
      ),
    enabled: visible,
    staleTime: 60_000,
  });

  const mutation = useMutation({
    mutationFn: async (body: {
      enabled?: boolean;
      dismissPrompt?: boolean;
      notesConsentTextKey?: string;
    }) =>
      captainFetchJson<{ notesConsent: EmailNotesConsentSnapshot }>(
        "/api/settings/email-notes",
        { method: "PATCH", body: JSON.stringify(body) },
      ),
    onSuccess: (next) => {
      queryClient.setQueryData(QUERY_KEY, next);
    },
  });

  if (!visible) return null;

  const snapshot = data?.notesConsent;
  if (
    !snapshot ||
    !shouldShowNotesPrompt(snapshot.status, snapshot.promptDismissed)
  ) {
    return null;
  }

  return (
    <section
      className={cn(
        "bridge-signal-panel bridge-signal-panel--flush",
        className,
      )}
      aria-label={copy.aria}
    >
      <NotesConsentCheckbox
        id="onboarding-notes-consent"
        checked={ticked}
        disabled={mutation.isPending}
        onCheckedChange={(next) => {
          if (!next || mutation.isPending) return;
          setTicked(true);
          mutation.mutate({
            enabled: true,
            notesConsentTextKey: NOTES_CHECKBOX_TEXT_KEY,
          });
        }}
      />
      <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
        <button
          type="button"
          className="captain-touch captain-focus-ring captain-type-meta rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          disabled={mutation.isPending}
          onClick={() => mutation.mutate({ dismissPrompt: true })}
        >
          {copy.notNow}
        </button>
      </div>
    </section>
  );
}
