import type { UserInstrumentRow } from "@/lib/captain/pricing/instrument-shared";
import type {
  LogbookListPatch,
  LogbookListResult,
  LogbookRow,
  LogbookYearOption,
} from "@/lib/captain/reports/logbook-shared";

export type LogbookAccount = {
  id: string;
  name: string;
  color: string | null;
  accountType?: string | null;
};

export type LogbookTableProps = {
  initialList: LogbookListResult;
  filterAccounts: LogbookAccount[];
  accountTransactionCounts: Record<string, number>;
  transactionYears: LogbookYearOption[];
  accountFilters?: string[];
  onAccountFiltersChange?: (accountIds: string[]) => void;
  yearFilters?: number[];
  onYearFiltersChange?: (years: number[]) => void;
  typeFilters?: string[];
  onTypeFiltersChange?: (types: string[]) => void;
  initialQuery?: string;
  onQueryChange?: (query: string) => void;
  onClearScopeFilters?: () => void;
  listVersion: number;
  optimisticPatch?: LogbookListPatch | null;
  optimisticVersion?: number;
  onEditRow: (row: LogbookRow) => void;
  onAddTransaction?: () => void;
  onMutation: (
    patch?: LogbookListPatch,
    options?: { refresh?: boolean },
  ) => void;
  knownInstruments?: UserInstrumentRow[];
  onConfigureFeed?: (instrument: UserInstrumentRow) => void;
  highlightTransactionId?: string | null;
  hasPanelFiltersOnLoad?: boolean;
  baseCurrency?: string;
};
