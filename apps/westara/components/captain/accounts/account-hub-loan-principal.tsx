"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";

import { AccountFormLoanPrincipalFields } from "@/components/captain/accounts/account-form-illiquid-fields";
import { accountToFormValues } from "@/components/captain/accounts/account-form-values-shared";
import { Button } from "@/components/ui/button";
import { useAccountsCopy } from "@/hooks/use-accounts-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  loanOriginalPrincipalDraftChanged,
  loanOriginalPrincipalPatch,
  manualLoanPrincipalDraftChanged,
  manualLoanPrincipalPatch,
} from "@/lib/captain/accounts/account-hub-actions-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { isoDateToday } from "@/lib/captain/core/date-picker-calendar-shared";
import { LOGBOOK_FORM_BTN_OUTLINE } from "@/lib/captain/reports/logbook-form-ui-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

/**
 * Type Restschuld on a manual Kredit. The list shows that number as a
 * negative Wert. Connected loans stay on the bank closing.
 */
export function AccountHubLoanPrincipal({
  account,
  portfolioBase,
  onSaved,
}: {
  account: AccountSettingsRow;
  portfolioBase: string;
  onSaved: (account: AccountSettingsRow) => void;
}) {
  const copy = useAccountsCopy();
  const { toastCaptainError } = useCaptainErrorToast();
  const formId = useId();
  const seeded = accountToFormValues(account, portfolioBase);
  const [amount, setAmount] = useState(seeded.remainingPrincipal);
  const [asOf, setAsOf] = useState(
    seeded.remainingPrincipalAsOf.trim() || isoDateToday(),
  );
  const [original, setOriginal] = useState(seeded.originalPrincipal);
  const [saving, setSaving] = useState(false);
  const today = isoDateToday();
  const principalChanged = manualLoanPrincipalDraftChanged({
    amountText: amount,
    asOf,
    today,
    storedAmount: account.remainingPrincipal,
    storedAsOf: account.remainingPrincipalAsOf,
  });
  const originalChanged = loanOriginalPrincipalDraftChanged({
    amountText: original,
    stored: account.originalPrincipal,
  });
  const changed = principalChanged || originalChanged;
  const values = {
    ...seeded,
    remainingPrincipal: amount,
    remainingPrincipalAsOf: asOf,
    originalPrincipal: original,
  };

  async function save() {
    const patch = manualLoanPrincipalPatch({
      amountText: amount,
      asOf,
      today,
    });
    const originalPatch = loanOriginalPrincipalPatch(original);
    if (!patch.ok || !originalPatch.ok || !changed) return;
    await withBusy(setSaving, async () => {
      try {
        const data = await captainFetchJson<{ account?: AccountSettingsRow }>(
          withHouseholdPersonQuery(`/api/settings/accounts/${account.id}`),
          {
            method: "PATCH",
            body: JSON.stringify({
              ...(principalChanged
                ? {
                    remainingPrincipal: patch.remainingPrincipal,
                    remainingPrincipalAsOf: patch.remainingPrincipalAsOf,
                  }
                : {}),
              ...(originalChanged
                ? { originalPrincipal: originalPatch.originalPrincipal }
                : {}),
            }),
          },
        );
        if (!data.account) {
          toast.error(copy.form.toast.couldNotSave, {
            description: copy.form.toast.failedUpdate,
          });
          return;
        }
        toast.success(copy.form.toast.updated);
        onSaved(data.account);
      } catch (err) {
        toastCaptainError(copy.form.toast.couldNotSave, err, {
          fallbackMessage: copy.form.toast.unknownError,
        });
      }
    });
  }

  return (
    <div className="space-y-4" data-hub-loan-principal="">
      <AccountFormLoanPrincipalFields
        formId={formId}
        values={values}
        saving={saving}
        connected={false}
        onChange={(patch) => {
          if (patch.remainingPrincipal !== undefined) {
            setAmount(patch.remainingPrincipal);
          }
          if (patch.remainingPrincipalAsOf !== undefined) {
            setAsOf(patch.remainingPrincipalAsOf);
          }
          if (patch.originalPrincipal !== undefined) {
            setOriginal(patch.originalPrincipal);
          }
        }}
      />
      <p className="captain-type-meta leading-snug text-muted-foreground">
        {copy.form.fields.loanTypeHint}
      </p>
      <Button
        type="button"
        variant="outline"
        className={cn(
          LOGBOOK_FORM_BTN_OUTLINE,
          "captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10 sm:w-auto",
        )}
        disabled={saving || !changed}
        onClick={() => void save()}
      >
        {saving ? (
          <Loader2 className="size-4 animate-spin" aria-hidden />
        ) : null}
        {copy.form.actions.saveChanges}
      </Button>
    </div>
  );
}
