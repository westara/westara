"use client";

import type { FocusEventHandler } from "react";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  cardProcessorViaLabel,
  parseBankBookingPayee,
} from "@/lib/captain/budget/bank-booking-identity-shared";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import { isCardPaymentProcessor } from "@/lib/captain/budget/derive-card-merchant-shared";

type MiniPayeeCopy = {
  payeeLabel: (flow: BudgetFlow) => string;
  payeePlaceholder: string;
  viaProcessorHint: (processor: string) => string;
  originalPayeeLabel: string;
  bankMemoLabel: string;
};

export function BudgetTransactionMiniSheetPayeeField(props: {
  formId: string;
  flow: BudgetFlow;
  payee: string;
  bankMemo: string;
  formLabelClass: string;
  mini: MiniPayeeCopy;
  storedPayee: string | null | undefined;
  bankPayee: string | null | undefined;
  onPayeeChange: (value: string) => void;
  onFocus: FocusEventHandler<HTMLTextAreaElement>;
  onBlur: FocusEventHandler<HTMLTextAreaElement>;
  /** New booking: the payee is the first decision, so it takes focus. */
  autoFocus?: boolean;
}): {
  payeeField: React.ReactNode;
  bankProvenance: React.ReactNode;
} {
  const {
    formId,
    flow,
    payee,
    bankMemo,
    formLabelClass,
    mini,
    storedPayee,
    bankPayee,
    onPayeeChange,
    onFocus,
    onBlur,
    autoFocus = false,
  } = props;

  const originalBankTitle = bankPayee
    ? parseBankBookingPayee(bankPayee).title
    : "";
  const viaProcessor = cardProcessorViaLabel({
    payee: storedPayee ?? payee,
    bankPayee,
  });
  const showOriginalBankPayee =
    Boolean(originalBankTitle) &&
    originalBankTitle !== payee.trim() &&
    !(viaProcessor && isCardPaymentProcessor(originalBankTitle));

  const payeeField = (
    <div className="budget-form-field">
      <Label htmlFor={`${formId}-payee`} className={formLabelClass}>
        {mini.payeeLabel(flow)}
      </Label>
      <Textarea
        id={`${formId}-payee`}
        data-testid="budget-tx-payee"
        value={payee}
        onChange={(e) => onPayeeChange(e.target.value)}
        className="budget-form-textarea budget-form-textarea--payee w-full"
        placeholder={mini.payeePlaceholder}
        rows={1}
        enterKeyHint="done"
        autoFocus={autoFocus}
        onFocus={onFocus}
        onBlur={onBlur}
      />
      {viaProcessor ? (
        <p
          className="m-0 mt-1 captain-type-meta leading-relaxed text-muted-foreground/80"
          data-testid="budget-tx-via-processor"
          translate="no"
        >
          {mini.viaProcessorHint(viaProcessor)}
        </p>
      ) : null}
    </div>
  );

  const bankProvenance =
    showOriginalBankPayee || bankMemo ? (
      <div className="space-y-2">
        {showOriginalBankPayee ? (
          <p
            className="m-0 captain-type-meta leading-relaxed break-words text-muted-foreground"
            translate="no"
          >
            <span className="text-muted-foreground/70">
              {mini.originalPayeeLabel}
              {": "}
            </span>
            {originalBankTitle}
          </p>
        ) : null}
        {bankMemo ? (
          <p
            className="m-0 captain-type-meta leading-relaxed break-words text-muted-foreground"
            translate="no"
          >
            <span className="text-muted-foreground/70">
              {mini.bankMemoLabel}
              {": "}
            </span>
            {bankMemo}
          </p>
        ) : null}
      </div>
    ) : null;

  return { payeeField, bankProvenance };
}
