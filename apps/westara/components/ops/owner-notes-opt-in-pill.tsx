"use client";

import { StatusPill } from "@/components/ops/status-pill";
import { ownerNotesOptInPresentation } from "@/components/ops/tenant-search-ui-shared";
import type { EmailNotesOpsDisplayState } from "@/lib/captain/comms/email-notes-consent-shared";

export function OwnerNotesOptInPill({
  state,
}: {
  state: EmailNotesOpsDisplayState;
}) {
  const notes = ownerNotesOptInPresentation(state);
  if (notes.tone === "ok") {
    // Consent recorded. Not a health check, so the pill stays grey.
    return <StatusPill status="idle" label={notes.label} />;
  }
  if (notes.tone === "warn") {
    return <StatusPill status="pending" label={notes.label} />;
  }
  if (notes.tone === "neutral") {
    return <StatusPill status="dismissed" label={notes.label} />;
  }
  return <StatusPill status="unknown" label="Not asked" />;
}
