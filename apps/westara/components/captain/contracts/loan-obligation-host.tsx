"use client";

import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useTranslations } from "next-intl";
import {
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import {
  type LoanObligationDraft,
  LoanObligationNavProvider,
} from "@/components/captain/contracts/loan-obligation-nav";
import { publishLoanObligationChange } from "@/components/captain/contracts/loan-obligation-refresh";
import { useBaseCurrency } from "@/hooks/use-base-currency";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import type { AccountSettingsRow } from "@/lib/captain/accounts/accounts-settings-shared";
import {
  fetchBudgetRules,
  patchBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import type { BudgetRuleRow } from "@/lib/captain/budget/budget-rules-shared";
import {
  createHouseholdContractClient,
  deleteHouseholdContractClient,
  listHouseholdContractsClient,
  patchHouseholdContractClient,
} from "@/lib/captain/contracts/contracts-api-client";
import type { HouseholdContractRow } from "@/lib/captain/contracts/contracts-shared";
import {
  LOAN_INSTALLMENT_CATEGORY,
  loanObligationRulePayee,
} from "@/lib/captain/contracts/loan-obligation-links-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { HouseholdContractPatchInput } from "@/lib/validations/contracts";

const AccountFormSheet = dynamic(
  () =>
    import("@/components/captain/accounts/account-form-sheet").then(
      (mod) => mod.AccountFormSheet,
    ),
  { ssr: false },
);

const BudgetRuleFormSheet = dynamic(
  () =>
    import("@/components/captain/budget/budget-rule-form-sheet").then(
      (mod) => mod.BudgetRuleFormSheet,
    ),
  { ssr: false },
);

const BudgetContractsFormSheet = dynamic(
  () =>
    import("@/components/captain/contracts/budget-contracts-form-sheet").then(
      (mod) => mod.BudgetContractsFormSheet,
    ),
  { ssr: false },
);

function omitContractStatus(
  input: HouseholdContractPatchInput & { displayName: string },
) {
  const { status: _status, ...body } = input;
  return body;
}

export function LoanObligationHost({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<LoanObligationDraft | null>(null);
  const [session, setSession] = useState(0);
  const generation = useRef(0);

  const openDraft = useCallback((next: LoanObligationDraft) => {
    generation.current += 1;
    setSession(generation.current);
    setDraft(next);
  }, []);

  const closeSheet = useCallback((epoch: number) => {
    if (epoch !== generation.current) return;
    setDraft(null);
  }, []);

  const value = useMemo(() => ({ openDraft }), [openDraft]);

  return (
    <LoanObligationNavProvider value={value}>
      {children}
      <Suspense fallback={null}>
        {draft?.kind === "create-loan" || draft?.kind === "open-loan" ? (
          <LoanDraftSheet
            key={session}
            epoch={session}
            draft={draft}
            onClose={closeSheet}
            onFollowUp={openDraft}
          />
        ) : null}
        {draft?.kind === "create-contract" ||
        draft?.kind === "open-contract" ? (
          <ContractDraftSheet
            key={session}
            epoch={session}
            draft={draft}
            onClose={closeSheet}
            onFollowUp={openDraft}
          />
        ) : null}
        {draft?.kind === "create-rule" || draft?.kind === "open-rule" ? (
          <RuleDraftSheet
            key={session}
            epoch={session}
            draft={draft}
            onClose={closeSheet}
          />
        ) : null}
      </Suspense>
    </LoanObligationNavProvider>
  );
}

function LoanDraftSheet({
  epoch,
  draft,
  onClose,
  onFollowUp,
}: {
  epoch: number;
  draft: Extract<LoanObligationDraft, { kind: "create-loan" | "open-loan" }>;
  onClose: (epoch: number) => void;
  onFollowUp: (draft: LoanObligationDraft) => void;
}) {
  const portfolioBase = useBaseCurrency();
  const queryClient = useQueryClient();
  const { toastCaptainError } = useCaptainErrorToast();
  const t = useTranslations("pages.budgetContracts");
  const [account, setAccount] = useState<AccountSettingsRow | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (draft.kind !== "open-loan") return;
    let cancelled = false;
    void fetchAccountsSettingsClient()
      .then((rows) => {
        if (cancelled) return;
        const row = rows.find((item) => item.id === draft.accountId) ?? null;
        setAccount(row);
        if (!row) setMissing(true);
      })
      .catch((err) => {
        if (!cancelled) {
          toastCaptainError(t("loanLinks.saveError"), err);
          setMissing(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [draft, t, toastCaptainError]);

  useEffect(() => {
    if (missing) onClose(epoch);
  }, [missing, onClose, epoch]);

  if (draft.kind === "open-loan" && !account) return null;

  return (
    <AccountFormSheet
      open
      mode={draft.kind === "create-loan" ? "create" : "edit"}
      account={draft.kind === "open-loan" ? account : null}
      portfolioBase={portfolioBase}
      defaultAccountType="loan"
      defaultName={draft.kind === "create-loan" ? draft.name : undefined}
      onOpenChange={(open) => {
        if (!open) onClose(epoch);
      }}
      onCreated={(created) => {
        if (draft.kind !== "create-loan") return;
        draft.onCreated?.(created.id);
        const followUp = draft.followUpContract;
        if (draft.contractId) {
          void patchHouseholdContractClient(draft.contractId, {
            linkedLoanAccountId: created.id,
          })
            .then(() => publishLoanObligationChange(queryClient))
            .catch((err) => {
              toastCaptainError(t("loanLinks.saveError"), err);
            });
        } else {
          publishLoanObligationChange(queryClient);
        }
        if (followUp) {
          onFollowUp({
            kind: "create-contract",
            displayName: followUp.name,
            linkedLoanAccountId: created.id,
            lastAmount: followUp.amount,
            attachRuleId: followUp.attachRuleId,
            thenRule: false,
            onCreated: followUp.onCreated,
          });
        }
      }}
      onUpdated={() => publishLoanObligationChange(queryClient)}
      onDeleted={() => publishLoanObligationChange(queryClient)}
    />
  );
}

function ContractDraftSheet({
  epoch,
  draft,
  onClose,
  onFollowUp,
}: {
  epoch: number;
  draft: Extract<
    LoanObligationDraft,
    { kind: "create-contract" | "open-contract" }
  >;
  onClose: (epoch: number) => void;
  onFollowUp: (draft: LoanObligationDraft) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { toastCaptainError } = useCaptainErrorToast();
  const queryClient = useQueryClient();
  const [row, setRow] = useState<HouseholdContractRow | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (draft.kind !== "open-contract") return;
    let cancelled = false;
    void listHouseholdContractsClient()
      .then((rows) => {
        if (cancelled) return;
        const match = rows.find((item) => item.id === draft.contractId) ?? null;
        setRow(match);
        if (!match) setMissing(true);
      })
      .catch((err) => {
        if (!cancelled) {
          toastCaptainError(t("loanLinks.saveError"), err);
          setMissing(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [draft, t, toastCaptainError]);

  useEffect(() => {
    if (missing) onClose(epoch);
  }, [missing, onClose, epoch]);

  if (draft.kind === "open-contract" && !row) return null;

  return (
    <BudgetContractsFormSheet
      open
      row={draft.kind === "open-contract" ? row : null}
      draft={
        draft.kind === "create-contract"
          ? {
              displayName: draft.displayName,
              category: LOAN_INSTALLMENT_CATEGORY,
              lastAmount: draft.lastAmount,
              linkedLoanAccountId: draft.linkedLoanAccountId,
            }
          : null
      }
      onOpenChange={(open) => {
        if (!open) onClose(epoch);
      }}
      onSplitAmount={async (created) => {
        setRow(created);
        publishLoanObligationChange(queryClient);
      }}
      onSaved={async (input, options) => {
        try {
          const saved = row
            ? await patchHouseholdContractClient(row.id, input)
            : await createHouseholdContractClient(
                omitContractStatus({
                  ...input,
                  displayName: input.displayName,
                }),
              );
          if (draft.kind === "create-contract" && draft.attachRuleId && !row) {
            await patchBudgetRuleClient(draft.attachRuleId, {
              linkedContractId: saved.id,
            });
          }
          if (draft.kind === "create-contract") draft.onCreated?.(saved.id);
          publishLoanObligationChange(queryClient);
          if (options?.keepOpen) {
            setRow(saved);
            toast.success(t("saved"));
            return saved;
          }
          toast.success(t("saved"));
          if (draft.kind === "create-contract" && draft.thenRule) {
            onFollowUp({
              kind: "create-rule",
              payee: loanObligationRulePayee(saved.displayName),
              linkedContractId: saved.id,
              amount: saved.lastAmount,
            });
            return saved;
          }
          onClose(epoch);
          return saved;
        } catch (err) {
          toastCaptainError(t("saveError"), err);
          return undefined;
        }
      }}
      onDeleted={
        draft.kind === "open-contract" && row
          ? async () => {
              try {
                await deleteHouseholdContractClient(row.id);
                publishLoanObligationChange(queryClient);
                onClose(epoch);
              } catch (err) {
                toastCaptainError(t("saveError"), err);
              }
            }
          : undefined
      }
    />
  );
}

function RuleDraftSheet({
  epoch,
  draft,
  onClose,
}: {
  epoch: number;
  draft: Extract<LoanObligationDraft, { kind: "create-rule" | "open-rule" }>;
  onClose: (epoch: number) => void;
}) {
  const t = useTranslations("pages.budgetContracts");
  const { toastCaptainError } = useCaptainErrorToast();
  const queryClient = useQueryClient();
  const [rule, setRule] = useState<BudgetRuleRow | null>(null);
  const [missing, setMissing] = useState(false);

  useEffect(() => {
    if (draft.kind !== "open-rule") return;
    let cancelled = false;
    void fetchBudgetRules()
      .then((rows) => {
        if (cancelled) return;
        const match = rows.find((item) => item.id === draft.ruleId) ?? null;
        setRule(match);
        if (!match) setMissing(true);
      })
      .catch((err) => {
        if (!cancelled) {
          toastCaptainError(t("loanLinks.saveError"), err);
          setMissing(true);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [draft, t, toastCaptainError]);

  useEffect(() => {
    if (missing) onClose(epoch);
  }, [missing, onClose, epoch]);

  if (draft.kind === "open-rule" && !rule) return null;

  const creating = draft.kind === "create-rule";
  return (
    <BudgetRuleFormSheet
      open
      mode={creating ? "create" : "edit"}
      rule={creating ? null : rule}
      scratch={false}
      initialPayee={creating ? draft.payee : undefined}
      initialCategory={LOAN_INSTALLMENT_CATEGORY}
      initialFlow="expense"
      initialAmount={creating ? draft.amount : undefined}
      initialAmountMode={
        creating && draft.amount != null && draft.amount > 0 ? "exact" : "any"
      }
      initialLinkedContractId={creating ? draft.linkedContractId : undefined}
      showApplyPast={false}
      onOpenChange={(open) => {
        if (!open) onClose(epoch);
      }}
      onSaved={() => publishLoanObligationChange(queryClient)}
    />
  );
}
