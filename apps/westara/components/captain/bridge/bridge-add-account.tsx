"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter, useSearchParams } from "next/navigation";
import {
  createContext,
  type ReactNode,
  Suspense,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";

import {
  type AccountCreatedBalance,
  AccountFormSheet,
} from "@/components/captain/accounts/account-form-sheet";
import { CashBalanceSheet } from "@/components/captain/accounts/cash-balance-sheet";
import { useCashCreatedSheet } from "@/hooks/use-cash-created-sheet";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { invalidateBridgeSetupProgress } from "@/lib/captain/bridge/setup-progress-query-shared";
import {
  CALM_ADD_ACCOUNT_PARAM,
  CALM_ADD_ACCOUNT_VALUE,
} from "@/lib/onboarding/calm-onboarding-shared";
import {
  readParkedPreferenceSettledCurrency,
  subscribeParkedPreferenceSettled,
} from "@/lib/onboarding/parked-preference-settled-client";
import { PARKED_PREFERENCE_SETTLED_EVENT } from "@/lib/onboarding/preference-wizard-shared";
import { useCaptainFocus } from "@/providers/captain-focus-provider";

/** Safety cap so the Day-0 setup card never stalls on a skeleton if completion fails. */
const BASE_CURRENCY_SETTLE_TIMEOUT_MS = 3_000;

const BridgeAddAccountContext = createContext<{
  open: () => void;
  asksBalance: boolean;
  baseCurrency: string;
  baseCurrencySettled: boolean;
} | null>(null);

/** Opens „Konto anlegen“ on this page. Null where a page does not offer it. */
export function useBridgeAddAccount(): (() => void) | null {
  return useContext(BridgeAddAccountContext)?.open ?? null;
}

/**
 * True where the setup card may ask for the first balance itself: a typed
 * balance is in euros, base currency is settled, and „dein Girokonto“ is
 * the captain's own.
 */
export function useBridgeAsksFirstBalance(): boolean {
  return useContext(BridgeAddAccountContext)?.asksBalance ?? false;
}

/** True once the captain's base currency has settled (not a pending Day-0 default). */
export function useBridgeBaseCurrencySettled(): boolean {
  return useContext(BridgeAddAccountContext)?.baseCurrencySettled ?? true;
}

/** Settled portfolio base currency for Bridge setup controls and illustrations. */
export function useBridgeBaseCurrency(): string {
  return useContext(BridgeAddAccountContext)?.baseCurrency ?? "EUR";
}

/**
 * "Add one account" on the first screens lands here with `?add=account`.
 * The form opens once and the address loses the parameter, so a reload or
 * the back button does not open it again.
 */
function AddAccountFromLink({ onOpen }: { onOpen: () => void }) {
  const searchParams = useSearchParams();
  const asked =
    searchParams.get(CALM_ADD_ACCOUNT_PARAM) === CALM_ADD_ACCOUNT_VALUE;

  useEffect(() => {
    if (!asked) return;
    const url = new URL(window.location.href);
    url.searchParams.delete(CALM_ADD_ACCOUNT_PARAM);
    window.history.replaceState(null, "", url);
    onOpen();
  }, [asked, onOpen]);

  return null;
}

/**
 * Add an account without leaving the dashboard (2026-12-25): the form from
 * Konten, plus what is on the account today, so the page fills behind it.
 */
export function BridgeAddAccountProvider({
  baseCurrency,
  baseCurrencySettled = true,
  showPortemonnaie,
  portemonnaieTaken,
  portemonnaieSubjectIsViewer,
  children,
}: {
  baseCurrency: string;
  /** False while parked onboarding has not yet stamped the browser currency. */
  baseCurrencySettled?: boolean;
  showPortemonnaie: boolean;
  portemonnaieTaken: boolean;
  portemonnaieSubjectIsViewer: boolean;
  children: ReactNode;
}) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const { focus } = useCaptainFocus();
  const [open, setOpen] = useState(false);
  // The account is there but its balance was not saved: ask for that alone.
  const [retry, setRetry] = useState<AccountSettingsRow | null>(null);
  const storeSettledCurrency = useSyncExternalStore(
    subscribeParkedPreferenceSettled,
    readParkedPreferenceSettledCurrency,
    () => null,
  );
  const [fallbackSettledCurrency, setFallbackSettledCurrency] = useState<
    string | null
  >(null);

  const settledCurrency = baseCurrencySettled
    ? null
    : (storeSettledCurrency ?? fallbackSettledCurrency);

  useEffect(() => {
    if (baseCurrencySettled || settledCurrency !== null) return;
    const onSettled = (event: Event) => {
      const detail = (event as CustomEvent<{ baseCurrency?: string }>).detail;
      const code = detail?.baseCurrency?.trim().toUpperCase();
      setFallbackSettledCurrency(code || baseCurrency);
    };
    window.addEventListener(PARKED_PREFERENCE_SETTLED_EVENT, onSettled);
    const timeout = window.setTimeout(() => {
      setFallbackSettledCurrency((current) => current ?? baseCurrency);
    }, BASE_CURRENCY_SETTLE_TIMEOUT_MS);
    return () => {
      window.removeEventListener(PARKED_PREFERENCE_SETTLED_EVENT, onSettled);
      window.clearTimeout(timeout);
    };
  }, [baseCurrency, baseCurrencySettled, settledCurrency]);

  const settled = baseCurrencySettled || settledCurrency !== null;
  const effectiveBaseCurrency = settledCurrency ?? baseCurrency;

  const show = useCallback(() => setOpen(true), []);
  const asksBalance =
    settled &&
    focus !== "portfolio" &&
    portemonnaieSubjectIsViewer &&
    effectiveBaseCurrency.trim().toUpperCase() === "EUR";
  const context = useMemo(
    () => ({
      open: show,
      asksBalance,
      baseCurrency: effectiveBaseCurrency,
      baseCurrencySettled: settled,
    }),
    [asksBalance, effectiveBaseCurrency, settled, show],
  );

  const refresh = () => {
    void invalidateBridgeSetupProgress(queryClient);
    // The total in the top bar keeps its own copy.
    invalidateCaptainBarStats(queryClient);
    router.refresh();
  };
  const { confirmWallet, walletSheet } = useCashCreatedSheet(refresh);

  return (
    <BridgeAddAccountContext.Provider value={context}>
      {children}
      <Suspense fallback={null}>
        <AddAccountFromLink onOpen={show} />
      </Suspense>
      {open ? (
        <AccountFormSheet
          open
          mode="create"
          account={null}
          portfolioBase={effectiveBaseCurrency}
          defaultAccountType={
            focus === "portfolio" ? "bank_portfolio" : "bank_cash"
          }
          quick
          showPortemonnaie={showPortemonnaie}
          portemonnaieTaken={portemonnaieTaken}
          portemonnaieSubjectIsViewer={portemonnaieSubjectIsViewer}
          onOpenChange={setOpen}
          onCreated={(account, balance: AccountCreatedBalance) => {
            if (balance === "failed") setRetry(account);
            confirmWallet(account);
            refresh();
          }}
          onUpdated={refresh}
          onDeleted={refresh}
        />
      ) : null}
      {walletSheet}
      {retry ? (
        <CashBalanceSheet
          account={{ id: retry.id, name: retry.name }}
          open
          onOpenChange={(next) => {
            if (!next) setRetry(null);
          }}
          onSaved={refresh}
        />
      ) : null}
    </BridgeAddAccountContext.Provider>
  );
}
