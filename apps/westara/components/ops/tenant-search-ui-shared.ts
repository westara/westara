"use client";

import type { EmailNotesOpsDisplayState } from "@/lib/captain/comms/email-notes-consent-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";
import { PLAN_CATALOG } from "@/lib/entitlements/plans-shared";

export function planLabel(planId: string): string {
  const plan = PLAN_CATALOG[planId as PlanId];
  return plan?.label ?? planId;
}

export type ArchivedTenantDetailTab = "overview" | "billing" | "payments";

export type OwnerNotesOptInTone = "ok" | "warn" | "neutral" | "empty";

const OWNER_NOTES_OPT_IN: Record<
  EmailNotesOpsDisplayState,
  { label: string; tone: OwnerNotesOptInTone }
> = {
  confirmed: { label: "Confirmed", tone: "ok" },
  pending: { label: "Pending", tone: "warn" },
  withdrawn: { label: "Withdrawn", tone: "warn" },
  dismissed: { label: "Not now", tone: "neutral" },
  neverAsked: { label: "—", tone: "empty" },
};

/** Ops EN-first labels for the owner notes opt-in column. */
export function ownerNotesOptInPresentation(state: EmailNotesOpsDisplayState): {
  label: string;
  tone: OwnerNotesOptInTone;
} {
  return OWNER_NOTES_OPT_IN[state] ?? OWNER_NOTES_OPT_IN.neverAsked;
}

/** Skip row-open when the click started on Stripe (or any other control). */
export function opsTableRowShouldOpen(event: {
  target: EventTarget | null;
}): boolean {
  return !(
    event.target instanceof Element && event.target.closest("a, button")
  );
}
