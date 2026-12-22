import { isReceivableAccountType } from "@/lib/captain/receivables/receivable-types-shared";

/**
 * Borrower labels are another person's data.
 * Outbound AI context gets a stable placeholder, never the stored label.
 */
export function maskAccountsForXaiOutbound<
  T extends { name: string; accountType?: string | null },
>(accounts: readonly T[]): T[] {
  let index = 0;
  return accounts.map((account) => {
    if (!isReceivableAccountType(account.accountType)) return account;
    index += 1;
    return { ...account, name: `Forderung ${index}` };
  });
}
