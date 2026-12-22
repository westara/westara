"use client";

import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { runBankAisHolenSync } from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import type { NoticeDraft } from "@/lib/captain/notices/notices-shared";

export async function runBankNoticeAction(
  draft: NoticeDraft,
  returnTo: "accounts" | "integrations",
): Promise<void> {
  if (draft.id.startsWith("fixture.")) return;
  if (draft.copyKey === "reauth" && draft.connectionId) {
    const data = await captainFetchJson<{ link?: string | null }>(
      `/api/bank-ais/connections/${encodeURIComponent(draft.connectionId)}/reauth`,
      {
        method: "POST",
        body: JSON.stringify({ returnTo }),
      },
    );
    if (data.link) window.location.assign(data.link);
    return;
  }
  if (draft.copyKey === "sync" && draft.connectionId) {
    const run = await runBankAisHolenSync({
      connectionIds: draft.connectionIds ?? [draft.connectionId],
      collectActualsIds: false,
    });
    if (run.failedCount > 0) {
      if (run.lastError instanceof Error) throw run.lastError;
      throw new Error(
        typeof run.lastError === "string" && run.lastError
          ? run.lastError
          : "sync",
      );
    }
  }
}
