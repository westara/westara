import "server-only";

import { eq } from "drizzle-orm";

import type { CaptainDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";

export type CashWalletSettings = {
  autoCategory: boolean;
  mirrorGiroDeposits: boolean;
  netWorthViewGroups: boolean;
  locale: string;
};

/** Defaults match migration 0171. Auto-book stays off. */
export const CASH_WALLET_SETTINGS_DEFAULTS: CashWalletSettings = {
  autoCategory: false,
  mirrorGiroDeposits: false,
  netWorthViewGroups: false,
  locale: "en",
};

/** Per-user Portemonnaie settings (migration 0171). Missing row = defaults. */
export async function loadCashWalletSettings(
  db: CaptainDb,
  userId: string,
): Promise<CashWalletSettings> {
  const [row] = await db
    .select({
      autoCategory: userSettings.cashAutoCategory,
      mirrorGiroDeposits: userSettings.cashMirrorGiroDeposits,
      netWorthViewGroups: userSettings.netWorthViewGroups,
      locale: userSettings.locale,
    })
    .from(userSettings)
    .where(eq(userSettings.userId, userId))
    .limit(1);
  if (!row) return { ...CASH_WALLET_SETTINGS_DEFAULTS };
  return {
    autoCategory: row.autoCategory,
    mirrorGiroDeposits: row.mirrorGiroDeposits,
    netWorthViewGroups: row.netWorthViewGroups,
    locale: row.locale || CASH_WALLET_SETTINGS_DEFAULTS.locale,
  };
}
