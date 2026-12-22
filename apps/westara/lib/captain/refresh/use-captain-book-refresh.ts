"use client";

import { useSearchParams } from "next/navigation";
import { useLocale } from "next-intl";
import { useCallback, useSyncExternalStore } from "react";

import { useBankAisCopy } from "@/hooks/use-bank-ais-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useEtoroConnectCopy } from "@/hooks/use-etoro-connect-copy";
import { useIbkrConnectCopy } from "@/hooks/use-ibkr-connect-copy";
import { useWealthapiConnectCopy } from "@/hooks/use-wealthapi-connect-copy";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";
import { showBankAisHolenResultToast } from "@/lib/captain/bank-ais/bank-ais-holen-client-shared";
import {
  etoroConnectCashSkipToast,
  etoroConnectSyncToastInput,
  mapEtoroConnectClientError,
} from "@/lib/captain/etoro-connect/etoro-connect-copy-shared";
import { useFleetRefresh } from "@/lib/captain/fleet/use-fleet-refresh";
import {
  ibkrConnectSyncToast,
  mapIbkrConnectClientError,
} from "@/lib/captain/ibkr-connect/ibkr-connect-copy-shared";
import {
  ensureRefreshBookDueSnapshot,
  executeRefreshCaptainBookHolen,
  refreshBookHolenAnnouncesAccountsUpdated,
} from "@/lib/captain/refresh/refresh-captain-book-client";
import {
  getRefreshBookDueSnapshot,
  getRefreshBookDueSnapshotServer,
  subscribeRefreshBookDue,
} from "@/lib/captain/refresh/refresh-captain-book-due-store-shared";
import {
  type RefreshBookDueView,
  refreshBookDueView,
  refreshBookPersonKey,
  shouldOfferRefreshBookCommand,
} from "@/lib/captain/refresh/refresh-captain-book-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import { HOUSEHOLD_PERSON_QUERY } from "@/lib/household/ledger-scope-shared";
import {
  DEFAULT_CAPTAIN_LOCALE,
  normalizeCaptainLocale,
} from "@/lib/i18n/config";

type BookRefreshOutcome = "success" | "error";

type BookRefreshChrome = {
  refreshing: boolean;
  outcome: BookRefreshOutcome | null;
};

const BOOK_OUTCOME_FLASH_MS = 2200;
const IDLE_BOOK_CHROME: BookRefreshChrome = {
  refreshing: false,
  outcome: null,
};

let bookChrome: BookRefreshChrome = IDLE_BOOK_CHROME;
let bookInflight = false;
let bookOutcomeTimer: ReturnType<typeof setTimeout> | null = null;
const bookListeners = new Set<() => void>();

function emitBookChrome(): void {
  for (const listener of bookListeners) listener();
}

function setBookChrome(next: Partial<BookRefreshChrome>): void {
  bookChrome = { ...bookChrome, ...next };
  emitBookChrome();
}

function flashBookOutcome(outcome: BookRefreshOutcome): void {
  if (bookOutcomeTimer != null) {
    clearTimeout(bookOutcomeTimer);
    bookOutcomeTimer = null;
  }
  setBookChrome({ outcome });
  if (typeof window === "undefined") return;
  bookOutcomeTimer = setTimeout(() => {
    bookOutcomeTimer = null;
    setBookChrome({ outcome: null });
  }, BOOK_OUTCOME_FLASH_MS);
}

function subscribeBookRefreshChrome(listener: () => void): () => void {
  bookListeners.add(listener);
  return () => {
    bookListeners.delete(listener);
  };
}

/** Prices + Holen as one click. The header stays busy until both settle. */
export function useBookRefreshChrome(): BookRefreshChrome {
  const refreshing = useSyncExternalStore(
    subscribeBookRefreshChrome,
    () => bookChrome.refreshing,
    () => false,
  );
  const outcome = useSyncExternalStore(
    subscribeBookRefreshChrome,
    () => bookChrome.outcome,
    () => null,
  );
  return { refreshing, outcome };
}

type UseCaptainBookRefreshOptions = {
  hasFleetData?: boolean;
  upToDateMessage: string;
  busyMessage: string;
  /** Bar flash already confirms prices — skip “already up to date”. */
  quietWhenNothingToDo?: boolean;
};

export function useRefreshBookDueView(): RefreshBookDueView {
  const snapshot = useSyncExternalStore(
    subscribeRefreshBookDue,
    getRefreshBookDueSnapshot,
    getRefreshBookDueSnapshotServer,
  );
  const searchParams = useSearchParams();
  const personKey = refreshBookPersonKey(
    searchParams.get(HOUSEHOLD_PERSON_QUERY),
  );
  return refreshBookDueView(snapshot, personKey);
}

export function useShouldOfferRefreshBook(hasFleetData: boolean): boolean {
  const view = useRefreshBookDueView();
  return shouldOfferRefreshBookCommand({
    hasFleetData,
    snapshotStatus: view.status,
    liveCount: view.liveCount,
  });
}

/**
 * Header ↻ and palette book refresh: prices first (when the fleet has marks),
 * then a live status GET. AIS Holen follows the 6h stamp. Direct brokers
 * (eToro, WealthAPI, IBKR) fetch on the click. Keyboard `R` stays prices-only.
 */
export function useCaptainBookRefresh(options: UseCaptainBookRefreshOptions) {
  const {
    hasFleetData = true,
    upToDateMessage,
    busyMessage,
    quietWhenNothingToDo = false,
  } = options;
  const uiLocale = useLocale();
  const ibkrToastLocale =
    normalizeCaptainLocale(uiLocale) === "de" ? "de" : DEFAULT_CAPTAIN_LOCALE;
  const { refreshFleet } = useFleetRefresh({ hasFleetData });
  const bankCopy = useBankAisCopy();
  const etoroCopy = useEtoroConnectCopy();
  const ibkrCopy = useIbkrConnectCopy();
  const wealthapiCopy = useWealthapiConnectCopy();
  const { toastCaptainError, localizeError } = useCaptainErrorToast();
  const offer = useShouldOfferRefreshBook(hasFleetData);

  const hydrateDueSnapshot = useCallback((personKey?: string) => {
    void ensureRefreshBookDueSnapshot(undefined, personKey);
  }, []);

  const refreshBook = useCallback(async () => {
    if (bookInflight) return;
    bookInflight = true;
    if (bookOutcomeTimer != null) {
      clearTimeout(bookOutcomeTimer);
      bookOutcomeTimer = null;
    }
    setBookChrome({ refreshing: true, outcome: null });
    let announce: BookRefreshOutcome | null = null;
    try {
      const prices = hasFleetData
        ? await refreshFleet({ deferOutcome: true })
        : "skipped";
      const { plan, holen } = await executeRefreshCaptainBookHolen({
        hasFleetData,
      });
      if (
        refreshBookHolenAnnouncesAccountsUpdated(holen) &&
        (!hasFleetData || prices === "success")
      ) {
        announce = "success";
      } else if (
        prices === "error" ||
        (holen &&
          !holen.skippedBusy &&
          (holen.aisError ||
            holen.etoroError ||
            holen.wealthapiError ||
            holen.ibkrError))
      ) {
        announce = "error";
      }
      if (plan.nothingToDo) {
        if (plan.liveCount > 0 && !quietWhenNothingToDo) {
          toast.message(upToDateMessage);
        }
        return;
      }
      if (!holen) return;
      if (holen.skippedBusy) {
        toast.message(busyMessage);
        return;
      }

      if (holen.ais) {
        showBankAisHolenResultToast(holen.ais, bankCopy, toastCaptainError);
      } else if (holen.aisError) {
        toastCaptainError(bankCopy.toastSyncFailed, holen.aisError);
      }

      if (holen.etoro) {
        const toastInput = etoroConnectSyncToastInput(holen.etoro);
        if (holen.etoro.anyPartial) {
          toast.message(etoroCopy.toastSyncedPartial(toastInput));
        } else {
          toast.success(etoroCopy.toastSynced(toastInput));
        }
        const cashSkip = etoroConnectCashSkipToast(
          holen.etoro.cashSkipReason,
          etoroCopy,
        );
        if (cashSkip) toast.message(cashSkip);
      } else if (holen.etoroError) {
        if (holen.etoroError instanceof CaptainFetchError) {
          toast.error(
            localizeError(
              mapEtoroConnectClientError(
                holen.etoroError.message,
                holen.etoroError.status,
                etoroCopy,
                holen.etoroError.code,
              ),
            ),
          );
        } else {
          toastCaptainError(etoroCopy.toastSyncFailed, holen.etoroError);
        }
      }

      if (holen.wealthapi) {
        if (holen.wealthapi.anyPartial) {
          toast.message(
            wealthapiCopy.toastSyncedPartial(holen.wealthapi.imported),
          );
        } else {
          toast.success(wealthapiCopy.toastSynced(holen.wealthapi.imported));
        }
      } else if (holen.wealthapiError) {
        toastCaptainError(wealthapiCopy.toastSyncFailed, holen.wealthapiError);
      }

      if (holen.ibkr) {
        toast.message(
          ibkrConnectSyncToast(
            ibkrToastLocale === "de" ? "de" : "en",
            holen.ibkr.imported,
            holen.ibkr.anyPartial,
          ),
        );
      } else if (holen.ibkrError) {
        if (holen.ibkrError instanceof CaptainFetchError) {
          toast.error(
            localizeError(
              mapIbkrConnectClientError(
                holen.ibkrError.message,
                holen.ibkrError.status,
                ibkrCopy,
                holen.ibkrError.code,
              ),
            ),
          );
        } else {
          toastCaptainError(ibkrCopy.toastSyncFailed, holen.ibkrError);
        }
      }
    } catch {
      announce = "error";
    } finally {
      bookInflight = false;
      setBookChrome({ refreshing: false });
      if (announce) flashBookOutcome(announce);
    }
  }, [
    bankCopy,
    busyMessage,
    etoroCopy,
    hasFleetData,
    ibkrCopy,
    ibkrToastLocale,
    localizeError,
    quietWhenNothingToDo,
    refreshFleet,
    toastCaptainError,
    upToDateMessage,
    wealthapiCopy,
  ]);

  return { refreshBook, offerRefreshBook: offer, hydrateDueSnapshot };
}
