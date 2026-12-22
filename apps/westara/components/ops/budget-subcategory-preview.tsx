"use client";

import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  BUDGET_SUBCATEGORIES,
  type BudgetSubcategoryRolloutMode,
  budgetSubcategoryGroups,
} from "@/lib/captain/budget/budget-subcategories-shared";
import {
  opsSubcategoryLabel,
  opsSubcategoryLabelRows,
} from "@/lib/ops/ops-subcategory-labels-shared";
import {
  type OpsTaxonomyLabelLocale,
  opsTaxonomyUiLabel,
} from "@/lib/ops/ops-taxonomy-labels-shared";

const ROLLOUT_OPTIONS: readonly {
  value: BudgetSubcategoryRolloutMode;
  label: string;
  hint: string;
}[] = [
  {
    value: "off",
    label: "Off",
    hint: "Captains do not see subcategories",
  },
  {
    value: "householdOptIn",
    label: "Household opt-in",
    hint: "Stored for a later switch, default off",
  },
  {
    value: "all",
    label: "All households",
    hint: "Stored for a later switch. Nothing changes yet",
  },
];

type OpsBudgetSubcategoryPreviewProps = {
  labelLocale: OpsTaxonomyLabelLocale;
  rollout: BudgetSubcategoryRolloutMode;
  dirty: boolean;
  saving: boolean;
  onRolloutChange: (mode: BudgetSubcategoryRolloutMode) => void;
  onSave: () => void;
  onDiscard: () => void;
};

export function OpsBudgetSubcategoryPreview({
  labelLocale,
  rollout,
  dirty,
  saving,
  onRolloutChange,
  onSave,
  onDiscard,
}: OpsBudgetSubcategoryPreviewProps) {
  const groups = budgetSubcategoryGroups();

  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Subcategories (preview)</CardTitle>
        <CardDescription>
          {BUDGET_SUBCATEGORIES.length} labels under {groups.length} parents.
          Bookings, rules, and the year plan still use the parent category.
          Tiles use that parent&apos;s colour and glyph.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <fieldset className="m-0 min-w-0 space-y-2 border-0 p-0">
            <legend className="mb-2 text-sm font-medium">Rollout</legend>
            {ROLLOUT_OPTIONS.map((option) => (
              <label
                key={option.value}
                className="flex items-start gap-2 text-sm"
              >
                <input
                  type="radio"
                  name="subcategory-rollout"
                  className="mt-1"
                  value={option.value}
                  checked={rollout === option.value}
                  onChange={() => onRolloutChange(option.value)}
                />
                <span>
                  <span className="font-medium">{option.label}</span>
                  <span className="captain-type-chrome block text-[var(--ops-muted)]">
                    {option.hint}
                  </span>
                </span>
              </label>
            ))}
          </fieldset>
          <div className="flex gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={!dirty || saving}
              onClick={onDiscard}
            >
              Discard
            </Button>
            <Button
              type="button"
              size="sm"
              disabled={!dirty || saving}
              onClick={onSave}
            >
              Save rollout
            </Button>
          </div>
        </div>
        <OpsTableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Subcategory</TableHead>
                <TableHead>Art. 9</TableHead>
                <TableHead>Labels</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {groups.map((group) => (
                <GroupRows
                  key={group.parent}
                  parent={group.parent}
                  items={group.items}
                  labelLocale={labelLocale}
                />
              ))}
            </TableBody>
          </Table>
        </OpsTableFrame>
      </CardContent>
    </Card>
  );
}

function GroupRows({
  parent,
  items,
  labelLocale,
}: {
  parent: string;
  items: ReturnType<typeof budgetSubcategoryGroups>[number]["items"];
  labelLocale: OpsTaxonomyLabelLocale;
}) {
  return (
    <>
      <TableRow>
        <TableCell colSpan={3} className="bg-[var(--ops-panel)]">
          <div className="flex min-w-0 items-center gap-2.5">
            <BudgetCategoryTile category={parent} />
            <div className="min-w-0">
              <p className="font-medium">{parent}</p>
              <p className="captain-type-chrome text-[var(--ops-muted)]">
                {opsTaxonomyUiLabel(parent, labelLocale)} · {items.length}
              </p>
            </div>
          </div>
        </TableCell>
      </TableRow>
      {items.map((item) => {
        const labels = opsSubcategoryLabelRows(item.key);
        return (
          <TableRow key={item.key}>
            <TableCell>
              <div className="flex min-w-0 items-center gap-2.5 pl-4">
                <BudgetCategoryTile category={item.parent} />
                <div className="min-w-0">
                  <p className="font-medium">
                    {opsSubcategoryLabel(item.key, labelLocale)}
                  </p>
                  <p className="captain-type-chrome text-[var(--ops-muted)]">
                    {item.key}
                  </p>
                </div>
              </div>
            </TableCell>
            <TableCell>{item.art9 ? "Protected" : "—"}</TableCell>
            <TableCell className="max-w-xl whitespace-normal">
              <ul className="flex flex-wrap gap-x-3 gap-y-1">
                {labels.map((row) => (
                  <li key={row.locale} className="text-sm">
                    <span className="captain-type-chrome uppercase text-[var(--ops-muted)]">
                      {row.locale}
                    </span>{" "}
                    {row.label}
                  </li>
                ))}
              </ul>
            </TableCell>
          </TableRow>
        );
      })}
    </>
  );
}
