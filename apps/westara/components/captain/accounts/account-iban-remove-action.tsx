"use client";

import { useState } from "react";
import { CaptainConfirmDialog } from "@/components/captain/captain-confirm-dialog";
import { Button } from "@/components/ui/button";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { LOGBOOK_FORM_BTN_OUTLINE } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

/**
 * "Remove IBAN" under the IBAN field in Konto bearbeiten. The parent renders
 * it only for a manual account with a stored full IBAN
 * (`accountOffersFullIbanRemoval`). Clears the full IBAN, keeps last4.
 * The IBAN itself is never shown or sent from here.
 */
export function AccountIbanRemoveAction({
  accountId,
  disabled,
  describedById,
  onUpdated,
}: {
  accountId: string;
  disabled: boolean;
  describedById: string;
  onUpdated: (account: AccountSettingsRow) => void;
}) {
  const copy = useAccountsCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Hides the action at once, even when the parent only reloads.
  const [removed, setRemoved] = useState(false);

  async function handleConfirm() {
    await withBusy(setBusy, async () => {
      try {
        const data = await captainFetchJson<{ account?: AccountSettingsRow }>(
          withHouseholdPersonQuery(`/api/settings/accounts/${accountId}`),
          {
            method: "PATCH",
            body: JSON.stringify({ removeFullIban: true }),
          },
        );
        setOpen(false);
        setRemoved(true);
        if (data.account) onUpdated(data.account);
        toast.success(copy.form.toast.ibanRemoved);
      } catch (err) {
        toastCaptainError(copy.form.toast.couldNotSave, err, {
          fallbackMessage: copy.form.toast.unknownError,
        });
      }
    });
  }

  if (removed) return null;

  return (
    <>
      <Button
        type="button"
        variant="outline"
        size="sm"
        className={cn(
          LOGBOOK_FORM_BTN_OUTLINE,
          "captain-touch min-h-11 sm:min-h-9",
        )}
        disabled={disabled || busy}
        aria-describedby={describedById}
        data-testid="account-iban-remove"
        onClick={() => setOpen(true)}
      >
        {copy.form.fields.ibanRemove}
      </Button>
      <CaptainConfirmDialog
        open={open}
        onOpenChange={setOpen}
        title={copy.form.ibanRemove.title}
        description={copy.form.ibanRemove.body}
        cancelLabel={copy.form.delete.cancel}
        variant="destructive"
        loading={busy}
        confirmTestId="account-iban-remove-confirm"
        onConfirm={() => void handleConfirm()}
      />
    </>
  );
}
