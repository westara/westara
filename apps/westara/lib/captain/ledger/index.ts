/**
 * Ledger cost engines (pure) — open Fleet + realized/closed sells.
 * Default product path: FIFO lots; average-cost remains for method=average.
 */
export {
  type AvgCostPosition,
  applyAvgCostDecrease,
  applyAvgCostIncrease,
  settlementAwareBaseTotal,
  unitCostBaseForIncrease,
  unitCostForIncrease,
} from "@/lib/captain/ledger/avg-cost";
export { POSITION_QTY_EPSILON } from "@/lib/captain/ledger/constants";
export {
  type CostBasisMethod,
  normalizeCostBasisMethod,
} from "@/lib/captain/ledger/cost-basis-method-shared";
export { ledgerEventSortKey } from "@/lib/captain/ledger/event-order";
export {
  applyFifoDecrease,
  applyFifoDecreaseWithBasis,
  applyFifoIncrease,
  applyFifoOpeningBalance,
  applyFifoStockSplit,
  type FifoDecreaseResult,
  type FifoLot,
  type FifoPosition,
  fifoLotUnitCost,
  fifoLotUnitCostBase,
} from "@/lib/captain/ledger/fifo-cost";
export type { LedgerPositionEvent } from "@/lib/captain/ledger/types";
