"use client";

import { useState } from "react";
import {
  OpsDetailSheet,
  OpsSheetActions,
  OpsSheetMetaItem,
  OpsSheetMetaList,
  OpsSheetSummary,
} from "@/components/ops/ops-detail-sheet";
import { Input } from "@/components/ui/input";
import {
  emailsMatchForTenantDelete,
  OPS_TENANT_DELETE_CONFIRM_PHRASE,
  phraseMatchesForTenantDelete,
} from "@/lib/ops/tenant-delete-shared";
import type { OpsOrphanOwnerSummary } from "@/lib/ops/tenant-search-shared";

export function OrphanOwnerDeleteSheet({
  open,
  onOpenChange,
  owner,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  owner: OpsOrphanOwnerSummary | null;
  busy: boolean;
  onConfirm: (input: { confirmEmail: string; confirmPhrase: string }) => void;
}) {
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirmPhrase, setConfirmPhrase] = useState("");

  function handleOpenChange(next: boolean) {
    if (!next) {
      setConfirmEmail("");
      setConfirmPhrase("");
    }
    onOpenChange(next);
  }

  if (!owner) return null;

  const canSubmit =
    emailsMatchForTenantDelete(owner.email, confirmEmail) &&
    phraseMatchesForTenantDelete(confirmPhrase);

  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="Delete owner account"
      description="This tenant has no owned household. Permanent account wipe for testing clean slate. Audited."
      size="md"
      footer={
        <OpsSheetActions
          onCancel={() => handleOpenChange(false)}
          confirmLabel="Delete owner account"
          confirmVariant="destructive"
          confirmDisabled={!canSubmit}
          busy={busy}
          onConfirm={() => onConfirm({ confirmEmail, confirmPhrase })}
        />
      }
    >
      <OpsSheetSummary>
        <OpsSheetMetaList>
          <OpsSheetMetaItem label="Email">{owner.email}</OpsSheetMetaItem>
          <OpsSheetMetaItem label="User ID">
            <span className="font-mono text-xs">{owner.userId}</span>
          </OpsSheetMetaItem>
        </OpsSheetMetaList>
      </OpsSheetSummary>

      <div className="mt-4 space-y-4">
        <div className="space-y-2">
          <label
            className="text-xs font-medium text-[var(--ops-muted)]"
            htmlFor="ops-orphan-delete-email"
          >
            Owner email
          </label>
          <Input
            id="ops-orphan-delete-email"
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            placeholder={owner.email}
            autoComplete="off"
            disabled={busy}
            className="h-10 font-mono text-sm"
          />
        </div>
        <div className="space-y-2">
          <label
            className="text-xs font-medium text-[var(--ops-muted)]"
            htmlFor="ops-orphan-delete-phrase"
          >
            Type {OPS_TENANT_DELETE_CONFIRM_PHRASE} to confirm
          </label>
          <Input
            id="ops-orphan-delete-phrase"
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder={OPS_TENANT_DELETE_CONFIRM_PHRASE}
            autoComplete="off"
            disabled={busy}
            className="h-10 font-mono text-sm"
          />
        </div>
      </div>
    </OpsDetailSheet>
  );
}
