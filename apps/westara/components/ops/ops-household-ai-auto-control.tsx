"use client";

import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  HOUSEHOLD_AI_AUTO_OPS_COPY,
  type HouseholdAiAutoState,
} from "@/lib/ops/household-ai-auto-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";

export function OpsHouseholdAiAutoControl({
  householdId,
  state,
}: {
  householdId: string;
  state: HouseholdAiAutoState;
}) {
  const queryClient = useQueryClient();
  const copy = HOUSEHOLD_AI_AUTO_OPS_COPY;
  const [enabled, setEnabled] = useState(state.aiAutoDisabled);
  const [reason, setReason] = useState("");

  const save = useMutation({
    mutationFn: async () => {
      return captainFetchJson<{ message?: string }>(
        `/api/ops/tenants/${householdId}/ai-auto`,
        {
          method: "POST",
          body: JSON.stringify({
            aiAutoDisabled: enabled,
            reason: reason.trim(),
          }),
        },
      );
    },
    onSuccess: (body) => {
      toast.success(body?.message ?? copy.en.save);
      setReason("");
      void queryClient.invalidateQueries({
        queryKey: ["ops-tenant-detail", householdId],
      });
    },
    onError: (err: Error) => toast.error(err.message),
  });

  const dirty = enabled !== state.aiAutoDisabled;
  const canSave = dirty && reason.trim().length > 0 && !save.isPending;

  return (
    <div className="mt-6 space-y-3 rounded-md border border-[var(--ops-border)] px-3 py-3">
      <label className="flex items-start gap-2 text-sm">
        <input
          type="checkbox"
          className="mt-1"
          checked={enabled}
          disabled={save.isPending}
          onChange={(event) => setEnabled(event.target.checked)}
        />
        <span>
          <span className="font-medium">{copy.de.label}</span>
          <span className="mt-0.5 block text-xs text-[var(--ops-muted)]">
            {copy.en.label}
          </span>
        </span>
      </label>
      <p className="text-xs text-[var(--ops-muted)]">{copy.de.hint}</p>
      <p className="text-xs text-[var(--ops-muted)]">{copy.en.hint}</p>
      {state.aiAutoDisabledReason ? (
        <p className="text-xs text-[var(--ops-fg)]">
          {state.aiAutoDisabledReason}
          {state.aiAutoDisabledAt
            ? ` · ${formatOpsWhen(state.aiAutoDisabledAt)}`
            : ""}
        </p>
      ) : null}
      <label className="block space-y-1 text-sm" htmlFor="ops-ai-auto-reason">
        <span className="text-xs font-medium uppercase tracking-wide text-[var(--ops-muted)]">
          {copy.de.reason} · {copy.en.reason}
        </span>
        <textarea
          id="ops-ai-auto-reason"
          rows={3}
          required
          value={reason}
          disabled={save.isPending}
          onChange={(event) => setReason(event.target.value)}
          className="captain-input captain-focus-ring min-h-20 w-full resize-y text-sm"
        />
      </label>
      <Button
        type="button"
        size="sm"
        disabled={!canSave}
        onClick={() => save.mutate()}
      >
        {copy.de.save} · {copy.en.save}
      </Button>
    </div>
  );
}
