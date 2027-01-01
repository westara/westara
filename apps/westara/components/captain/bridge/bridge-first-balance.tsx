"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  type FormEvent,
  useCallback,
  useEffect,
  useId,
  useRef,
  useState,
  useTransition,
} from "react";

import { accountToFormValues } from "@/components/captain/accounts/account-form-values-shared";
import { MoneyAmountField } from "@/components/captain/money-amount-field";
import { Button } from "@/components/ui/button";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { postSetupChecklistAction } from "@/lib/captain/bridge/bridge-activation-client-shared";
import { bridgeNetWorthTodayYmd } from "@/lib/captain/bridge/family-wealth-window-shared";
import { registerFirstBalanceAsk } from "@/lib/captain/bridge/first-balance-ask-client";
import { invalidateBridgeSetupProgress } from "@/lib/captain/bridge/setup-progress-query-shared";
import type { FamilyWealthCopy } from "@/lib/captain/core/family-wealth-copy-keys";
import { parseSignedGermanMoneyInput } from "@/lib/captain/core/number-input-shared";
import { CAPTAIN_QUIET_LINK } from "@/lib/captain/core/ui-classes-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";

type BridgeFirstBalanceProps = {
  copy: FamilyWealthCopy;
  /** Opens the full form, for anything but a current account. */
  onOtherAccount: () => void;
  onLater: () => void;
  /** Another card on the page asks first: the button steps back. */
  quietCta?: boolean;
};

function makeFirstBalanceIdempotencyKey(): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return crypto.randomUUID();
  }
  return `fb-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

/**
 * The first number without a form (2026-12-25): one amount, typed where the
 * total will stand. One atomic request creates the current account and writes
 * today's EUR balance in a single DB transaction (idempotent on retry).
 */
export function BridgeFirstBalance({
  copy,
  onOtherAccount,
  onLater,
  quietCta = false,
}: BridgeFirstBalanceProps) {
  const t = useTranslations("accounts.balance");
  const tForm = useTranslations("accounts.form.toast");
  const router = useRouter();
  const queryClient = useQueryClient();
  const { toastCaptainError } = useCaptainErrorToast();
  const id = useId();
  const noteId = `${id}-note`;
  const inputRef = useRef<HTMLInputElement>(null);
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // The page is being drawn anew with the total.
  const [refreshing, startRefresh] = useTransition();
  // Stable key for this form mount so retrying after a lost response never creates a second account.
  const [idempotencyKey] = useState(makeFirstBalanceIdempotencyKey);
  const savingRef = useRef(false);
  const staleRef = useRef(false);

  // The setup steps move on only after the page has: until then the card
  // would jump to its next step for a moment.
  const updateSteps = useCallback(() => {
    if (!staleRef.current) return;
    staleRef.current = false;
    void invalidateBridgeSetupProgress(queryClient);
  }, [queryClient]);
  useEffect(
    () => (refreshing ? updateSteps : undefined),
    [refreshing, updateSteps],
  );
  useEffect(
    () => () => {
      if (!staleRef.current) return;
      updateSteps();
      router.refresh();
    },
    [router, updateSteps],
  );

  // The header menu asks the same question and leads here.
  useEffect(
    () =>
      registerFirstBalanceAsk(() => {
        inputRef.current?.scrollIntoView({ block: "center" });
        inputRef.current?.focus({ preventScroll: true });
      }),
    [],
  );

  const busy = saving || refreshing;

  // Back to the amount once the field is open again, so Enter tries again.
  useEffect(() => {
    if (error && !busy) inputRef.current?.focus();
  }, [busy, error]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (savingRef.current || refreshing) return;
    const amount = value.trim() ? parseSignedGermanMoneyInput(value) : null;
    if (amount == null) {
      setError(t("invalid"));
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setError(null);
    postSetupChecklistAction({ action: "cta", stepId: "setup-accounts" });
    try {
      const defaults = accountToFormValues(null, "EUR", "bank_cash");
      await captainFetchJson(
        withHouseholdPersonQuery("/api/accounts/first-balance"),
        {
          method: "POST",
          body: JSON.stringify({
            name: copy.activationFirstBalanceName,
            balanceEur: amount,
            asOfDate: bridgeNetWorthTodayYmd(),
            idempotencyKey,
            color: defaults.color,
          }),
        },
      );
      staleRef.current = true;
      invalidateCaptainBarStats(queryClient);
      startRefresh(() => router.refresh());
    } catch (err) {
      if (err instanceof CaptainFetchError) {
        // Atomic server tx rolled back on HTTP errors — no empty account left behind.
        setError(err.message.trim() || t("saveFailed"));
        return;
      }
      setError(t("saveFailed"));
      toastCaptainError(tForm("couldNotAdd"), err, {
        fallbackMessage: tForm("unknownError"),
      });
      // Response may have been lost after commit; let the page look again.
      staleRef.current = true;
      startRefresh(() => router.refresh());
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }

  return (
    <form
      className="captain-first-balance"
      onSubmit={handleSubmit}
      noValidate
      aria-busy={busy}
      data-testid="bridge-first-balance"
    >
      <h3 className="captain-setup-step__title">
        <label htmlFor={id}>{copy.activationFirstBalanceTitle}</label>
      </h3>
      <div className="captain-first-balance__row">
        <MoneyAmountField
          ref={inputRef}
          id={id}
          label={copy.activationFirstBalanceTitle}
          showCurrencyInLabel={false}
          hideLabel
          allowNegative
          grouping
          value={value}
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
          disabled={busy}
          aria-invalid={error != null}
          aria-describedby={noteId}
          className="captain-first-balance__field"
          data-testid="bridge-first-balance-input"
        />
        <Button
          type="submit"
          variant={quietCta ? "outline" : "gold"}
          className="captain-touch h-11"
          disabled={busy}
        >
          {t("save")}
        </Button>
      </div>
      <p
        id={noteId}
        role={error ? "alert" : undefined}
        className={
          error
            ? "captain-type-meta text-pretty text-destructive"
            : "captain-type-meta text-pretty text-muted-foreground"
        }
      >
        {error ?? copy.activationFirstBalanceDesc}
      </p>
      <div className="captain-first-balance__links">
        <button
          type="button"
          className={CAPTAIN_QUIET_LINK}
          disabled={busy}
          onClick={onOtherAccount}
        >
          {copy.activationFirstBalanceOther}
        </button>
        <button
          type="button"
          className={CAPTAIN_QUIET_LINK}
          disabled={busy}
          onClick={onLater}
        >
          {copy.activationLater}
        </button>
      </div>
    </form>
  );
}
