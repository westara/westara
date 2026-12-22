import { shortPayeeDisplayLabel } from "@/lib/captain/budget/budget-rules-shared";
import { formatMessage } from "@/lib/i18n/message-format";

export type BudgetRulesCopyMessages = {
  ruleSummary: string;
  ruleSavedDescriptionWithSummary: string;
  mostActiveLine: string;
  mostActivePayee: string;
};

export type BudgetRulesTopPayeeSnippet = {
  payee: string;
  count: number;
};

export function createBudgetRulesCopy(
  messages: BudgetRulesCopyMessages,
  deps: {
    categoryDisplayLabel: (category: string) => string;
  },
) {
  return {
    ruleSummary(rule: { payeeContains: string; category: string }): string {
      return formatMessage(messages.ruleSummary, {
        payee: rule.payeeContains,
        category: deps.categoryDisplayLabel(rule.category),
      });
    },
    ruleSavedDescriptionWithSummary(
      description: string,
      summary: string,
    ): string {
      return formatMessage(messages.ruleSavedDescriptionWithSummary, {
        description,
        summary,
      });
    },
    mostActiveLine(
      payees: BudgetRulesTopPayeeSnippet[],
      limit = 2,
    ): string | null {
      if (payees.length === 0) return null;
      const list = payees
        .slice(0, limit)
        .map((item) =>
          formatMessage(messages.mostActivePayee, {
            payee: shortPayeeDisplayLabel(item.payee),
            count: String(item.count),
          }),
        )
        .join(", ");
      return formatMessage(messages.mostActiveLine, { list });
    },
  };
}
