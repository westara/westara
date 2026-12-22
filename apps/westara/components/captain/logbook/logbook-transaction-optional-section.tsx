import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useLogbookCopy } from "@/hooks/use-logbook-copy";
import type { LogbookFormValues } from "@/lib/captain/reports/logbook-form-shared";

import {
  FIELD_STACK,
  INPUT_CLS,
  type LogbookTouchValues,
} from "./logbook-transaction-form-fields-shared";
import { OptionalDetailsSection } from "./logbook-transaction-optional-details";

export function LogbookTransactionOptionalSection({
  formId,
  values,
  touchValues,
  saving,
  isStockSplit,
  hideNotesField,
  selectedAccountType,
  open,
  onOpenChange,
}: {
  formId: string;
  values: LogbookFormValues;
  touchValues: LogbookTouchValues;
  saving: boolean;
  isStockSplit: boolean;
  hideNotesField: boolean;
  selectedAccountType: string | null | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const logbookCopy = useLogbookCopy();
  return (
    <OptionalDetailsSection
      open={open}
      onOpenChange={onOpenChange}
      summary={logbookCopy.form.sections.moreDetails}
    >
      <div className={FIELD_STACK}>
        <Label htmlFor={`${formId}-exchange`} className="captain-field-label">
          {logbookCopy.form.fields.exchange}
        </Label>
        <Input
          id={`${formId}-exchange`}
          value={values.exchange}
          onChange={(event) =>
            touchValues((prev) => ({
              ...prev,
              exchange: event.target.value,
            }))
          }
          placeholder={logbookCopy.exchangePlaceholder(selectedAccountType)}
          maxLength={64}
          disabled={saving}
          className={INPUT_CLS}
        />
      </div>
      {!isStockSplit && !hideNotesField ? (
        <div className={FIELD_STACK}>
          <Label htmlFor={`${formId}-notes`} className="captain-field-label">
            {logbookCopy.form.fields.notes}
          </Label>
          <Textarea
            id={`${formId}-notes`}
            value={values.notes}
            onChange={(event) =>
              touchValues((prev) => ({
                ...prev,
                notes: event.target.value,
              }))
            }
            placeholder={logbookCopy.form.fields.optional}
            maxLength={500}
            disabled={saving}
            className="captain-textarea min-h-[5.5rem] resize-none px-4 py-3"
          />
        </div>
      ) : null}
    </OptionalDetailsSection>
  );
}
