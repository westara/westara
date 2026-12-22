/** Client fetch helpers for Actuals split / unsplit. */

import {
  CaptainFetchError,
  captainFetchJson,
} from "@/lib/api/captain-fetch-shared";
import { BudgetTransactionApiError } from "@/lib/captain/budget/budget-transactions-client-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { withHouseholdPersonQuery } from "@/lib/household/ledger-scope-shared";
import type { BudgetTransactionSplitInput } from "@/lib/validations";

export type BudgetSplitClientResult = {
  identity: BudgetTransactionRow;
  legs: BudgetTransactionRow[];
  enabled?: boolean;
};

function toSplitError(
  err: unknown,
  fallback: string,
): BudgetTransactionApiError {
  if (err instanceof BudgetTransactionApiError) return err;
  if (err instanceof CaptainFetchError) {
    return new BudgetTransactionApiError(err.message || fallback, err.status, {
      requestId: err.requestId,
    });
  }
  if (err instanceof Error) {
    return new BudgetTransactionApiError(err.message || fallback, 0);
  }
  return new BudgetTransactionApiError(fallback, 0);
}

export async function getBudgetSplitGroupClient(
  id: string,
  person?: string | null,
): Promise<BudgetSplitClientResult> {
  try {
    const data = await captainFetchJson<{
      identity?: BudgetTransactionRow;
      legs?: BudgetTransactionRow[];
      enabled?: boolean;
    }>(
      withHouseholdPersonQuery(`/api/budget/transactions/${id}/split`, person),
    );
    if (!data.identity) {
      throw new BudgetTransactionApiError("Could not load split", 500);
    }
    return {
      identity: data.identity,
      legs: data.legs ?? [],
      enabled: data.enabled,
    };
  } catch (err) {
    throw toSplitError(err, "Could not load split");
  }
}

export async function splitBudgetTransactionClient(
  id: string,
  input: BudgetTransactionSplitInput,
  person?: string | null,
): Promise<BudgetSplitClientResult> {
  try {
    const data = await captainFetchJson<{
      identity?: BudgetTransactionRow;
      legs?: BudgetTransactionRow[];
    }>(
      withHouseholdPersonQuery(`/api/budget/transactions/${id}/split`, person),
      {
        method: "POST",
        body: JSON.stringify(input),
      },
    );
    if (!data.identity) {
      throw new BudgetTransactionApiError("Could not split booking", 500);
    }
    return { identity: data.identity, legs: data.legs ?? [] };
  } catch (err) {
    throw toSplitError(err, "Could not split booking");
  }
}

export async function unsplitBudgetTransactionClient(
  id: string,
  person?: string | null,
): Promise<BudgetTransactionRow> {
  try {
    const data = await captainFetchJson<{ row?: BudgetTransactionRow }>(
      withHouseholdPersonQuery(
        `/api/budget/transactions/${id}/unsplit`,
        person,
      ),
      { method: "POST" },
    );
    if (!data.row) {
      throw new BudgetTransactionApiError("Could not undo the split", 500);
    }
    return data.row;
  } catch (err) {
    throw toSplitError(err, "Could not undo the split");
  }
}
