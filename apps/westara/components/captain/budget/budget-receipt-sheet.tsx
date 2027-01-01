"use client";

import { AlertCircle, FileText } from "lucide-react";
import { useRef, useState } from "react";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetFooterPrimary,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { BudgetWritableCategoryField } from "@/components/captain/budget/budget-writable-category-field";
import { CaptainHelpTopicLink } from "@/components/captain/captain-help-topic-link";
import { CaptainImportDropzone } from "@/components/captain/import/captain-import-dropzone";
import { NoBuiltInAiHint } from "@/components/captain/intelligence/no-built-in-ai-notice";
import {
  FormattedAmount,
  FormattedDate,
} from "@/components/ui/formatted-amount";
import { useBudgetCategoryOptions } from "@/hooks/use-budget-category-options";
import { type BudgetCopy, useBudgetCopy } from "@/hooks/use-budget-copy";
import { useBudgetCustomCategories } from "@/hooks/use-budget-custom-categories";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatBaseMoney } from "@/hooks/use-format-base-money";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { useNoBuiltInAiSource } from "@/hooks/use-no-built-in-ai-source";
import type { BudgetCategoryOption } from "@/lib/captain/budget/budget-categories-shared";
import { BUDGET_ACTUALS_CATEGORY_ICON_STYLE } from "@/lib/captain/budget/budget-category-icons-shared";
import {
  applyAmazonReceiptClient,
  previewAmazonReceiptClient,
  receiptPreviewErrorCopy,
} from "@/lib/captain/budget/budget-receipt-client-shared";
import {
  type AmazonReceiptProposal,
  amazonReceiptProductLabels,
  amazonReceiptRemainderEuros,
  withAmazonReceiptCategory,
} from "@/lib/captain/budget/budget-receipt-match-shared";
import type { BudgetTransactionRow } from "@/lib/captain/budget/budget-transactions-shared";
import { BUDGET_ACTUALS_RECEIPT_HELP_HREF } from "@/lib/captain/budget/budget-ui-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { withBusy } from "@/lib/react/with-busy-shared";
import { cn } from "@/lib/utils";

const CHECKBOX_CLASS =
  "size-5 shrink-0 rounded border-border accent-[var(--captain-gold)]";

const CATEGORY_SELECT_CLASS =
  "budget-form-select captain-touch h-11 w-full min-h-11 sm:h-10 sm:min-h-10";

function nextReceiptPartKey(
  proposalId: string,
  part: AmazonReceiptProposal["parts"][number],
  seen: Map<string, number>,
): string {
  const base = `${proposalId}:${part.category}:${part.amount}:${part.notes ?? ""}`;
  const count = seen.get(base) ?? 0;
  seen.set(base, count + 1);
  return count === 0 ? base : `${base}:${count}`;
}

type BudgetReceiptSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  year: number;
  month: number | "all";
  rows: readonly BudgetTransactionRow[];
  person?: string | null;
  onApplied?: () => void;
};

type ReceiptSheetCopy = BudgetCopy["receiptSheet"];

export function BudgetReceiptSheet({
  open,
  onOpenChange,
  year,
  month,
  rows,
  person,
  onApplied,
}: BudgetReceiptSheetProps) {
  const budgetCopy = useBudgetCopy();
  const sheet = budgetCopy.receiptSheet;
  const expenseCategories = useBudgetCategoryOptions("expense");
  const { persistNewCategories } = useBudgetCustomCategories();
  const noAiSource = useNoBuiltInAiSource();
  const { toastCaptainError } = useCaptainErrorToast();
  const { money } = useFormatBaseMoney();
  const formatLocale = useFormatLocale();
  const fileRef = useRef<HTMLInputElement>(null);
  const [proposals, setProposals] = useState<AmazonReceiptProposal[]>([]);
  const [unselectedIds, setUnselectedIds] = useState<Set<string>>(
    () => new Set(),
  );
  const [parseError, setParseError] = useState<{
    title: string;
    detail: string | null;
  } | null>(null);
  const [dragOver, setDragOver] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [showHowTo, setShowHowTo] = useState(false);
  const byId = new Map(rows.map((row) => [row.id, row]));
  const hasMatches = proposals.length > 0;
  const selectedCount = proposals.filter(
    (proposal) => !unselectedIds.has(proposal.identityId),
  ).length;
  const allSelected = hasMatches && unselectedIds.size === 0;

  function resetSurface() {
    setProposals([]);
    setUnselectedIds(new Set());
    setParseError(null);
    setDragOver(false);
    setPreviewing(false);
    setShowHowTo(false);
  }

  function handleOpenChange(next: boolean) {
    if (!next) resetSurface();
    onOpenChange(next);
  }

  async function onFile(file: File) {
    setParseError(null);
    setProposals([]);
    setUnselectedIds(new Set());
    await withBusy(setPreviewing, async () => {
      const csvText = await file.text();
      const next = await previewAmazonReceiptClient(
        {
          csvText,
          year,
          month: month === "all" ? undefined : month,
        },
        person,
      );
      setProposals(next);
      setUnselectedIds(new Set());
    });
  }

  function handleFileError(error: unknown) {
    setParseError(
      receiptPreviewErrorCopy(error, {
        couldNotMatch: sheet.couldNotMatch,
        noMatchDetail: sheet.noMatchDetail,
        wrongFileDetail: sheet.wrongFileDetail,
        emptyFileDetail: sheet.emptyFileDetail,
      }),
    );
    setProposals([]);
    setUnselectedIds(new Set());
  }

  function toggleAll() {
    setUnselectedIds((current) => {
      if (current.size === 0) {
        return new Set(proposals.map((proposal) => proposal.identityId));
      }
      return new Set();
    });
  }

  function toggleId(identityId: string) {
    setUnselectedIds((current) => {
      const next = new Set(current);
      if (next.has(identityId)) next.delete(identityId);
      else next.add(identityId);
      return next;
    });
  }

  function patchProposal(next: AmazonReceiptProposal) {
    setProposals((current) =>
      current.map((proposal) =>
        proposal.identityId === next.identityId ? next : proposal,
      ),
    );
  }

  async function onConfirm() {
    const selected = proposals.filter(
      (proposal) => !unselectedIds.has(proposal.identityId),
    );
    if (selected.length === 0) return;
    const succeededIds: string[] = [];
    await withBusy(setSaving, async () => {
      try {
        await persistNewCategories(
          selected.flatMap((proposal) => [
            { label: proposal.remainderCategory, flow: "expense" as const },
            ...proposal.parts.map((part) => ({
              label: part.category,
              flow: "expense" as const,
            })),
          ]),
        );
        for (const proposal of selected) {
          await applyAmazonReceiptClient(proposal, person);
          succeededIds.push(proposal.identityId);
        }
        resetSurface();
        onApplied?.();
        onOpenChange(false);
      } catch (error) {
        if (succeededIds.length > 0) {
          const applied = new Set(succeededIds);
          setProposals((current) =>
            current.filter((proposal) => !applied.has(proposal.identityId)),
          );
          onApplied?.();
        }
        throw error;
      }
    });
  }

  return (
    <BudgetSheet open={open} onOpenChange={handleOpenChange} wide>
      <BudgetSheetHeader title={sheet.title} subtitle={sheet.description} />
      <BudgetSheetBody>
        <input
          ref={fileRef}
          type="file"
          accept=".csv,text/csv"
          aria-label={sheet.chooseFile}
          className="sr-only"
          onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            void onFile(file).catch(handleFileError);
          }}
        />
        {hasMatches ? (
          <div className="space-y-3">
            <div className="space-y-1">
              <p className="text-sm font-semibold tracking-tight">
                {sheet.matchesCount(proposals.length)}
              </p>
              <p className="text-base font-semibold tracking-tight text-foreground">
                {sheet.periodLabel(year, month)}
              </p>
              <p className="captain-type-meta text-muted-foreground text-pretty">
                {sheet.filterHint}
              </p>
              <p className="captain-type-meta text-muted-foreground text-pretty">
                {sheet.reviewHint}
              </p>
              {noAiSource ? (
                <NoBuiltInAiHint
                  source={noAiSource}
                  spot="receipt_leftovers"
                  show={proposals.some(
                    (proposal) =>
                      proposal.coverage === "remainder" ||
                      proposal.parts.some(
                        (part) => !part.category || part.category === "other",
                      ),
                  )}
                />
              ) : null}
            </div>
            <label className="flex items-center gap-2">
              <span className="captain-touch flex size-11 shrink-0 items-center justify-center">
                <input
                  type="checkbox"
                  className={CHECKBOX_CLASS}
                  checked={allSelected}
                  ref={(el) => {
                    if (el) {
                      el.indeterminate =
                        selectedCount > 0 && selectedCount < proposals.length;
                    }
                  }}
                  onChange={toggleAll}
                  aria-label={sheet.selectAll}
                />
              </span>
              <span className="captain-type-meta text-muted-foreground">
                {sheet.selectAll}
                {selectedCount > 0 && selectedCount < proposals.length
                  ? ` · ${sheet.selectedCount(selectedCount)}`
                  : null}
              </span>
            </label>
            <ul className="divide-y divide-border/40">
              {proposals.map((proposal) => {
                const row = byId.get(proposal.identityId);
                return (
                  <ReceiptMatchRow
                    key={proposal.identityId}
                    proposal={proposal}
                    selected={!unselectedIds.has(proposal.identityId)}
                    payee={proposal.payee || row?.payee || "Amazon"}
                    amount={proposal.amount || row?.amount}
                    date={proposal.date || row?.date}
                    categories={expenseCategories}
                    copy={budgetCopy}
                    sheet={sheet}
                    money={money}
                    formatLocale={formatLocale}
                    onToggle={() => toggleId(proposal.identityId)}
                    onChange={patchProposal}
                  />
                );
              })}
            </ul>
          </div>
        ) : (
          <div className="space-y-3 text-center">
            <div className="space-y-1">
              <p className="text-base font-semibold tracking-tight text-foreground">
                {sheet.periodLabel(year, month)}
              </p>
              <p className="captain-type-meta mx-auto max-w-sm text-muted-foreground text-pretty">
                {sheet.filterHint}
              </p>
            </div>
            <CaptainImportDropzone
              aria-label={sheet.dropAria}
              subtitleId="budget-receipt-dropzone-hint"
              icon={FileText}
              title={sheet.dropTitle}
              subtitle={sheet.dropSubtitle}
              formatLine={sheet.formatLine}
              chooseLabel={sheet.chooseFile}
              busyLabel={sheet.readingFile}
              busy={previewing}
              dragOver={dragOver}
              onChooseFile={() => fileRef.current?.click()}
              onDragOver={() => setDragOver(true)}
              onDragLeave={() => setDragOver(false)}
              onDrop={(event) => {
                setDragOver(false);
                const file = event.dataTransfer.files?.[0];
                if (!file) return;
                void onFile(file).catch(handleFileError);
              }}
              footer={
                <div className="space-y-2 text-center">
                  <button
                    type="button"
                    onClick={() => setShowHowTo((openHowTo) => !openHowTo)}
                    className="captain-type-meta captain-focus-ring captain-touch rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
                    aria-expanded={showHowTo}
                  >
                    {sheet.howToGetFile}
                  </button>
                  {showHowTo ? (
                    <div className="space-y-2 px-3 py-3 text-left">
                      <p className="captain-type-meta text-muted-foreground text-pretty">
                        {sheet.howToWorthIt}
                      </p>
                      <ol className="list-decimal space-y-1.5 pl-4 captain-type-meta text-muted-foreground">
                        {sheet.howToSteps.map((step) => (
                          <li key={step} className="text-pretty pl-1">
                            {step}
                          </li>
                        ))}
                      </ol>
                    </div>
                  ) : null}
                </div>
              }
            />
          </div>
        )}
        {parseError ? (
          <div className="mt-3 rounded-xl border border-destructive/40 bg-destructive/5 p-4">
            <div className="flex items-start gap-3">
              <AlertCircle
                className="mt-0.5 size-4 shrink-0 text-destructive"
                aria-hidden
              />
              <div className="min-w-0 flex-1 space-y-1">
                <div className="text-sm font-medium text-destructive">
                  {parseError.title}
                </div>
                {parseError.detail ? (
                  <p className="captain-type-meta text-muted-foreground text-pretty">
                    {parseError.detail}
                  </p>
                ) : null}
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setParseError(null);
                      fileRef.current?.click();
                    }}
                    className="captain-type-meta captain-focus-ring captain-touch rounded-sm font-medium text-destructive underline-offset-2 hover:underline"
                  >
                    {sheet.tryAnotherFile}
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
        {hasMatches ? (
          <button
            type="button"
            onClick={() => {
              fileRef.current?.click();
            }}
            className="captain-type-meta captain-focus-ring captain-touch mt-3 rounded-sm font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline"
          >
            {sheet.tryAnotherFile}
          </button>
        ) : null}
      </BudgetSheetBody>
      <BudgetSheetFooter>
        {hasMatches ? (
          <BudgetSheetFooterPrimary
            formId="budget-receipt-confirm"
            submitLabel={
              allSelected ? sheet.confirm : sheet.confirmSelected(selectedCount)
            }
            saving={saving}
            disabled={selectedCount === 0}
          />
        ) : null}
        <div className="flex items-center justify-between gap-2">
          <CaptainHelpTopicLink
            href={BUDGET_ACTUALS_RECEIPT_HELP_HREF}
            label={budgetCopy.spendPage.helpLinkLabel}
            ariaLabel={sheet.helpAria}
          />
          <button
            type="button"
            onClick={() => handleOpenChange(false)}
            className="captain-touch rounded-full px-3 py-1.5 text-sm text-muted-foreground transition-colors hover:bg-muted/40 hover:text-foreground"
          >
            {sheet.close}
          </button>
        </div>
      </BudgetSheetFooter>
      <form
        id="budget-receipt-confirm"
        onSubmit={(event) => {
          event.preventDefault();
          void onConfirm().catch((error: unknown) => {
            toastCaptainError(budgetCopy.toast.couldNotSave, error);
          });
        }}
      />
    </BudgetSheet>
  );
}

function ReceiptMatchRow({
  proposal,
  selected,
  payee,
  amount,
  date,
  categories,
  copy,
  sheet,
  money,
  formatLocale,
  onToggle,
  onChange,
}: {
  proposal: AmazonReceiptProposal;
  selected: boolean;
  payee: string;
  amount: number | undefined;
  date: string | undefined;
  categories: readonly BudgetCategoryOption[];
  copy: BudgetCopy;
  sheet: ReceiptSheetCopy;
  money: (value: number) => string;
  formatLocale: string;
  onToggle: () => void;
  onChange: (next: AmazonReceiptProposal) => void;
}) {
  const products = amazonReceiptProductLabels(proposal.lines);
  const productLine = [
    ...products.titles,
    products.extra > 0 ? sheet.moreProducts(products.extra) : null,
  ]
    .filter(Boolean)
    .join(" · ");
  const remainderAmount = amazonReceiptRemainderEuros(proposal);
  const splitMeta =
    proposal.kind === "split"
      ? `${proposal.parts.length + 1} ${sheet.parts}`
      : null;
  const seenPartKeys = new Map<string, number>();

  return (
    <li className="flex items-start gap-1 px-0.5 py-2.5">
      <label className="captain-touch flex size-11 shrink-0 items-center justify-center">
        <input
          type="checkbox"
          className={CHECKBOX_CLASS}
          checked={selected}
          onChange={onToggle}
          aria-label={
            date
              ? `${sheet.selectMatchAria}: ${payee} · ${date}`
              : `${sheet.selectMatchAria}: ${payee}`
          }
        />
      </label>
      <div
        className={cn("min-w-0 flex-1 space-y-1.5", !selected && "opacity-50")}
      >
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="truncate text-base font-semibold tracking-tight sm:text-sm">
              {payee}
            </p>
            {productLine ? (
              <p className="captain-type-meta mt-0.5 truncate text-foreground/80">
                {productLine}
              </p>
            ) : null}
            <p className="captain-type-meta text-muted-foreground">
              {date ? (
                <FormattedDate text={formatDate(date, formatLocale)} />
              ) : null}
              {date && splitMeta ? " · " : null}
              {splitMeta}
              {proposal.coverage === "remainder"
                ? ` · ${sheet.leftover}`
                : null}
            </p>
          </div>
          {amount != null ? (
            <FormattedAmount
              text={money(amount)}
              className="captain-amount shrink-0 text-base font-semibold sm:text-sm"
            />
          ) : null}
        </div>
        {proposal.kind === "recategorize" ? (
          <BudgetWritableCategoryField
            id={`receipt-cat-${proposal.identityId}`}
            ariaLabel={sheet.categoryAria}
            className={CATEGORY_SELECT_CLASS}
            category={proposal.remainderCategory}
            onCategoryChange={(category) =>
              onChange(
                withAmazonReceiptCategory(
                  proposal,
                  { role: "remainder" },
                  category,
                ),
              )
            }
            options={categories}
            copy={copy}
            flow="expense"
            iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
          />
        ) : (
          <ul className="space-y-1.5">
            {remainderAmount != null && remainderAmount > 0 ? (
              <ReceiptCategoryAmountRow
                id={`receipt-remainder-${proposal.identityId}`}
                amount={remainderAmount}
                category={proposal.remainderCategory}
                leftover={proposal.coverage === "remainder"}
                categories={categories}
                copy={copy}
                sheet={sheet}
                money={money}
                onCategoryChange={(category) =>
                  onChange(
                    withAmazonReceiptCategory(
                      proposal,
                      { role: "remainder" },
                      category,
                    ),
                  )
                }
              />
            ) : null}
            {proposal.parts.map((part, index) => {
              const partKey = nextReceiptPartKey(
                proposal.identityId,
                part,
                seenPartKeys,
              );
              return (
                <ReceiptCategoryAmountRow
                  key={partKey}
                  id={`receipt-part-${partKey}`}
                  amount={part.amount}
                  category={part.category}
                  leftover={false}
                  categories={categories}
                  copy={copy}
                  sheet={sheet}
                  money={money}
                  onCategoryChange={(category) =>
                    onChange(
                      withAmazonReceiptCategory(
                        proposal,
                        { role: "part", index },
                        category,
                      ),
                    )
                  }
                />
              );
            })}
          </ul>
        )}
      </div>
    </li>
  );
}

function ReceiptCategoryAmountRow({
  id,
  amount,
  category,
  leftover,
  categories,
  copy,
  sheet,
  money,
  onCategoryChange,
}: {
  id: string;
  amount: number;
  category: string;
  leftover: boolean;
  categories: readonly BudgetCategoryOption[];
  copy: BudgetCopy;
  sheet: ReceiptSheetCopy;
  money: (value: number) => string;
  onCategoryChange: (category: string) => void;
}) {
  return (
    <li className="flex items-start gap-2">
      <FormattedAmount
        text={money(amount)}
        className="captain-amount flex h-11 w-[5.5rem] shrink-0 items-center text-sm font-semibold tabular-nums"
      />
      <div className="min-w-0 flex-1">
        <BudgetWritableCategoryField
          id={id}
          ariaLabel={
            leftover
              ? `${sheet.categoryAria} · ${sheet.leftover}`
              : sheet.categoryAria
          }
          className={CATEGORY_SELECT_CLASS}
          category={category}
          onCategoryChange={onCategoryChange}
          options={categories}
          copy={copy}
          flow="expense"
          iconStyle={BUDGET_ACTUALS_CATEGORY_ICON_STYLE}
        />
      </div>
    </li>
  );
}
