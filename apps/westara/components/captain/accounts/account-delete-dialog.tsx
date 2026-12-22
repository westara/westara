"use client";

import { useId, useMemo, useState } from "react";

import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import {
  accountDeleteReassignCandidates,
  accountLinkedInventoryFromSettings,
  accountLinkedInventoryHasBookings,
  accountSettingsLooksEmpty,
} from "@/lib/captain/accounts/accounts-linked-inventory-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { cn } from "@/lib/utils";

type DeleteDisposition = "wipe" | "reassign";

type AccountDeleteDialogProps = {
  open: boolean;
  account: AccountSettingsRow | null;
  existingAccounts?: readonly AccountSettingsRow[];
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: (input: {
    deleteLinked: boolean;
    reassignToAccountId?: string;
  }) => void;
};

function inventoryItems(
  account: AccountSettingsRow,
  copy: ReturnType<typeof useAccountsCopy>,
): string[] {
  const inventory = accountLinkedInventoryFromSettings(account);
  const items: string[] = [];
  if (inventory.activity > 0) {
    items.push(copy.form.delete.itemActivity(inventory.activity));
  }
  if (inventory.actuals > 0) {
    items.push(copy.form.delete.itemActuals(inventory.actuals));
  }
  if (inventory.holdings > 0) {
    items.push(copy.form.delete.itemHoldings(inventory.holdings));
  }
  if (inventory.statements > 0) {
    items.push(copy.form.delete.itemStatements(inventory.statements));
  }
  if (inventory.bankLink) items.push(copy.form.delete.itemBankLink);
  if (inventory.watchOnly) items.push(copy.form.delete.itemWatchOnly);
  return items;
}

export function AccountDeleteDialog({
  open,
  account,
  existingAccounts = [],
  saving,
  onOpenChange,
  onConfirm,
}: AccountDeleteDialogProps) {
  const copy = useAccountsCopy();
  const formId = useId();
  const looksEmpty = account ? accountSettingsLooksEmpty(account) : true;
  const inventory = account
    ? accountLinkedInventoryFromSettings(account)
    : null;
  const canReassign = Boolean(
    inventory && accountLinkedInventoryHasBookings(inventory),
  );
  const candidates = useMemo(
    () =>
      account && canReassign
        ? accountDeleteReassignCandidates(account, existingAccounts)
        : [],
    [account, canReassign, existingAccounts],
  );
  const [disposition, setDisposition] = useState<DeleteDisposition | null>(
    null,
  );
  const [reassignToAccountId, setReassignToAccountId] = useState("");

  const reassignReady =
    disposition === "reassign" && reassignToAccountId.trim().length > 0;
  const confirmDisabled =
    !looksEmpty && disposition !== "wipe" && !reassignReady;
  const confirmLabel = looksEmpty
    ? copy.form.delete.confirm
    : disposition === "reassign"
      ? copy.form.delete.confirmReassign
      : copy.form.delete.confirmLinked;

  const items = account ? inventoryItems(account, copy) : [];
  const radioName = `${formId}-disposition`;
  const selectId = `${formId}-reassign`;

  return (
    <CaptainConfirmDialog
      open={open}
      onOpenChange={onOpenChange}
      size={looksEmpty ? "default" : "lg"}
      title={
        looksEmpty
          ? copy.form.delete.title
          : copy.form.delete.titleLinked(account?.name ?? "")
      }
      description={
        looksEmpty ? (
          copy.form.delete.description
        ) : (
          <div className="space-y-2.5 text-left">
            <p>{copy.form.delete.leadLinked}</p>
            {items.length > 0 ? (
              <ul className="space-y-1">
                {items.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            ) : null}
            <fieldset className="space-y-1.5">
              <legend className="sr-only">{copy.form.delete.leadLinked}</legend>
              <label className="captain-touch captain-focus-ring flex min-h-11 cursor-pointer items-start gap-3 rounded-md py-2 text-foreground">
                <input
                  type="radio"
                  name={radioName}
                  data-testid="account-delete-wipe"
                  checked={disposition === "wipe"}
                  onChange={() => setDisposition("wipe")}
                  className="mt-1 size-4 shrink-0 accent-[var(--captain-gold)]"
                />
                <span className="min-w-0 text-pretty">
                  {copy.form.delete.alsoDelete}
                </span>
              </label>
              {canReassign ? (
                <label
                  className={cn(
                    "captain-touch captain-focus-ring flex min-h-11 cursor-pointer items-start gap-3 rounded-md py-2 text-foreground",
                    candidates.length === 0 && "opacity-80",
                  )}
                >
                  <input
                    type="radio"
                    name={radioName}
                    data-testid="account-delete-reassign"
                    checked={disposition === "reassign"}
                    disabled={candidates.length === 0}
                    onChange={() => setDisposition("reassign")}
                    className="mt-1 size-4 shrink-0 accent-[var(--captain-gold)]"
                  />
                  <span className="min-w-0 space-y-2 text-pretty">
                    <span className="block">{copy.form.delete.reassign}</span>
                    {candidates.length === 0 ? (
                      <span className="block captain-type-meta text-muted-foreground">
                        {copy.form.delete.reassignEmpty}
                      </span>
                    ) : null}
                  </span>
                </label>
              ) : null}
            </fieldset>
            {canReassign &&
            disposition === "reassign" &&
            candidates.length > 0 ? (
              <div className="space-y-1.5 pl-7">
                <label htmlFor={selectId} className="captain-field-label">
                  {copy.form.delete.reassignLabel}
                </label>
                <select
                  id={selectId}
                  data-testid="account-delete-reassign-select"
                  value={reassignToAccountId}
                  disabled={saving}
                  onChange={(event) =>
                    setReassignToAccountId(event.target.value)
                  }
                  className="captain-select captain-touch h-11 min-h-11 w-full min-w-0 text-base sm:h-10 sm:min-h-10 sm:text-sm"
                >
                  <option value="">
                    {copy.form.delete.reassignPlaceholder}
                  </option>
                  {candidates.map((row) => {
                    const typeLabel = copy.accountTypeListLabel(
                      row.accountType,
                    );
                    const owner = row.ownerLabel?.trim();
                    const meta = [typeLabel, owner].filter(Boolean).join(" · ");
                    return (
                      <option key={row.id} value={row.id}>
                        {meta ? `${row.name} — ${meta}` : row.name}
                      </option>
                    );
                  })}
                </select>
              </div>
            ) : null}
          </div>
        )
      }
      confirmLabel={confirmLabel}
      cancelLabel={copy.form.delete.cancel}
      confirmDisabled={confirmDisabled}
      confirmTestId="account-delete-confirm"
      variant={disposition === "reassign" ? "default" : "destructive"}
      loading={saving}
      onConfirm={() => {
        if (looksEmpty) {
          onConfirm({ deleteLinked: false });
          return;
        }
        if (disposition === "reassign") {
          const targetId = reassignToAccountId.trim();
          if (!targetId) return;
          onConfirm({ deleteLinked: false, reassignToAccountId: targetId });
          return;
        }
        if (disposition !== "wipe") return;
        onConfirm({ deleteLinked: true });
      }}
    />
  );
}
