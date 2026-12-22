/** Client-safe household cash / envelope snapshot for Bridge overview. */

export type BridgeHouseholdCashSnapshot = {
  year: number;
  month: number;
  availableCash: number;
  cashOnHand: number;
  hasInvestments: boolean;
  hasHousehold: boolean;
  hasPortfolio: boolean;
  cashSharePct: number;
  investSharePct: number;
  cashAccountId: string | null;
  cashAccountTransactionCount: number;
};
