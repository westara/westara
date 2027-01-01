import type { BudgetRuleFormSavedMeta } from "@/components/captain/budget/budget-rule-form-sheet";
import type { BudgetFlow } from "@/lib/captain/budget/budget-categories-shared";
import type { BudgetRuleFormDefaults } from "@/lib/captain/budget/budget-rule-form-defaults-shared";
import type {
  BudgetRuleAmountMode,
  BudgetRuleRow,
  BudgetRuleSource,
} from "@/lib/captain/budget/budget-rules-shared";

export type BudgetRuleFormSheetProps = {
  open: boolean;
  mode: "create" | "edit";
  rule?: BudgetRuleRow | null;
  /** Prefill pattern (already extracted token or raw — will be lowercased). */
  initialPayee?: string;
  /** Full bank description for suggestion chips. */
  sourcePayee?: string;
  initialCategory?: string;
  initialFlow?: BudgetFlow;
  initialAmount?: number | null;
  initialAmountMin?: number | null;
  initialAmountMax?: number | null;
  /** Create default; edit derives from bounds. Prefer `any` from Merken. */
  initialAmountMode?: BudgetRuleAmountMode;
  /** Create-only source stored on the new rule. */
  createSource?: BudgetRuleSource;
  /** Create-only: Darlehensvertrag this installment rule files. */
  initialLinkedContractId?: string | null;
  /** Create-only: show live match count + optional apply-to-past. */
  showApplyPast?: boolean;
  /** Parent shows a richer toast (e.g. Merken button with deep-link). */
  suppressSuccessToast?: boolean;
  /** Bump on every open so Add does not reuse the last edit's field state. */
  instanceId?: number;
  /** Rules-page Add: empty Empfänger, no leftover booking chips. */
  scratch?: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved: (row: BudgetRuleRow, meta?: BudgetRuleFormSavedMeta) => void;
};

export type BudgetRuleFormBodyProps = {
  mode: "create" | "edit";
  rule?: BudgetRuleRow | null;
  defaults: BudgetRuleFormDefaults;
  scratch: boolean;
  /** Create prefill. Edit reads the stored rule link. */
  initialLinkedContractId?: string | null;
  showApplyPast: boolean;
  suppressSuccessToast: boolean;
  createSource?: BudgetRuleSource;
  onOpenChange: (open: boolean) => void;
  onSaved: (row: BudgetRuleRow, meta?: BudgetRuleFormSavedMeta) => void;
};
