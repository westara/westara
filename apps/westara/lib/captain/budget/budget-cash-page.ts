import "server-only";

import { getCashToggleSettings } from "@/lib/captain/budget/budget-cash-auto-book";
import { cashFaceWallets } from "@/lib/captain/budget/budget-cash-members-shared";
import { loadCashArrivalTape } from "@/lib/captain/budget/budget-cash-tape";
import { loadCashOverview } from "@/lib/captain/budget/budget-cash-wallet";
import type {
  CashPageData,
  CashToggleSettingsClient,
} from "@/lib/captain/budget/budget-cash-wallet-client-shared";
import { cashShouldAutoBook } from "@/lib/captain/budget/budget-cash-wallet-shared";
import { atmRecognitionHints } from "@/lib/captain/budget/budget-cash-withdrawal-shared";
import { getBudgetRules } from "@/lib/captain/budget/budget-rules";
import { getBudgetTransactions } from "@/lib/captain/budget/budget-transactions";
import { parseHouseholdPersonFilter } from "@/lib/household/ledger-scope-shared";

const SETTINGS_OFF: CashToggleSettingsClient = { autoCategory: false };

/**
 * The Portemonnaie page's first screen, read on the server so it arrives with
 * the page: the same reads the page made in the browser, in two rounds instead
 * of three. Null hands the load back to the page: when open withdrawals must be
 * booked first (a write, so not during render) or a read fails.
 */
export async function loadCashPageData(input: {
  actorUserId: string;
  person: string | null;
  memberUserId: string | null;
}): Promise<CashPageData | null> {
  const { actorUserId, person, memberUserId } = input;
  const personFilter = parseHouseholdPersonFilter(person);
  try {
    const [settings, next] = await Promise.all([
      getCashToggleSettings(actorUserId).catch(() => SETTINGS_OFF),
      loadCashOverview(actorUserId, personFilter),
    ]);
    const toggles = { autoCategory: settings.autoCategory === true };
    if (
      cashShouldAutoBook({
        autoCategory: toggles.autoCategory,
        open: next.open,
      })
    ) {
      return null;
    }
    const faces = cashFaceWallets(next.wallets, memberUserId, actorUserId);
    const rulesOwnerId = faces[0]?.userId ?? null;
    const [rows, tape, rules] = await Promise.all([
      Promise.all(
        faces.map((wallet) =>
          getBudgetTransactions(
            actorUserId,
            { accountId: wallet.id, unbounded: true },
            personFilter,
          ),
        ),
      ).then((lists) => lists.flat()),
      // A tape miss must not turn the page into the load-failed state.
      loadCashArrivalTape(actorUserId, personFilter).catch(() => []),
      getBudgetRules(
        actorUserId,
        parseHouseholdPersonFilter(rulesOwnerId),
      ).catch(() => []),
    ]);
    return { next, rows, toggles, tape, atmRules: atmRecognitionHints(rules) };
  } catch {
    return null;
  }
}
