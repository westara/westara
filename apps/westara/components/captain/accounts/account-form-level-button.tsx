"use client";

import { Button } from "@/components/ui/button";
import { LOGBOOK_FORM_BTN_OUTLINE } from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

/** Level 1 closes the sheet. A later level steps back. */
export function AccountFormLevelButton({
  nested,
  saving,
  backLabel,
  cancelLabel,
  onBack,
  onClose,
}: {
  nested: boolean;
  saving: boolean;
  backLabel: string;
  cancelLabel: string;
  onBack: () => void;
  onClose: () => void;
}) {
  return (
    <Button
      type="button"
      variant="outline"
      className={cn(
        LOGBOOK_FORM_BTN_OUTLINE,
        "captain-touch h-11 min-h-11 w-full flex-1 sm:h-10 sm:min-h-10",
      )}
      disabled={saving}
      onClick={nested ? onBack : onClose}
    >
      {nested ? backLabel : cancelLabel}
    </Button>
  );
}
