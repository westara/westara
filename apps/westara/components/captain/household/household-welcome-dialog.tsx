"use client";

import Link from "next/link";
import { useState } from "react";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useHouseholdCopy } from "@/hooks/use-household-copy";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import { CAPTAIN_DIALOG_ACTION_CLASS } from "@/lib/captain/core/ui-classes-shared";
import {
  type HouseholdChromeSnapshot,
  householdWelcomeDialogOpen,
} from "@/lib/household/household-chrome-shared";
import { cn } from "@/lib/utils";

type HouseholdWelcomeDialogProps = {
  chrome: HouseholdChromeSnapshot;
};

export function HouseholdWelcomeDialog({
  chrome,
}: HouseholdWelcomeDialogProps) {
  const h = useHouseholdCopy();
  const [closedHouseholdId, setClosedHouseholdId] = useState<string | null>(
    null,
  );
  const [busy, setBusy] = useState(false);
  const open = householdWelcomeDialogOpen({
    showWelcome: chrome.showWelcome,
    householdId: chrome.householdId,
    closedHouseholdId,
  });

  async function dismiss() {
    if (busy) return;
    setBusy(true);
    try {
      await captainFetchJson("/api/settings/household/welcome-dismiss", {
        method: "POST",
        body: JSON.stringify({ householdId: chrome.householdId }),
      });
    } catch {
      // Close anyway so a failed dismiss does not trap the dialog.
    } finally {
      setClosedHouseholdId(chrome.householdId);
      setBusy(false);
    }
  }

  if (!chrome.showWelcome) return null;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (!next) void dismiss();
      }}
    >
      <AlertDialogContent data-testid="household-welcome-dialog">
        <AlertDialogHeader>
          <AlertDialogTitle>
            {h.chrome.welcomeTitle(chrome.householdName)}
          </AlertDialogTitle>
          <AlertDialogDescription>
            {h.chrome.welcomeBody(h.roleLabel(chrome.actorRole))}
            {chrome.actorRole === "viewer"
              ? ` ${h.chrome.welcomeReadOnly}`
              : ""}
          </AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter className="captain-decision-row--stack">
          <AlertDialogAction
            type="button"
            className={cn(
              CAPTAIN_DIALOG_ACTION_CLASS,
              "captain-bg-gold captain-bg-gold-hover captain-text-on-gold",
            )}
            disabled={busy}
            aria-busy={busy}
            data-testid="household-welcome-continue"
            onClick={(event) => {
              event.preventDefault();
              void dismiss();
            }}
          >
            {h.chrome.welcomeContinue}
          </AlertDialogAction>
          <Link
            href="/settings/household"
            className="captain-type-meta captain-focus-ring inline-flex min-h-11 items-center justify-center rounded-sm text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
            data-testid="household-welcome-settings"
            onClick={() => void dismiss()}
          >
            {h.chrome.welcomeManage}
          </Link>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
