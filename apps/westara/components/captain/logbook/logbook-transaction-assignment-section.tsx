import type { MutableRefObject } from "react";

import {
  AccountPicker,
  type AccountPickerOption,
} from "@/components/captain/account-picker";
import { SmartFormSection } from "@/components/ui/smart-form-section";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import type { LogbookFormValues } from "@/lib/captain/reports/logbook-form-shared";

export function LogbookTransactionAssignmentSection({
  formId,
  values,
  saving,
  isCreate,
  accountPickerOptions,
  applyAccountDefaults,
  lastSyncedSymbolRef,
  btcWatchManualWarn,
}: {
  formId: string;
  values: LogbookFormValues;
  saving: boolean;
  isCreate: boolean;
  accountPickerOptions: AccountPickerOption[];
  applyAccountDefaults: (
    accountId: string,
    options?: { force?: boolean },
  ) => void;
  lastSyncedSymbolRef: MutableRefObject<string>;
  btcWatchManualWarn: string | null;
}) {
  const logbookCopy = useLogbookCopy();
  return (
    <SmartFormSection
      title={logbookCopy.form.sections.assignment}
      variant="minimal"
    >
      <AccountPicker
        id={`${formId}-account`}
        accounts={accountPickerOptions}
        value={values.accountId}
        hideLabel
        onChange={(accountId) => {
          lastSyncedSymbolRef.current = "";
          applyAccountDefaults(accountId, { force: isCreate });
        }}
        disabled={saving}
        layout="auto"
        cardTone="light"
      />
      {btcWatchManualWarn ? (
        <p
          role="status"
          className="rounded-lg border border-amber-500/30 bg-amber-500/8 px-3 py-2.5 captain-type-meta leading-relaxed text-amber-900 dark:text-amber-100/90"
        >
          {btcWatchManualWarn}
        </p>
      ) : null}
    </SmartFormSection>
  );
}
