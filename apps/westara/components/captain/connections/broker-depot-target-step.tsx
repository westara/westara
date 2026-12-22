"use client";

import { Loader2 } from "lucide-react";
import { useId, useState } from "react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useConnectionsCopy } from "@/hooks/use-connections-copy";
import { FIAT_ACCOUNT_CURRENCIES } from "@/lib/captain/accounts/account-currency-shared";
import {
  BROKER_DEPOT_CREATE_OPTION,
  type BrokerDepotCandidate,
  type BrokerDepotTargetSelection,
  isBrokerDepotSelectionValid,
} from "@/lib/captain/connections/broker-depot-target-shared";
import { CAPTAIN_ACTION_LINK_CLASS } from "@/lib/captain/core/ui-classes-shared";
import {
  LOGBOOK_FORM_INPUT_CLS,
  LOGBOOK_FORM_SELECT_CLS,
} from "@/lib/captain/reports/logbook-form-ui-shared";
import { cn } from "@/lib/utils";

const FIELD = "space-y-2";
const FIELD_HINT = "captain-type-meta leading-snug text-muted-foreground";
const FORM_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;
const IDENTITY_CONTROL = `${LOGBOOK_FORM_INPUT_CLS} captain-touch h-12 min-h-12 text-base`;
const FORM_SELECT = `${LOGBOOK_FORM_SELECT_CLS} captain-touch h-11 min-h-11 sm:h-10 sm:min-h-10`;

type BrokerDepotTargetStepProps = {
  brokerName: string;
  candidates: readonly BrokerDepotCandidate[];
  loading: boolean;
  loadFailed?: boolean;
  selection: BrokerDepotTargetSelection;
  onChange: (next: BrokerDepotTargetSelection) => void;
  onSelectCreateMode: () => void;
  disabled?: boolean;
  deferredCreation?: boolean;
};

export function BrokerDepotTargetStep({
  brokerName,
  candidates,
  loading,
  loadFailed = false,
  selection,
  onChange,
  onSelectCreateMode,
  disabled = false,
  deferredCreation = true,
}: BrokerDepotTargetStepProps) {
  const copy = useConnectionsCopy().depotStep;
  const fieldId = useId();
  const [nameTouched, setNameTouched] = useState(false);
  const nameInvalid =
    selection.mode === "create" &&
    nameTouched &&
    !isBrokerDepotSelectionValid(selection);
  const nameErrorId = `${fieldId}-name-error`;

  if (loading) {
    return (
      <div className="flex items-center gap-2 py-2 captain-type-meta text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden />
        <span>{copy.loading}</span>
      </div>
    );
  }

  const selectValue =
    selection.mode === "existing"
      ? selection.accountId
      : BROKER_DEPOT_CREATE_OPTION;

  return (
    <div className="space-y-5">
      {loadFailed ? (
        <p className={FIELD_HINT} role="status">
          {copy.loadFailed}
        </p>
      ) : null}

      {candidates.length > 0 ? (
        <div className={FIELD}>
          <Label htmlFor={`${fieldId}-target`}>{copy.targetLabel}</Label>
          <select
            id={`${fieldId}-target`}
            data-testid="broker-depot-target-select"
            value={selectValue}
            disabled={disabled}
            className={FORM_SELECT}
            onChange={(event) => {
              const nextValue = event.target.value;
              if (nextValue === BROKER_DEPOT_CREATE_OPTION) {
                onSelectCreateMode();
                return;
              }
              const picked = candidates.find((row) => row.id === nextValue);
              if (!picked) return;
              onChange({
                mode: "existing",
                accountId: picked.id,
                name: picked.name,
                nativeCurrency: picked.nativeCurrency?.trim() || "EUR",
              });
            }}
          >
            <option value={BROKER_DEPOT_CREATE_OPTION}>
              {copy.createNewOption}
            </option>
            {candidates.map((row) => (
              <option key={row.id} value={row.id}>
                {row.nativeCurrency
                  ? `${row.name} (${row.nativeCurrency})`
                  : row.name}
              </option>
            ))}
          </select>
          {selection.mode === "existing" ? (
            <p className={FIELD_HINT}>{copy.existingHint(selection.name)}</p>
          ) : null}
        </div>
      ) : null}

      {selection.mode === "create" ? (
        <>
          <div className={FIELD}>
            <Label htmlFor={`${fieldId}-name`}>{copy.nameLabel}</Label>
            <Input
              id={`${fieldId}-name`}
              data-testid="broker-depot-name-input"
              value={selection.name}
              onChange={(event) => {
                setNameTouched(true);
                onChange({
                  ...selection,
                  name: event.target.value,
                });
              }}
              onBlur={() => setNameTouched(true)}
              placeholder={copy.namePlaceholder(brokerName)}
              maxLength={128}
              disabled={disabled}
              required
              autoFocus
              aria-invalid={nameInvalid || undefined}
              aria-describedby={nameInvalid ? nameErrorId : undefined}
              className={IDENTITY_CONTROL}
            />
            {nameInvalid ? (
              <p
                id={nameErrorId}
                role="alert"
                className="captain-type-meta text-destructive"
              >
                {copy.invalidName}
              </p>
            ) : null}
          </div>

          <div className={FIELD}>
            <Label htmlFor={`${fieldId}-currency`}>{copy.currencyLabel}</Label>
            <select
              id={`${fieldId}-currency`}
              data-testid="broker-depot-currency-select"
              value={selection.nativeCurrency}
              onChange={(event) =>
                onChange({
                  ...selection,
                  nativeCurrency: event.target.value,
                })
              }
              disabled={disabled}
              className={FORM_SELECT}
            >
              {FIAT_ACCOUNT_CURRENCIES.map((code) => (
                <option key={code} value={code}>
                  {code}
                </option>
              ))}
            </select>
          </div>

          <div className={FIELD}>
            <Label htmlFor={`${fieldId}-owner`}>{copy.ownerLabel}</Label>
            <Input
              id={`${fieldId}-owner`}
              data-testid="broker-depot-owner-input"
              value={selection.ownerLabel}
              onChange={(event) =>
                onChange({
                  ...selection,
                  ownerLabel: event.target.value,
                })
              }
              placeholder={copy.ownerPlaceholder}
              maxLength={64}
              disabled={disabled}
              className={FORM_CONTROL}
            />
          </div>

          <p className={FIELD_HINT}>
            {deferredCreation ? copy.deferredHint : copy.immediateHint}
          </p>
        </>
      ) : null}
    </div>
  );
}

type BrokerDepotSummaryBarProps = {
  selection: BrokerDepotTargetSelection;
  willCreateNew: boolean;
  disabled?: boolean;
  onChangeDepot: () => void;
};

export function BrokerDepotSummaryBar({
  selection,
  willCreateNew,
  disabled = false,
  onChangeDepot,
}: BrokerDepotSummaryBarProps) {
  const copy = useConnectionsCopy().depotStep;
  const displayName = selection.name.trim();
  const detail = [displayName, selection.nativeCurrency]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="flex items-center justify-between gap-3 border-b border-border/30 pb-3">
      <div className="min-w-0">
        <p className="captain-type-label text-muted-foreground">
          {copy.summaryDepot}
          {willCreateNew ? ` · ${copy.summaryNewBadge}` : ""}
        </p>
        <p className="truncate text-sm font-medium text-foreground">{detail}</p>
      </div>
      <button
        type="button"
        disabled={disabled}
        onClick={onChangeDepot}
        className={cn(
          CAPTAIN_ACTION_LINK_CLASS,
          "captain-touch shrink-0 px-1 disabled:opacity-50",
        )}
      >
        {copy.changeDepot}
      </button>
    </div>
  );
}
