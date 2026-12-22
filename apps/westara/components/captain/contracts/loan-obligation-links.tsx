"use client";

import { useQuery } from "@tanstack/react-query";
import { ArrowRight, Handshake, ListFilter, Scale } from "lucide-react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { type ReactNode, Suspense, useMemo, useState } from "react";

import { AccountsHubActionButton } from "@/components/captain/accounts/accounts-hub-action-button";
import { useLoanObligationNav } from "@/components/captain/contracts/loan-obligation-nav";
import { usePublishLoanObligationChange } from "@/components/captain/contracts/loan-obligation-refresh";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { fetchAccountsSettingsClient } from "@/lib/captain/accounts/accounts-client-shared";
import {
  fetchBudgetRules,
  patchBudgetRuleClient,
} from "@/lib/captain/budget/budget-rules-client-shared";
import {
  listHouseholdContractsClient,
  patchHouseholdContractClient,
} from "@/lib/captain/contracts/contracts-api-client";
import { visibleContractName } from "@/lib/captain/contracts/contracts-shared";
import {
  type LoanObligationAnchorKind,
  type LoanObligationRef,
  loanObligationAccountName,
  loanObligationContractName,
  loanObligationRulePayee,
  resolveLoanObligationView,
} from "@/lib/captain/contracts/loan-obligation-links-shared";

const TEXT_BTN =
  "captain-type-meta captain-focus-ring captain-touch inline-flex min-h-11 items-center text-left text-muted-foreground underline-offset-2 hover:text-foreground hover:underline";

export type LoanObligationLinksAnchor =
  | { kind: "loan"; id: string; name: string }
  | {
      kind: "contract";
      id: string | null;
      name: string;
      loanAccountId: string | null;
      amount: number | null;
    }
  | {
      kind: "rule";
      id: string | null;
      payee: string;
      contractId: string | null;
      amount: number | null;
    };

type LinksProps = {
  anchor: LoanObligationLinksAnchor;
  /** Unsaved contract form keeps the Kredit until save. */
  onLoanAccountIdChange?: (id: string | null) => void;
  /** Unsaved rule form keeps the Vertrag until save. */
  onContractIdChange?: (id: string | null) => void;
  /** Save a new contract and return its id so a rule can point at it. */
  onPersistContract?: () => Promise<string | null>;
};

type Chooser = "loan" | "contract" | "rule" | "rule-contract" | null;

export function LoanObligationLinks(props: LinksProps) {
  const t = useTranslations("pages.budgetContracts");
  return (
    <Suspense
      fallback={
        <section
          className="space-y-2.5"
          aria-busy="true"
          aria-label={t("loanLinks.title")}
          data-testid="loan-obligation-links"
        >
          <p className="bridge-section-label">{t("loanLinks.title")}</p>
        </section>
      }
    >
      <LoanObligationLinksBody {...props} />
    </Suspense>
  );
}

function LoanObligationLinksBody({
  anchor,
  onLoanAccountIdChange,
  onContractIdChange,
  onPersistContract,
}: LinksProps) {
  const t = useTranslations("pages.budgetContracts");
  const { toastCaptainError } = useCaptainErrorToast();
  const nav = useLoanObligationNav();
  const publish = usePublishLoanObligationChange();
  const person = useSearchParams().get("person");
  const [busy, setBusy] = useState(false);
  const [chooser, setChooser] = useState<Chooser>(null);
  const [pendingRuleId, setPendingRuleId] = useState<string | null>(null);

  const graph = useQuery({
    queryKey: ["loan-obligation-graph", person ?? ""],
    queryFn: async () => {
      const [accounts, contracts, rules] = await Promise.all([
        fetchAccountsSettingsClient(),
        listHouseholdContractsClient(person),
        fetchBudgetRules(),
      ]);
      return { accounts, contracts, rules };
    },
  });

  const view = useMemo(() => {
    const accounts = graph.data?.accounts ?? [];
    const contracts = graph.data?.contracts ?? [];
    const rules = graph.data?.rules ?? [];
    return resolveLoanObligationView({
      anchor: anchor.kind,
      loanId: anchor.kind === "loan" ? anchor.id : loanIdOf(anchor),
      contractId:
        anchor.kind === "rule" ? anchor.contractId : contractIdOf(anchor),
      ruleId: anchor.kind === "rule" ? anchor.id : null,
      accounts: accounts.map((row) => ({
        id: row.id,
        name: row.name,
        isActive: row.isActive,
        accountType: row.accountType,
        aisRemoteKind: row.aisRemoteKind,
      })),
      contracts: contracts.map((row) => ({
        id: row.id,
        displayName: row.displayName,
        category: row.category,
        kind: row.kind,
        status: row.status,
        linkedLoanAccountId: row.linkedLoanAccountId,
      })),
      rules: rules.map((row) => ({
        id: row.id,
        payeeContains: row.payeeContains,
        displayPayee: row.displayPayee,
        category: row.category,
        linkedContractId: row.linkedContractId ?? null,
      })),
    });
  }, [anchor, graph.data]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    try {
      await task();
      publish();
      setChooser(null);
      setPendingRuleId(null);
    } catch (err) {
      toastCaptainError(t("loanLinks.saveError"), err);
    } finally {
      setBusy(false);
    }
  }

  async function contractIdForRule(): Promise<string | null> {
    if (anchor.kind === "contract") {
      if (anchor.id) return anchor.id;
      return (await onPersistContract?.()) ?? null;
    }
    if (anchor.kind === "loan") {
      return view.ruleContractChoices[0]?.id ?? null;
    }
    return anchor.contractId;
  }

  function openLoanDraft() {
    const nameSource = anchorName(anchor);
    const contractId =
      anchor.kind === "contract"
        ? anchor.id
        : anchor.kind === "rule"
          ? anchor.contractId
          : null;
    const needsContract = anchor.kind === "rule" && !anchor.contractId;
    nav.openDraft({
      kind: "create-loan",
      name: loanObligationAccountName(nameSource),
      contractId,
      followUpContract: needsContract
        ? {
            name: loanObligationContractName(anchor.payee),
            amount: anchor.amount,
            attachRuleId: anchor.id,
            onCreated: (id) => onContractIdChange?.(id),
          }
        : null,
      onCreated: (accountId) => onLoanAccountIdChange?.(accountId),
    });
  }

  function openContractDraft() {
    const loanId =
      anchor.kind === "loan"
        ? anchor.id
        : anchor.kind === "contract"
          ? anchor.loanAccountId
          : (view.loan?.id ?? null);
    nav.openDraft({
      kind: "create-contract",
      displayName: loanObligationContractName(anchorName(anchor)),
      linkedLoanAccountId: loanId,
      lastAmount: anchor.kind === "loan" ? null : anchor.amount,
      attachRuleId: anchor.kind === "rule" ? anchor.id : null,
      thenRule: false,
      onCreated: (id) => onContractIdChange?.(id),
    });
  }

  function openRuleDraft(contractId: string, label: string) {
    nav.openDraft({
      kind: "create-rule",
      payee: loanObligationRulePayee(label),
      linkedContractId: contractId,
      amount: anchor.kind === "loan" ? null : anchor.amount,
    });
  }

  async function startCreateRule() {
    try {
      await startCreateRuleInner();
    } catch (err) {
      toastCaptainError(t("loanLinks.saveError"), err);
    }
  }

  async function startCreateRuleInner() {
    if (anchor.kind === "loan" && view.ruleContractChoices.length === 0) {
      nav.openDraft({
        kind: "create-contract",
        displayName: loanObligationContractName(anchor.name),
        linkedLoanAccountId: anchor.id,
        lastAmount: null,
        attachRuleId: null,
        thenRule: true,
      });
      return;
    }
    if (anchor.kind === "loan" && view.ruleContractChoices.length > 1) {
      setChooser("rule-contract");
      setPendingRuleId(null);
      return;
    }
    const contractId = await contractIdForRule();
    if (!contractId) return;
    const label =
      anchor.kind === "loan"
        ? (view.ruleContractChoices[0]?.label ?? anchor.name)
        : anchorName(anchor);
    openRuleDraft(contractId, label);
  }

  function labelOf(ref: LoanObligationRef, kind: LoanObligationAnchorKind) {
    if (kind === "contract")
      return visibleContractName(ref.label, t("untitled"));
    return ref.label.trim() || t(`loanLinks.${kind}`);
  }

  if (graph.isPending) {
    return (
      <section
        className="space-y-2.5"
        aria-busy="true"
        aria-label={t("loanLinks.title")}
        data-testid="loan-obligation-links"
      >
        <p className="bridge-section-label">{t("loanLinks.title")}</p>
      </section>
    );
  }

  return (
    <section
      className="space-y-2.5"
      aria-label={t("loanLinks.title")}
      data-testid="loan-obligation-links"
    >
      <div className="space-y-1">
        <p className="bridge-section-label">{t("loanLinks.title")}</p>
        <p className="captain-type-meta text-pretty text-muted-foreground">
          {t("loanLinks.caption")}
        </p>
      </div>
      <div className="grid gap-2">
        {anchor.kind !== "loan" ? (
          <ObligationSlot
            testId="loan"
            icon={<Handshake className="size-4" />}
            title={t("loanLinks.loan")}
            linked={view.loan ? [view.loan] : []}
            choices={view.loanChoices}
            chooserOpen={chooser === "loan"}
            busy={busy}
            createLabel={t("loanLinks.createLoan")}
            linkLabel={t("loanLinks.linkLoan")}
            changeLabel={t("loanLinks.change")}
            unlinkLabel={t("loanLinks.unlink")}
            createNewLabel={t("loanLinks.createNew")}
            labelFor={(ref) => labelOf(ref, "loan")}
            openAria={(name) => t("loanLinks.openLoan", { name })}
            onToggleChooser={() =>
              setChooser((current) => (current === "loan" ? null : "loan"))
            }
            onOpen={(id) => nav.openDraft({ kind: "open-loan", accountId: id })}
            onCreate={openLoanDraft}
            onLink={(id) =>
              void run(async () => {
                onLoanAccountIdChange?.(id);
                const contractId =
                  anchor.kind === "contract"
                    ? anchor.id
                    : anchor.kind === "rule"
                      ? anchor.contractId
                      : null;
                if (!contractId) return;
                await patchHouseholdContractClient(contractId, {
                  linkedLoanAccountId: id,
                });
              })
            }
            onUnlink={() =>
              void run(async () => {
                onLoanAccountIdChange?.(null);
                const contractId =
                  anchor.kind === "contract"
                    ? anchor.id
                    : anchor.kind === "rule"
                      ? anchor.contractId
                      : null;
                if (!contractId) return;
                await patchHouseholdContractClient(contractId, {
                  linkedLoanAccountId: null,
                });
              })
            }
          />
        ) : null}
        {anchor.kind !== "contract" ? (
          <ObligationSlot
            testId="contract"
            icon={<Scale className="size-4" />}
            title={t("loanLinks.contract")}
            linked={view.contracts}
            choices={view.contractChoices}
            chooserOpen={chooser === "contract"}
            busy={busy}
            many
            createLabel={t("loanLinks.createContract")}
            linkLabel={t("loanLinks.linkContract")}
            changeLabel={t("loanLinks.change")}
            unlinkLabel={t("loanLinks.unlink")}
            createNewLabel={t("loanLinks.createNew")}
            labelFor={(ref) => labelOf(ref, "contract")}
            openAria={(name) => t("loanLinks.openContract", { name })}
            onToggleChooser={() =>
              setChooser((current) =>
                current === "contract" ? null : "contract",
              )
            }
            onOpen={(id) =>
              nav.openDraft({ kind: "open-contract", contractId: id })
            }
            onCreate={openContractDraft}
            onLink={(id) =>
              void run(async () => {
                if (anchor.kind === "loan") {
                  await patchHouseholdContractClient(id, {
                    linkedLoanAccountId: anchor.id,
                  });
                  return;
                }
                onContractIdChange?.(id);
                if (anchor.kind === "rule" && anchor.id) {
                  await patchBudgetRuleClient(anchor.id, {
                    linkedContractId: id,
                  });
                }
              })
            }
            onUnlink={(id) =>
              void run(async () => {
                if (anchor.kind === "loan") {
                  await patchHouseholdContractClient(id, {
                    linkedLoanAccountId: null,
                  });
                  return;
                }
                onContractIdChange?.(null);
                if (anchor.id) {
                  await patchBudgetRuleClient(anchor.id, {
                    linkedContractId: null,
                  });
                }
              })
            }
          />
        ) : null}
        {anchor.kind !== "rule" ? (
          <ObligationSlot
            testId="rule"
            icon={<ListFilter className="size-4" />}
            title={t("loanLinks.rule")}
            linked={view.rules}
            choices={
              anchor.kind === "loan" && view.ruleContractChoices.length === 0
                ? []
                : view.ruleChoices
            }
            chooserOpen={chooser === "rule" || chooser === "rule-contract"}
            chooserChoices={
              chooser === "rule-contract" ? view.ruleContractChoices : undefined
            }
            chooserLabelFor={
              chooser === "rule-contract"
                ? (ref) => labelOf(ref, "contract")
                : undefined
            }
            chooserHint={
              chooser === "rule-contract"
                ? t("loanLinks.pickContract")
                : undefined
            }
            busy={busy}
            many
            createLabel={t("loanLinks.createRule")}
            linkLabel={t("loanLinks.linkRule")}
            changeLabel={t("loanLinks.change")}
            unlinkLabel={t("loanLinks.unlink")}
            createNewLabel={t("loanLinks.createNew")}
            labelFor={(ref) => labelOf(ref, "rule")}
            openAria={(name) => t("loanLinks.openRule", { name })}
            onToggleChooser={() =>
              setChooser((current) => (current === "rule" ? null : "rule"))
            }
            onOpen={(id) => nav.openDraft({ kind: "open-rule", ruleId: id })}
            onCreate={() => void startCreateRule()}
            onLink={(id) => {
              if (chooser === "rule-contract") {
                const ruleId = pendingRuleId;
                if (!ruleId) {
                  const picked = view.ruleContractChoices.find(
                    (row) => row.id === id,
                  );
                  openRuleDraft(id, picked?.label || anchorName(anchor));
                  setChooser(null);
                  return;
                }
                void run(async () => {
                  await patchBudgetRuleClient(ruleId, { linkedContractId: id });
                });
                return;
              }
              if (
                anchor.kind === "loan" &&
                view.ruleContractChoices.length > 1
              ) {
                setPendingRuleId(id);
                setChooser("rule-contract");
                return;
              }
              void run(async () => {
                const contractId = await contractIdForRule();
                if (!contractId) return;
                await patchBudgetRuleClient(id, {
                  linkedContractId: contractId,
                });
              });
            }}
            onUnlink={(id) =>
              void run(async () => {
                await patchBudgetRuleClient(id, { linkedContractId: null });
              })
            }
          />
        ) : null}
      </div>
    </section>
  );
}

function anchorName(anchor: LoanObligationLinksAnchor): string {
  if (anchor.kind === "rule") return anchor.payee;
  return anchor.name;
}

function loanIdOf(anchor: LoanObligationLinksAnchor): string | null {
  if (anchor.kind === "contract") return anchor.loanAccountId;
  return null;
}

function contractIdOf(anchor: LoanObligationLinksAnchor): string | null {
  if (anchor.kind === "contract") return anchor.id;
  return null;
}

function ObligationSlot({
  testId,
  icon,
  title,
  linked,
  choices,
  chooserOpen,
  chooserChoices,
  chooserLabelFor,
  chooserHint,
  busy,
  many = false,
  createLabel,
  linkLabel,
  changeLabel,
  unlinkLabel,
  createNewLabel,
  labelFor,
  openAria,
  onToggleChooser,
  onOpen,
  onCreate,
  onLink,
  onUnlink,
}: {
  testId: string;
  icon: ReactNode;
  title: string;
  linked: LoanObligationRef[];
  choices: LoanObligationRef[];
  chooserOpen: boolean;
  chooserChoices?: LoanObligationRef[];
  chooserLabelFor?: (ref: LoanObligationRef) => string;
  chooserHint?: string;
  busy: boolean;
  many?: boolean;
  createLabel: string;
  linkLabel: string;
  changeLabel: string;
  unlinkLabel: string;
  createNewLabel: string;
  labelFor: (ref: LoanObligationRef) => string;
  openAria: (name: string) => string;
  onToggleChooser: () => void;
  onOpen: (id: string) => void;
  onCreate: () => void;
  onLink: (id: string) => void;
  onUnlink: (id: string) => void;
}) {
  const shownChoices = chooserChoices ?? choices;
  const hasLinked = linked.length > 0;
  const outlineLabel = choices.length > 0 ? linkLabel : createLabel;

  return (
    <div className="space-y-1" data-testid={`loan-obligation-${testId}`}>
      <p className="captain-type-meta text-muted-foreground">{title}</p>
      {hasLinked ? (
        <ul className="grid gap-0.5">
          {linked.map((ref) => {
            const label = labelFor(ref);
            return (
              <li key={ref.id} className="flex items-center gap-3">
                <button
                  type="button"
                  className={`${TEXT_BTN} min-w-0 flex-1 truncate`}
                  aria-label={openAria(label)}
                  disabled={busy}
                  onClick={() => onOpen(ref.id)}
                >
                  {label}
                </button>
                {many ? (
                  <button
                    type="button"
                    className={`${TEXT_BTN} shrink-0`}
                    disabled={busy}
                    onClick={() => onUnlink(ref.id)}
                  >
                    {unlinkLabel}
                  </button>
                ) : (
                  <button
                    type="button"
                    className={`${TEXT_BTN} shrink-0`}
                    disabled={busy}
                    onClick={onToggleChooser}
                  >
                    {changeLabel}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      ) : (
        <AccountsHubActionButton
          type="button"
          actionVariant="secondary"
          leading={icon}
          trailing={<ArrowRight className="size-4" />}
          disabled={busy}
          data-testid={`loan-obligation-${choices.length > 0 ? "link" : "create"}-${testId}`}
          onClick={() => {
            if (choices.length > 0) onToggleChooser();
            else onCreate();
          }}
        >
          {outlineLabel}
        </AccountsHubActionButton>
      )}
      {hasLinked && many ? (
        <div className="flex flex-wrap gap-x-4">
          {choices.length > 0 ? (
            <button
              type="button"
              className={TEXT_BTN}
              disabled={busy}
              onClick={onToggleChooser}
            >
              {linkLabel}
            </button>
          ) : null}
          <button
            type="button"
            className={TEXT_BTN}
            disabled={busy}
            data-testid={`loan-obligation-create-${testId}`}
            onClick={onCreate}
          >
            {createLabel}
          </button>
        </div>
      ) : null}
      {chooserOpen ? (
        <div className="grid gap-1 rounded-md border border-border/40 p-1">
          {chooserHint ? (
            <p className="captain-type-meta px-3 py-2 text-muted-foreground">
              {chooserHint}
            </p>
          ) : null}
          <ul className="max-h-60 overflow-y-auto">
            {shownChoices.map((ref) => (
              <li key={ref.id}>
                <button
                  type="button"
                  className="captain-focus-ring captain-touch flex min-h-11 w-full items-center rounded-md px-3 text-left text-sm hover:bg-muted/50"
                  disabled={busy}
                  onClick={() => onLink(ref.id)}
                >
                  {(chooserLabelFor ?? labelFor)(ref)}
                </button>
              </li>
            ))}
          </ul>
          {chooserChoices == null ? (
            <button
              type="button"
              className={`${TEXT_BTN} px-3`}
              disabled={busy}
              data-testid={`loan-obligation-create-${testId}`}
              onClick={onCreate}
            >
              {createNewLabel}
            </button>
          ) : null}
          {!many && hasLinked ? (
            <button
              type="button"
              className={`${TEXT_BTN} px-3`}
              disabled={busy}
              onClick={() => onUnlink(linked[0]?.id ?? "")}
            >
              {unlinkLabel}
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
