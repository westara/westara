import type { getTranslations } from "next-intl/server";

import type { BridgeAccountSummaryId } from "@/lib/captain/bridge/bridge-account-card-shared";

type BridgePageMessages = Awaited<ReturnType<typeof getTranslations>>;

export function preciousMetalFootnoteLabel(
  tAccounts: BridgePageMessages,
  metal: string | null | undefined,
): string {
  switch (metal) {
    case "gold":
      return tAccounts("illiquid.metals.gold");
    case "silver":
      return tAccounts("illiquid.metals.silver");
    case "platinum":
      return tAccounts("illiquid.metals.platinum");
    case "palladium":
      return tAccounts("illiquid.metals.palladium");
    case "other":
      return tAccounts("illiquid.metals.other");
    default:
      return "";
  }
}

/** `Verträge / Monat` → `/ Monat`. The label stays the noun. */
export function perMonthUnit(hint: string): string | null {
  const slash = hint.lastIndexOf("/");
  if (slash < 0) return null;
  const unit = hint.slice(slash).trim();
  return unit.length > 0 ? unit : null;
}

export function bridgeAccountSummaryLabel(
  id: BridgeAccountSummaryId,
  count: number,
  tBankAis: BridgePageMessages,
  tAccounts: BridgePageMessages,
  tBridge: BridgePageMessages,
  /** Portemonnaie v3: the cash row reads "Portemonnaie" (cash.accountRowLabel). */
  tCash?: BridgePageMessages,
): string {
  if (id === "cashOnHand" && tCash) return tCash("accountRowLabel");
  if (count > 1) {
    switch (id) {
      case "giro":
        return tBridge("kpi.accountsTypeMany.giro");
      case "savings":
        return tBridge("kpi.accountsTypeMany.savings");
      case "bausparen":
        return tBridge("kpi.accountsTypeMany.bausparen");
      case "card":
        return tBridge("kpi.accountsTypeMany.card");
      case "cashOnHand":
        return tBridge("kpi.accountsTypeMany.cashOnHand");
      case "depot":
        return tBridge("kpi.accountsTypeMany.depot");
      case "bitcoin":
        return tBridge("kpi.accountsTypeMany.bitcoin");
      case "loan":
        return tBridge("kpi.accountsTypeMany.loan");
      case "membership":
        return tBridge("kpi.accountsTypeMany.membership");
      case "other":
        return tBridge("kpi.accountsTypeMany.other");
      case "illiquidHome":
        return tBridge("kpi.accountsTypeMany.illiquidHome");
      case "illiquidVehicle":
        return tBridge("kpi.accountsTypeMany.illiquidVehicle");
      case "illiquidValuable":
        return tBridge("kpi.accountsTypeMany.illiquidValuable");
      case "illiquidMisc":
        return tBridge("kpi.accountsTypeMany.illiquidMisc");
      case "illiquid":
        return tBridge("kpi.accountsTypeMany.illiquid");
      case "receivable":
        return tBridge("kpi.accountsTypeMany.receivable");
    }
  }
  switch (id) {
    case "giro":
      return tBankAis("kindCash");
    case "savings":
      return tBankAis("kindSavings");
    case "bausparen":
      return tBankAis("kindBausparen");
    case "card":
      return tBankAis("kindCard");
    case "cashOnHand":
      return tBridge("kpi.accountsCashOnHand");
    case "depot":
      return tBankAis("kindDepot");
    case "bitcoin":
      return tBridge("kpi.accountsBitcoin");
    case "loan":
      return tBankAis("kindLoan");
    case "membership":
      return tBankAis("kindMembership");
    case "other":
      return tAccounts("typesList.other");
    case "illiquidHome":
      return tAccounts("typesList.home");
    case "illiquidVehicle":
      return tAccounts("typesList.vehicle");
    case "illiquidValuable":
      return tAccounts("typesList.valuable");
    case "illiquidMisc":
      return tAccounts("illiquid.typePicker.names.misc");
    case "illiquid":
      return tBridge("charts.slices.illiquid");
    case "receivable":
      return tAccounts("typesList.receivable");
  }
}
