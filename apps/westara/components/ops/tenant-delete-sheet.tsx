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

export function TenantDeleteSheet({
  open,
  onOpenChange,
  householdName,
  ownerEmail,
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  householdName: string;
  ownerEmail: string;
  busy: boolean;
  onConfirm: (input: {
    confirmEmail: string;
    confirmPhrase: string;
    deleteOwnerAccount: boolean;
  }) => void;
}) {
  const [confirmEmail, setConfirmEmail] = useState("");
  const [confirmPhrase, setConfirmPhrase] = useState("");
  const [deleteOwnerAccount, setDeleteOwnerAccount] = useState(true);

  function handleOpenChange(next: boolean) {
    if (!next) {
      setConfirmEmail("");
      setConfirmPhrase("");
      setDeleteOwnerAccount(true);
    }
    onOpenChange(next);
  }

  const canSubmit =
    emailsMatchForTenantDelete(ownerEmail, confirmEmail) &&
    phraseMatchesForTenantDelete(confirmPhrase);

  return (
    <OpsDetailSheet
      open={open}
      onOpenChange={handleOpenChange}
      title="Delete tenant"
      description={
        deleteOwnerAccount
          ? "Permanent. Household billing is archived and any active Stripe subscription is cancelled. The owner account and all of their fleet, logbook, and budget data are removed."
          : "Permanent. Removes the household, members, and billing (archived). The owner account keeps fleet, logbook, and budget — uncheck only when you want to keep the login."
      }
      size="md"
      footer={
        <OpsSheetActions
          onCancel={() => handleOpenChange(false)}
          confirmLabel={
            deleteOwnerAccount
              ? "Delete household + owner"
              : "Delete household only"
          }
          confirmVariant="destructive"
          confirmDisabled={!canSubmit}
          busy={busy}
          onConfirm={() =>
            onConfirm({
              confirmEmail,
              confirmPhrase,
              deleteOwnerAccount,
            })
          }
        />
      }
    >
      <OpsSheetSummary>
        <OpsSheetMetaList>
          <OpsSheetMetaItem label="Household">
            <span className="font-medium">{householdName}</span>
          </OpsSheetMetaItem>
          <OpsSheetMetaItem label="Owner">{ownerEmail}</OpsSheetMetaItem>
        </OpsSheetMetaList>
      </OpsSheetSummary>

      <div className="mt-4 space-y-4">
        <p className="text-xs text-[var(--ops-muted)]">
          Type the owner email and the word{" "}
          <span className="font-mono font-medium text-[var(--ops-fg)]">
            {OPS_TENANT_DELETE_CONFIRM_PHRASE}
          </span>{" "}
          to confirm. This action is audited.
        </p>

        <div className="space-y-2">
          <label
            className="text-xs font-medium text-[var(--ops-muted)]"
            htmlFor="ops-tenant-delete-email"
          >
            Owner email
          </label>
          <Input
            id="ops-tenant-delete-email"
            value={confirmEmail}
            onChange={(e) => setConfirmEmail(e.target.value)}
            placeholder={ownerEmail}
            autoComplete="off"
            disabled={busy}
            className="h-10 font-mono text-sm"
          />
        </div>

        <div className="space-y-2">
          <label
            className="text-xs font-medium text-[var(--ops-muted)]"
            htmlFor="ops-tenant-delete-phrase"
          >
            Type {OPS_TENANT_DELETE_CONFIRM_PHRASE} to confirm
          </label>
          <Input
            id="ops-tenant-delete-phrase"
            value={confirmPhrase}
            onChange={(e) => setConfirmPhrase(e.target.value)}
            placeholder={OPS_TENANT_DELETE_CONFIRM_PHRASE}
            autoComplete="off"
            disabled={busy}
            className="h-10 font-mono text-sm"
          />
        </div>

        <label className="flex items-start gap-2.5 rounded-md border border-[var(--ops-border)] px-3 py-2.5 text-sm">
          <input
            type="checkbox"
            className="mt-0.5 size-4 accent-[var(--ops-destructive)]"
            checked={deleteOwnerAccount}
            disabled={busy}
            onChange={(e) => setDeleteOwnerAccount(e.target.checked)}
          />
          <span>
            <span className="font-medium text-[var(--ops-fg)]">
              Also delete owner account
            </span>
            <span className="mt-0.5 block text-xs text-[var(--ops-muted)]">
              Required for a full clean slate (re-register with the same email)
              and to wipe fleet, logbook, and budget. Blocked if the owner is
              staff or owns other households.
            </span>
          </span>
        </label>
      </div>
    </OpsDetailSheet>
  );
}
