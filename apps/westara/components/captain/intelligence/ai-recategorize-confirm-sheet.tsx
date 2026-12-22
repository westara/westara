"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useState } from "react";

import {
  type BudgetRuleDuplicateAction,
  BudgetRuleDuplicateDialog,
} from "@/components/captain/budget/budget-rule-duplicate-dialog";
import {
  BudgetSheet,
  BudgetSheetBody,
  BudgetSheetFooter,
  BudgetSheetHeader,
} from "@/components/captain/budget/budget-sheet-shell";
import { CaptainDecisionRow } from "@/components/captain/captain-decision-row";
import { AmountDisplay } from "@/components/ui/amount-display";
import { Button } from "@/components/ui/button";
import { FormattedDate } from "@/components/ui/formatted-amount";
import { useAiAssistantCopy } from "@/hooks/use-ai-assistant-copy";
import { useBudgetCopy } from "@/hooks/use-budget-copy";
import { useCaptainErrorToast } from "@/hooks/use-captain-error-toast";
import { useFormatLocale } from "@/hooks/use-format-locale";
import { applyConfirmableActionProposal } from "@/lib/captain/ai/ai-action-proposal-apply-client";
import {
  type ConfirmableActionProposal,
  canShowActionProposalConfirm,
} from "@/lib/captain/ai/ai-action-proposal-shared";
import {
  type ActionProposalView,
  actionProposalPreviewModel,
} from "@/lib/captain/ai/ai-recategorize-proposal-shared";
import { applyCreateRuleProposal } from "@/lib/captain/ai/ai-rule-apply-client";
import { invalidateCaptainBarStats } from "@/lib/captain/bridge/bar-stats-query-shared";
import { budgetRuleDuplicateFromUnknown } from "@/lib/captain/budget/budget-rules-client-shared";
import { budgetRulesPageHref } from "@/lib/captain/budget/budget-rules-shared";
import { formatDate } from "@/lib/captain/core/formatters";
import { toast } from "@/lib/captain/toast/captain-toast";
import { formatMessage } from "@/lib/i18n/message-format";

type AiRecategorizeConfirmSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  view: ActionProposalView | null;
  isReadOnly: boolean;
  /** Current household `?person=` (me / all / uuid). */
  person?: string | null;
  /** Visible Me / person / All label; omit on solo shells. */
  personLabel?: string | null;
  /** False when a member is viewing another person. */
  canConfirmWrites?: boolean;
  onApplied?: (proposal: ConfirmableActionProposal, applied: number) => void;
};

export function AiRecategorizeConfirmSheet({
  open,
  onOpenChange,
  view,
  isReadOnly,
  person = "me",
  personLabel = null,
  canConfirmWrites = true,
  onApplied,
}: AiRecategorizeConfirmSheetProps) {
  const copy = useAiAssistantCopy();
  const { categoryLabel } = useBudgetCopy();
  const formatLocale = useFormatLocale();
  const { toastCaptainError } = useCaptainErrorToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [duplicateRuleId, setDuplicateRuleId] = useState<string | null>(null);
  const [duplicateBusy, setDuplicateBusy] = useState(false);

  const preview = view ? actionProposalPreviewModel(view, isReadOnly) : null;
  const kind = view?.proposal.kind;
  const showConfirm = Boolean(
    view &&
      canShowActionProposalConfirm(view.proposal, isReadOnly) &&
      (view.proposal.kind === "prepare_export" || canConfirmWrites),
  );

  const countTemplate =
    kind === "create_rule" || kind === "apply_rule"
      ? copy.ruleProposalCount
      : kind === "link_transfer"
        ? copy.linkTransferCount
        : copy.recategorizeCount;
  const fallbackTitle =
    kind === "create_rule"
      ? copy.createRuleTitle
      : kind === "apply_rule"
        ? copy.applyRuleTitle
        : kind === "link_transfer"
          ? copy.linkTransferTitle
          : kind === "adjust_envelope"
            ? copy.adjustEnvelopeTitle
            : kind === "prepare_export"
              ? copy.prepareExportTitle
              : kind === "mark_attribution"
                ? copy.markAttributionTitle
                : copy.recategorizeTitle;
  const failedTitle =
    kind === "create_rule"
      ? copy.createRuleFailed
      : kind === "apply_rule"
        ? copy.applyRuleFailed
        : kind === "link_transfer"
          ? copy.linkTransferFailed
          : kind === "adjust_envelope"
            ? copy.adjustEnvelopeFailed
            : kind === "prepare_export"
              ? copy.prepareExportFailed
              : kind === "mark_attribution"
                ? copy.markAttributionFailed
                : copy.recategorizeFailed;
  const envelopeCategory =
    view?.proposal.kind === "adjust_envelope"
      ? view.proposal.payload.category
      : null;
  const envelopeFrom = Number(preview?.from);
  const envelopeTo = Number(preview?.to);

  async function handleConfirm() {
    if (!view || !showConfirm || saving) return;
    setSaving(true);
    try {
      const result = await applyConfirmableActionProposal(
        view.proposal,
        person,
      );
      invalidateCaptainBarStats(queryClient);
      router.refresh();
      const appliedTemplate =
        result.kind === "create_rule"
          ? copy.createRuleApplied
          : result.kind === "apply_rule"
            ? copy.applyRuleApplied
            : result.kind === "link_transfer"
              ? copy.linkTransferApplied
              : result.kind === "adjust_envelope"
                ? copy.adjustEnvelopeApplied
                : result.kind === "prepare_export"
                  ? copy.prepareExportApplied
                  : result.kind === "mark_attribution"
                    ? copy.markAttributionApplied
                    : copy.recategorizeApplied;
      toast.success(formatMessage(appliedTemplate, { count: result.applied }));
      onApplied?.(view.proposal, result.applied);
      onOpenChange(false);
    } catch (err) {
      const duplicate = budgetRuleDuplicateFromUnknown(err);
      if (duplicate && view?.proposal.kind === "create_rule") {
        setDuplicateRuleId(duplicate.existingRuleId);
        return;
      }
      toastCaptainError(failedTitle, err, {
        fallbackMessage: failedTitle,
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDuplicateAction(action: BudgetRuleDuplicateAction) {
    const existingId = duplicateRuleId;
    if (!existingId || !view || view.proposal.kind !== "create_rule") return;
    if (action === "cancel") {
      setDuplicateRuleId(null);
      return;
    }
    if (action === "open") {
      setDuplicateRuleId(null);
      onOpenChange(false);
      router.push(budgetRulesPageHref(existingId, { focus: true, edit: true }));
      return;
    }
    setDuplicateBusy(true);
    try {
      const result = await applyCreateRuleProposal(view.proposal, person, {
        onConflict: "update_existing",
      });
      setDuplicateRuleId(null);
      invalidateCaptainBarStats(queryClient);
      router.refresh();
      toast.success(
        formatMessage(copy.createRuleApplied, { count: result.applied }),
      );
      onApplied?.(view.proposal, result.applied);
      onOpenChange(false);
    } catch (err) {
      toastCaptainError(failedTitle, err, {
        fallbackMessage: failedTitle,
      });
    } finally {
      setDuplicateBusy(false);
    }
  }

  return (
    <>
      <BudgetSheet
        open={open && view != null}
        onOpenChange={onOpenChange}
        dismiss="drag"
        disablePointerDismissal={saving}
      >
        <BudgetSheetHeader
          title={
            kind === "adjust_envelope" && envelopeCategory
              ? copy.adjustEnvelopeTitleWithCategory(
                  categoryLabel(envelopeCategory),
                )
              : (preview?.title ?? fallbackTitle)
          }
          subtitle={[
            kind === "adjust_envelope"
              ? copy.adjustEnvelopeSource
              : kind === "prepare_export"
                ? copy.prepareExportSubtitle
                : kind === "mark_attribution"
                  ? copy.markAttributionSubtitle
                  : preview
                    ? formatMessage(countTemplate, { count: preview.count })
                    : undefined,
            personLabel,
          ]
            .filter((part): part is string => Boolean(part?.trim()))
            .join(" · ")}
        />
        <BudgetSheetBody data-testid="action-proposal-preview">
          {preview ? (
            <>
              {kind === "prepare_export" ? (
                <>
                  <p className="text-sm text-foreground">
                    {copy.prepareExportFormat(preview.from || "JSON")}
                  </p>
                  <p className="captain-type-meta mt-2 text-muted-foreground">
                    {copy.prepareExportBody}
                  </p>
                </>
              ) : kind === "mark_attribution" ? (
                <>
                  {preview.samples[0]?.payee ? (
                    <p className="text-sm text-foreground">
                      {preview.samples[0].payee}
                    </p>
                  ) : null}
                  <p className="captain-type-meta mt-2 text-muted-foreground">
                    {formatMessage(copy.recategorizeFromTo, {
                      from: copy.markAttributionLabel(preview.from),
                      to: copy.markAttributionLabel(preview.to),
                    })}
                  </p>
                  <p className="captain-type-meta mt-2 text-muted-foreground">
                    {copy.markAttributionBody}
                  </p>
                </>
              ) : kind === "adjust_envelope" ? (
                <>
                  {envelopeCategory ? (
                    <p className="text-sm text-foreground">
                      {categoryLabel(envelopeCategory)}
                    </p>
                  ) : null}
                  {Number.isFinite(envelopeFrom) &&
                  Number.isFinite(envelopeTo) ? (
                    <p className="mt-2 flex items-baseline justify-between gap-3">
                      <AmountDisplay value={envelopeFrom} size="md" />
                      <span className="captain-type-meta text-muted-foreground">
                        →
                      </span>
                      <AmountDisplay value={envelopeTo} size="md" />
                    </p>
                  ) : (
                    <p className="captain-type-meta text-muted-foreground">
                      {formatMessage(copy.recategorizeFromTo, {
                        from: preview.from,
                        to: preview.to,
                      })}
                    </p>
                  )}
                </>
              ) : (
                <p className="captain-type-meta text-muted-foreground">
                  {kind === "link_transfer"
                    ? copy.linkTransferPreview
                    : formatMessage(copy.recategorizeFromTo, {
                        from: preview.from,
                        to: preview.to,
                      })}
                </p>
              )}
              {kind === "link_transfer" && preview.from && preview.to ? (
                <p className="captain-type-meta mt-1 text-muted-foreground">
                  {formatMessage(copy.recategorizeFromTo, {
                    from: preview.from,
                    to: preview.to,
                  })}
                </p>
              ) : null}
              {kind !== "adjust_envelope" &&
              kind !== "prepare_export" &&
              kind !== "mark_attribution" &&
              preview.samples.length > 0 ? (
                <ul className="mt-3 space-y-2">
                  {preview.samples.map((sample) => (
                    <li
                      key={sample.id}
                      className="flex items-baseline justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm text-foreground">
                          {sample.payee || sample.id}
                        </p>
                        <p className="captain-type-meta text-muted-foreground">
                          {sample.date ? (
                            <FormattedDate
                              text={formatDate(sample.date, formatLocale)}
                            />
                          ) : (
                            sample.id
                          )}
                        </p>
                      </div>
                      {sample.amount ? (
                        <AmountDisplay value={sample.amount} size="md" />
                      ) : null}
                    </li>
                  ))}
                </ul>
              ) : null}
              {isReadOnly ? (
                <p className="captain-type-meta mt-3 text-muted-foreground">
                  {copy.recategorizeReadOnly}
                </p>
              ) : null}
            </>
          ) : null}
        </BudgetSheetBody>
        <BudgetSheetFooter>
          <CaptainDecisionRow>
            <Button
              type="button"
              variant="outline"
              className="captain-touch h-11 min-h-11 w-full sm:h-10 sm:min-h-10"
              disabled={saving}
              onClick={() => onOpenChange(false)}
            >
              {copy.recategorizeDismiss}
            </Button>
            {showConfirm ? (
              <Button
                type="button"
                variant="gold"
                data-testid="action-proposal-confirm"
                className="captain-touch h-11 min-h-11 w-full gap-1.5 font-medium captain-bg-gold captain-bg-gold-hover captain-text-on-gold sm:h-10 sm:min-h-10"
                disabled={saving}
                aria-busy={saving}
                onClick={() => void handleConfirm()}
              >
                {saving ? copy.recategorizeApplying : copy.recategorizeConfirm}
              </Button>
            ) : null}
          </CaptainDecisionRow>
        </BudgetSheetFooter>
      </BudgetSheet>
      <BudgetRuleDuplicateDialog
        open={duplicateRuleId != null}
        onOpenChange={(next) => {
          if (!next) setDuplicateRuleId(null);
        }}
        loading={duplicateBusy}
        onAction={(action) => void handleDuplicateAction(action)}
      />
    </>
  );
}
