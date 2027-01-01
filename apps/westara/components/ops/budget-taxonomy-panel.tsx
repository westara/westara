"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, Save } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useMemo, useState } from "react";
import { BudgetCategoryTile } from "@/components/captain/budget/budget-category-tile";
import { OpsBudgetSubcategoryPreview } from "@/components/ops/budget-subcategory-preview";
import { OpsBudgetTaxonomyColorsPanel } from "@/components/ops/budget-taxonomy-colors-panel";
import { OpsPageTabs } from "@/components/ops/ops-detail-sheet";
import { OpsErrorCard } from "@/components/ops/ops-error-card";
import { OpsPageHeader } from "@/components/ops/ops-page-header";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsTableFrame } from "@/components/ops/ops-table-frame";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { captainFetchJson } from "@/lib/api/captain-fetch-shared";
import {
  BUDGET_ENTRY_KINDS,
  BUDGET_EXPENSE_CATEGORY_OPTIONS,
  BUDGET_INCOME_CATEGORY_OPTIONS,
  BUDGET_RECURRENCES,
  type BudgetCategoryOption,
  type BudgetEntryKind,
  type BudgetFlow,
  type BudgetRecurrence,
} from "@/lib/captain/budget/budget-categories-shared";
import {
  type BudgetPlatformCategoryOverride,
  budgetCategoryOptionsWithPlatformOverrides,
  findPlatformCategoryOverride,
  normalizeBudgetPlatformOverrides,
  platformOverrideKey,
} from "@/lib/captain/budget/budget-platform-overrides-shared";
import {
  type BudgetSubcategoryRolloutMode,
  normalizeBudgetSubcategoryRollout,
} from "@/lib/captain/budget/budget-subcategories-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import {
  OPS_TAXONOMY_LABEL_LOCALES,
  type OpsTaxonomyLabelLocale,
  opsTaxonomyUiLabel,
} from "@/lib/ops/ops-taxonomy-labels-shared";
import {
  type OpsTaxonomyTab,
  parseOpsTaxonomyTab,
} from "@/lib/ops/ops-taxonomy-tabs-shared";

const TAXONOMY_TAB_OPTIONS: readonly { id: OpsTaxonomyTab; label: string }[] = [
  { id: "categories", label: "Categories" },
  { id: "colors", label: "Colors" },
];

type OpsBudgetTaxonomySettings = {
  overrides: BudgetPlatformCategoryOverride[];
  subcategoryRollout: BudgetSubcategoryRolloutMode;
};

type OpsBudgetTaxonomyPanelProps = {
  initialOverrides?: BudgetPlatformCategoryOverride[];
  initialRollout?: BudgetSubcategoryRolloutMode;
};

type OpsBudgetCategoriesResponse = {
  ok?: boolean;
  overrides?: BudgetPlatformCategoryOverride[];
  subcategoryRollout?: BudgetSubcategoryRolloutMode;
  error?: string;
};

const OPS_BUDGET_TAXONOMY_QUERY_KEY = ["ops-budget-taxonomy"] as const;

function settingsFromResponse(
  data: OpsBudgetCategoriesResponse,
  fallbackRollout: BudgetSubcategoryRolloutMode = "off",
): OpsBudgetTaxonomySettings {
  return {
    overrides: normalizeBudgetPlatformOverrides(data.overrides ?? []),
    subcategoryRollout: normalizeBudgetSubcategoryRollout(
      data.subcategoryRollout ?? fallbackRollout,
    ),
  };
}

async function fetchOpsBudgetTaxonomy(): Promise<OpsBudgetTaxonomySettings> {
  const data = await captainFetchJson<OpsBudgetCategoriesResponse>(
    "/api/ops/budget/categories",
    { cache: "no-store" },
  );
  return settingsFromResponse(data);
}

async function patchOpsBudgetOverrides(
  overrides: BudgetPlatformCategoryOverride[],
): Promise<BudgetPlatformCategoryOverride[]> {
  const data = await captainFetchJson<OpsBudgetCategoriesResponse>(
    "/api/ops/budget/categories",
    {
      method: "PATCH",
      body: JSON.stringify({ overrides }),
    },
  );
  return normalizeBudgetPlatformOverrides(data.overrides ?? overrides);
}

async function patchOpsSubcategoryRollout(
  subcategoryRollout: BudgetSubcategoryRolloutMode,
): Promise<BudgetSubcategoryRolloutMode> {
  const data = await captainFetchJson<OpsBudgetCategoriesResponse>(
    "/api/ops/budget/categories",
    {
      method: "PATCH",
      body: JSON.stringify({ subcategoryRollout }),
    },
  );
  return normalizeBudgetSubcategoryRollout(
    data.subcategoryRollout ?? subcategoryRollout,
  );
}

function builtInOptions(flow: BudgetFlow): readonly BudgetCategoryOption[] {
  return flow === "income"
    ? BUDGET_INCOME_CATEGORY_OPTIONS
    : BUDGET_EXPENSE_CATEGORY_OPTIONS;
}

function upsertDraftOverride(
  drafts: BudgetPlatformCategoryOverride[],
  patch: BudgetPlatformCategoryOverride,
): BudgetPlatformCategoryOverride[] {
  const key = platformOverrideKey(patch);
  const without = drafts.filter((row) => platformOverrideKey(row) !== key);
  const base = builtInOptions(patch.flow).find(
    (option) => option.value === patch.label,
  );
  if (!base) return drafts;

  const merged: BudgetPlatformCategoryOverride = {
    flow: patch.flow,
    label: patch.label,
    hidden: patch.hidden,
    defaultKind: patch.defaultKind,
    defaultRecurrence: patch.defaultRecurrence,
    hint: patch.hint,
  };

  if (merged.hidden === true) {
    return [...without, { flow: patch.flow, label: patch.label, hidden: true }];
  }

  if (base.defaultKind == null) {
    merged.defaultKind = undefined;
    merged.defaultRecurrence = undefined;
  }

  const matchesBase =
    (merged.defaultKind == null || merged.defaultKind === base.defaultKind) &&
    (merged.defaultRecurrence === undefined ||
      merged.defaultRecurrence === base.defaultRecurrence) &&
    (merged.hint == null || merged.hint === base.hint);

  if (matchesBase) {
    return without;
  }

  return [...without, merged];
}

function TaxonomyEditorCard({
  flow,
  options,
  drafts,
  onChange,
  labelLocale,
}: {
  flow: BudgetFlow;
  options: readonly BudgetCategoryOption[];
  drafts: BudgetPlatformCategoryOverride[];
  onChange: (next: BudgetPlatformCategoryOverride[]) => void;
  labelLocale: OpsTaxonomyLabelLocale;
}) {
  const title = flow === "income" ? "Income categories" : "Expense categories";
  const effective = budgetCategoryOptionsWithPlatformOverrides(flow, drafts);
  const hiddenCount = options.length - effective.length;

  return (
    <Card className="border-[var(--ops-border)]">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{title}</CardTitle>
        <CardDescription>
          {options.length} built-in
          {hiddenCount > 0 ? ` · ${hiddenCount} hidden` : ""}
        </CardDescription>
      </CardHeader>
      <CardContent>
        <OpsTableFrame>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Label</TableHead>
                <TableHead>Kind</TableHead>
                <TableHead>Recurrence</TableHead>
                <TableHead className="hidden md:table-cell">Hint</TableHead>
                <TableHead>Visible</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {options.map((option) => {
                const patch = findPlatformCategoryOverride(
                  drafts,
                  option.value,
                  flow,
                );
                const effectiveRow = effective.find(
                  (row) => row.value === option.value,
                );
                const kind = effectiveRow?.defaultKind ?? option.defaultKind;
                const uncategorized = kind == null;
                const recurrence: BudgetRecurrence | null | "—" =
                  kind === "fixed"
                    ? (effectiveRow?.defaultRecurrence ??
                      option.defaultRecurrence)
                    : "—";
                const hint = effectiveRow?.hint ?? option.hint;
                const hidden = patch?.hidden === true;

                return (
                  <TableRow
                    key={`${flow}:${option.value}`}
                    className={hidden ? "opacity-50" : undefined}
                  >
                    <TableCell>
                      <div className="flex min-w-0 items-center gap-2.5">
                        <BudgetCategoryTile
                          category={option.value}
                          flow={flow}
                        />
                        <div className="min-w-0">
                          <p className="font-medium">{option.value}</p>
                          <p className="captain-type-chrome text-[var(--ops-muted)]">
                            {opsTaxonomyUiLabel(option.value, labelLocale)}
                          </p>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell data-label="Kind">
                      {uncategorized ? (
                        <span className="text-[var(--ops-muted)]">—</span>
                      ) : (
                        <OpsSelect
                          size="sm"
                          aria-label={`Kind, ${option.value}`}
                          className="w-full sm:h-8 sm:w-auto sm:min-w-[7.5rem]"
                          value={kind ?? ""}
                          onValueChange={(next) => {
                            const defaultKind = next as BudgetEntryKind;
                            onChange(
                              upsertDraftOverride(drafts, {
                                flow,
                                label: option.value,
                                hidden: patch?.hidden,
                                defaultKind,
                                defaultRecurrence:
                                  patch?.defaultRecurrence ??
                                  option.defaultRecurrence,
                                hint: patch?.hint ?? option.hint,
                              }),
                            );
                          }}
                          options={BUDGET_ENTRY_KINDS.map((entryKind) => ({
                            value: entryKind,
                            label: entryKind,
                          }))}
                        />
                      )}
                    </TableCell>
                    <TableCell data-label="Recurrence">
                      {kind === "fixed" ? (
                        <OpsSelect
                          size="sm"
                          aria-label={`Recurrence, ${option.value}`}
                          className="w-full sm:h-8 sm:w-auto sm:min-w-[7.5rem]"
                          value={
                            recurrence === "—" || recurrence === null
                              ? ""
                              : recurrence
                          }
                          onValueChange={(nextRecurrence) => {
                            onChange(
                              upsertDraftOverride(drafts, {
                                flow,
                                label: option.value,
                                hidden: patch?.hidden,
                                defaultKind: kind,
                                defaultRecurrence: nextRecurrence
                                  ? (nextRecurrence as BudgetRecurrence)
                                  : null,
                                hint: patch?.hint ?? option.hint,
                              }),
                            );
                          }}
                          options={[
                            { value: "", label: "None" },
                            ...BUDGET_RECURRENCES.map((value) => ({
                              value,
                              label: value,
                            })),
                          ]}
                        />
                      ) : (
                        <span className="text-[var(--ops-muted)]">—</span>
                      )}
                    </TableCell>
                    <TableCell className="hidden max-w-md md:table-cell">
                      <Input
                        className="h-8 border-[var(--ops-border)] bg-[var(--ops-panel)]"
                        defaultValue={hint}
                        key={`${flow}:${option.value}:${hint}`}
                        onBlur={(event) => {
                          const nextHint = event.target.value.trim();
                          onChange(
                            upsertDraftOverride(drafts, {
                              flow,
                              label: option.value,
                              hidden: patch?.hidden,
                              defaultKind: kind ?? undefined,
                              defaultRecurrence:
                                kind === "fixed" && recurrence !== "—"
                                  ? recurrence
                                  : option.defaultRecurrence,
                              hint: nextHint || option.hint,
                            }),
                          );
                        }}
                      />
                    </TableCell>
                    <TableCell data-label="Visible">
                      <Label className="inline-flex min-h-11 items-center gap-2 text-sm">
                        <input
                          type="checkbox"
                          className="size-5 rounded border-input"
                          checked={!hidden}
                          onChange={(event) => {
                            onChange(
                              upsertDraftOverride(drafts, {
                                flow,
                                label: option.value,
                                hidden: !event.target.checked,
                                defaultKind: patch?.defaultKind,
                                defaultRecurrence: patch?.defaultRecurrence,
                                hint: patch?.hint,
                              }),
                            );
                          }}
                        />
                        {hidden ? "Hidden" : "Shown"}
                      </Label>
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        </OpsTableFrame>
      </CardContent>
    </Card>
  );
}

export function OpsBudgetTaxonomyPanel({
  initialOverrides = [],
  initialRollout = "off",
}: OpsBudgetTaxonomyPanelProps) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const activeTab = parseOpsTaxonomyTab(searchParams.get("tab"));
  const queryClient = useQueryClient();

  const setActiveTab = useCallback(
    (next: OpsTaxonomyTab) => {
      const params = new URLSearchParams(searchParams.toString());
      if (next === "categories") params.delete("tab");
      else params.set("tab", next);
      const qs = params.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );
  const normalizedInitial = useMemo(
    (): OpsBudgetTaxonomySettings => ({
      overrides: normalizeBudgetPlatformOverrides(initialOverrides),
      subcategoryRollout: normalizeBudgetSubcategoryRollout(initialRollout),
    }),
    [initialOverrides, initialRollout],
  );

  const query = useQuery({
    queryKey: OPS_BUDGET_TAXONOMY_QUERY_KEY,
    queryFn: fetchOpsBudgetTaxonomy,
    initialData: normalizedInitial,
    staleTime: 30_000,
  });

  const saved = query.data ?? normalizedInitial;
  const savedOverrides = saved.overrides;
  const savedRollout = saved.subcategoryRollout;
  const [labelLocale, setLabelLocale] = useState<OpsTaxonomyLabelLocale>("en");
  const [localDrafts, setLocalDrafts] = useState<
    BudgetPlatformCategoryOverride[] | null
  >(null);
  const [localRollout, setLocalRollout] =
    useState<BudgetSubcategoryRolloutMode | null>(null);
  const dirty = localDrafts != null;
  const drafts = localDrafts ?? savedOverrides;
  const rollout = localRollout ?? savedRollout;
  const rolloutDirty = localRollout != null && localRollout !== savedRollout;

  const saveMutation = useMutation({
    mutationFn: patchOpsBudgetOverrides,
    onSuccess: (overrides) => {
      queryClient.setQueryData(
        OPS_BUDGET_TAXONOMY_QUERY_KEY,
        (current: OpsBudgetTaxonomySettings | undefined) => ({
          overrides,
          subcategoryRollout: current?.subcategoryRollout ?? savedRollout,
        }),
      );
      setLocalDrafts(null);
      toast.success("Platform budget taxonomy saved");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Could not save taxonomy",
      );
    },
  });

  const saveRolloutMutation = useMutation({
    mutationFn: patchOpsSubcategoryRollout,
    onSuccess: (subcategoryRollout) => {
      queryClient.setQueryData(
        OPS_BUDGET_TAXONOMY_QUERY_KEY,
        (current: OpsBudgetTaxonomySettings | undefined) => ({
          overrides: current?.overrides ?? savedOverrides,
          subcategoryRollout,
        }),
      );
      setLocalRollout(null);
      toast.success("Subcategory rollout saved");
    },
    onError: (error) => {
      toast.error(
        error instanceof Error ? error.message : "Could not save rollout",
      );
    },
  });

  function handleDraftChange(next: BudgetPlatformCategoryOverride[]) {
    setLocalDrafts(next);
  }

  function handleReset() {
    setLocalDrafts(null);
  }

  function handleRolloutChange(mode: BudgetSubcategoryRolloutMode) {
    setLocalRollout(mode === savedRollout ? null : mode);
  }

  return (
    <>
      <OpsPageHeader
        title="Taxonomy"
        backHref="/ops"
        description="Built-in category defaults for all tenants. Custom labels stay per household."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/ops/budget/brands"
              className="captain-focus-ring inline-flex h-8 items-center rounded-md border border-[var(--ops-border)] bg-[var(--ops-panel)] px-2.5 text-xs font-medium text-[var(--ops-fg)] hover:bg-[var(--ops-hover)]"
            >
              Category locks →
            </Link>
            <fieldset
              className="m-0 flex rounded-md border border-[var(--ops-border)] p-0.5"
              aria-label="UI label language"
            >
              {OPS_TAXONOMY_LABEL_LOCALES.map((locale) => (
                <Button
                  key={locale}
                  type="button"
                  size="sm"
                  variant={labelLocale === locale ? "secondary" : "ghost"}
                  className="h-9 px-2.5 text-sm uppercase sm:h-8"
                  aria-pressed={labelLocale === locale}
                  onClick={() => setLabelLocale(locale)}
                >
                  {locale}
                </Button>
              ))}
            </fieldset>
            {activeTab === "categories" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={query.isFetching || saveMutation.isPending}
                  onClick={() => void query.refetch()}
                >
                  <RefreshCw className="mr-1.5 size-3.5" aria-hidden />
                  Refresh
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!dirty || saveMutation.isPending}
                  onClick={handleReset}
                >
                  Discard
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={!dirty || saveMutation.isPending}
                  onClick={() => saveMutation.mutate(drafts)}
                >
                  <Save className="mr-1.5 size-3.5" aria-hidden />
                  Save overrides
                </Button>
              </>
            ) : null}
          </div>
        }
      />
      <div className="mb-5">
        <OpsPageTabs
          aria-label="Taxonomy workspace"
          tabs={TAXONOMY_TAB_OPTIONS}
          activeTab={activeTab}
          onTabChange={setActiveTab}
        />
      </div>
      {activeTab === "colors" ? (
        <OpsBudgetTaxonomyColorsPanel labelLocale={labelLocale} />
      ) : (
        <>
          {query.error ? (
            <div className="mb-6">
              <OpsErrorCard
                title="Could not load taxonomy"
                message={
                  query.error instanceof Error
                    ? query.error.message
                    : "Refresh failed — showing last known overrides."
                }
                onRetry={() => void query.refetch()}
                retrying={query.isFetching}
              />
            </div>
          ) : null}
          <div className="space-y-6">
            <TaxonomyEditorCard
              flow="income"
              options={BUDGET_INCOME_CATEGORY_OPTIONS}
              drafts={drafts}
              onChange={handleDraftChange}
              labelLocale={labelLocale}
            />
            <TaxonomyEditorCard
              flow="expense"
              options={BUDGET_EXPENSE_CATEGORY_OPTIONS}
              drafts={drafts}
              onChange={handleDraftChange}
              labelLocale={labelLocale}
            />
            <OpsBudgetSubcategoryPreview
              labelLocale={labelLocale}
              rollout={rollout}
              dirty={rolloutDirty}
              saving={saveRolloutMutation.isPending}
              onRolloutChange={handleRolloutChange}
              onSave={() => saveRolloutMutation.mutate(rollout)}
              onDiscard={() => setLocalRollout(null)}
            />
          </div>
        </>
      )}
    </>
  );
}
