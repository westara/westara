"use client";

import { Check, ChevronDown, ChevronRight, Wallet } from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useEffect, useId, useRef, useState } from "react";

import { CashHomeVisibilityRow } from "@/components/captain/cash/cash-home-visibility-row";
import { ProfileToggleSwitch } from "@/components/captain/settings/profile-toggle-switch";
import { useLocalizeCaptainError } from "@/hooks/use-captain-error-toast";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import {
  type CashToggleSettingsClient,
  setCashAutoCategoryClient,
  switchCashPortemonnaieClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import {
  type AtmRecognitionHint,
  CASH_WITHDRAWAL_SPENDING_CATEGORY,
} from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { BUDGET_ACCOUNT_TRANSFER_CATEGORY } from "@/lib/captain/budget/budget-categories-shared";
import { patchBudgetRuleClient } from "@/lib/captain/budget/budget-rules-client-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { cn } from "@/lib/utils";

type CashTinChoice = { id: string; name: string };

type CashSettingsCardProps = {
  settings: CashToggleSettingsClient;
  /** Flagged account on this face. Absent when there is no tin. */
  tin: CashTinChoice | null;
  /** Tin plus other manual EUR cash accounts that can take the flag. */
  choices: readonly CashTinChoice[];
  /** Saved ATM rules: bank text, and the booking title when it differs. */
  atmRules?: readonly AtmRecognitionHint[];
  /**
   * Member the cash page is viewing. Null on Alle.
   * The rule link keeps this so the rules list still contains that rule.
   */
  rulePersonId?: string | null;
  person: string | null;
  onChanged: (next: CashToggleSettingsClient) => Promise<void> | void;
  onSwitched: () => Promise<void> | void;
};

type ToggleKey = keyof CashToggleSettingsClient;

/**
 * /cash Einstellungen. One paper card: a title, one or two sentences on what
 * happens and what stays, and the control on the right.
 * A Portemonnaie is still created from the Übersicht offer.
 */
export function CashSettingsCard({
  settings,
  tin,
  choices,
  atmRules = [],
  rulePersonId = null,
  person,
  onChanged,
  onSwitched,
}: CashSettingsCardProps) {
  const t = useTranslations("cash");
  const localizeError = useLocalizeCaptainError();
  const listId = useId();
  const triggerRef = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const [busy, setBusy] = useState<ToggleKey | null>(null);
  const [armingId, setArmingId] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [switching, setSwitching] = useState(false);
  const category = t("categoryName");
  const canChange = choices.length > 1;

  useEffect(() => {
    if (!picking) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setPicking(false);
      triggerRef.current?.focus();
    };
    window.addEventListener("keydown", onKey);
    listRef.current
      ?.querySelector<HTMLButtonElement>("[aria-current='true']")
      ?.focus();
    return () => window.removeEventListener("keydown", onKey);
  }, [picking]);

  const toggle = async (key: ToggleKey, value: boolean) => {
    if (busy) return;
    setBusy(key);
    try {
      await setCashAutoCategoryClient(value);
      toast.success(t("edit.savedToast"));
      await onChanged({ ...settings, [key]: value });
    } catch (err) {
      if (err instanceof CaptainFetchError && err.code === "SPLIT_DISABLED") {
        toast.error(
          localizeError(err.message, err.code) || t("errors.saveFailed"),
        );
      } else {
        toast.error(t("errors.saveFailed"));
      }
    } finally {
      setBusy(null);
    }
  };

  const pickTin = async (accountId: string) => {
    if (switching || accountId === tin?.id) {
      setPicking(false);
      triggerRef.current?.focus();
      return;
    }
    setSwitching(true);
    try {
      await switchCashPortemonnaieClient(accountId, person);
      toast.success(t("edit.savedToast"));
      setPicking(false);
      await onSwitched();
    } catch (err) {
      const message =
        err instanceof CaptainFetchError
          ? localizeError(err.message, err.code)
          : "";
      toast.error(message || t("errors.saveFailed"));
    } finally {
      setSwitching(false);
    }
  };

  const armRule = async (ruleId: string, feedsTin: boolean) => {
    if (armingId || busy) return;
    setArmingId(ruleId);
    try {
      await patchBudgetRuleClient(ruleId, {
        category: feedsTin
          ? BUDGET_ACCOUNT_TRANSFER_CATEGORY
          : CASH_WITHDRAWAL_SPENDING_CATEGORY,
        flow: "expense",
        destinationAccountId: feedsTin ? (tin?.id ?? null) : null,
      });
      toast.success(t("edit.savedToast"));
      await onSwitched();
    } catch (err) {
      const message =
        err instanceof CaptainFetchError
          ? localizeError(err.message, err.code)
          : "";
      toast.error(message || t("errors.saveFailed"));
    } finally {
      setArmingId(null);
    }
  };

  const autoTitle = t("settings.autoCategory.title");
  const autoBody = t("settings.autoCategory.body", { category });

  return (
    <section className="cash-settings" data-cash-settings>
      <h2 className="cash-page-kicker">{t("settings.sectionTitle")}</h2>
      <div className="cash-surface">
        {tin ? (
          <div className="cash-settings-row" data-cash-tin>
            <div className="cash-settings-copy">
              <p className="cash-settings-title">{t("settings.tin.title")}</p>
              <p className="cash-settings-body">{t("settings.tin.body")}</p>
              {picking ? (
                <p className="cash-settings-body">{t("settings.tin.stay")}</p>
              ) : null}
            </div>
            {canChange ? (
              <button
                ref={triggerRef}
                type="button"
                className="cash-settings-choice captain-focus-ring"
                aria-expanded={picking}
                aria-controls={listId}
                aria-label={`${t("settings.tin.changeAria")}: ${tin.name}`}
                title={tin.name}
                disabled={switching}
                onClick={() => setPicking((open) => !open)}
              >
                <Wallet
                  className="size-4 shrink-0 text-[var(--captain-gold)]"
                  aria-hidden
                />
                <span className="min-w-0 truncate">{tin.name}</span>
                <ChevronDown
                  className={cn(
                    "cash-settings-choice__chevron",
                    picking && "is-open",
                  )}
                  aria-hidden
                />
              </button>
            ) : (
              <p className="cash-settings-value" title={tin.name}>
                <Wallet
                  className="size-4 shrink-0 text-[var(--captain-gold)]"
                  aria-hidden
                />
                <span className="min-w-0 truncate">{tin.name}</span>
              </p>
            )}
          </div>
        ) : null}
        {picking && canChange && tin ? (
          <ul
            ref={listRef}
            id={listId}
            className="cash-settings-choices"
            data-cash-tin-choices
            aria-label={t("settings.tin.changeAria")}
          >
            {choices.map((choice) => {
              const current = choice.id === tin.id;
              return (
                <li key={choice.id}>
                  <button
                    type="button"
                    className="cash-settings-option captain-focus-ring"
                    aria-current={current ? "true" : undefined}
                    disabled={switching}
                    onClick={() => void pickTin(choice.id)}
                  >
                    <span className="min-w-0 truncate">{choice.name}</span>
                    {current ? (
                      <Check className="size-4 shrink-0" aria-hidden />
                    ) : null}
                  </button>
                </li>
              );
            })}
          </ul>
        ) : null}
        {atmRules.map((rule) => (
          <AtmRuleRow
            key={rule.id}
            rule={rule}
            personId={rulePersonId}
            canArm={Boolean(tin)}
            busy={armingId != null || busy != null}
            onArm={(feedsTin) => void armRule(rule.id, feedsTin)}
          />
        ))}
        <div className="cash-settings-row" data-cash-toggle="autoCategory">
          <div className="cash-settings-copy">
            <p id="cash-autoCategory-label" className="cash-settings-title">
              {autoTitle}
            </p>
            <p
              id="cash-autoCategory-body"
              className="cash-settings-body"
              data-cash-category
            >
              {autoBody}
            </p>
          </div>
          <span data-state={settings.autoCategory ? "on" : "off"}>
            <ProfileToggleSwitch
              checked={settings.autoCategory === true}
              disabled={busy != null}
              ariaLabel={autoTitle}
              ariaLabelledBy="cash-autoCategory-label"
              ariaDescribedBy="cash-autoCategory-body"
              onCheckedChange={(next) => void toggle("autoCategory", next)}
            />
          </span>
        </div>
        <CashHomeVisibilityRow />
      </div>
    </section>
  );
}

/** One ATM wording: arm it for the Portemonnaie, or open the rule. */
function AtmRuleRow({
  rule,
  personId,
  canArm,
  busy,
  onArm,
}: {
  rule: AtmRecognitionHint;
  personId: string | null;
  canArm: boolean;
  busy: boolean;
  onArm: (feedsTin: boolean) => void;
}) {
  const t = useTranslations("cash");
  const params = new URLSearchParams();
  params.set("rule", rule.id);
  if (personId) params.set("person", personId);
  const switchLabel = rule.feedsTin
    ? t("settings.recognition.disarmAria", { needle: rule.needle })
    : t("settings.recognition.armAria", { needle: rule.needle });
  return (
    <div
      className="cash-settings-row cash-settings-row--word"
      data-cash-atm-rule
      data-cash-atm-armed={rule.feedsTin ? "true" : "false"}
    >
      <span className="cash-settings-copy">
        <span className="cash-settings-title">{rule.needle}</span>
        <span className="cash-settings-body" data-cash-atm-display>
          {rule.feedsTin ? t("settings.texts.armed") : t("settings.texts.idle")}
        </span>
      </span>
      <span className="cash-settings-actions">
        <ProfileToggleSwitch
          checked={canArm && rule.feedsTin}
          disabled={busy || !canArm}
          ariaLabel={switchLabel}
          onCheckedChange={onArm}
        />
        <Link
          href={`/budget/rules?${params.toString()}`}
          className="cash-settings-open captain-focus-ring"
          aria-label={t("settings.recognition.openAria", {
            needle: rule.needle,
          })}
        >
          <ChevronRight className="cash-settings-chevron" aria-hidden />
        </Link>
      </span>
    </div>
  );
}
