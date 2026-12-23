"use client";

import { useMutation } from "@tanstack/react-query";
import { Cpu, RotateCcw, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { AiModelRoutingAdvanced } from "@/components/ops/ai-model-routing-advanced";
import { OpsSelect } from "@/components/ops/ops-select";
import { OpsMetricChip } from "@/components/ops/ops-status";
import { StatusPill } from "@/components/ops/status-pill";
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
  isCodeOwnedFlagshipPin,
  isXaiFlagshipModelId,
  supportsXaiReasoningEffort,
  XAI_API_FLAGSHIP_MODEL,
} from "@/lib/captain/integrations/xai-integration-shared";
import { toast } from "@/lib/captain/toast/captain-toast";
import type { OpsAiIntegrationReport } from "@/lib/ops/ai-integration-shared";
import { fetchOpsJson } from "@/lib/ops/ops-query-shared";
import { formatOpsWhen } from "@/lib/ops/ops-time-shared";
import {
  clonePlatformAiRouting,
  codeDefaultEffortForSlot,
  emptyPlatformAiRouting,
  isValidXaiModelIdFormat,
  opsModelPickerOptions,
  PLATFORM_AI_MODEL_SLOTS,
  PLATFORM_AI_SLOT_INFO,
  type PlatformAiModelSlot,
  type PlatformAiRouting,
  platformAiRoutingEqual,
  platformModelException,
  platformRoutingHasOverrides,
  resolvePlatformSlotModelId,
} from "@/lib/ops/platform-ai-routing-shared";

const CUSTOM_VALUE = "__custom__";
const INHERIT_VALUE = "";

function slotSelectValue(
  draft: PlatformAiRouting,
  slot: PlatformAiModelSlot,
  pickerIds: Set<string>,
): string {
  const raw = draft.models[slot]?.trim() || "";
  if (!raw || isCodeOwnedFlagshipPin(raw)) return INHERIT_VALUE;
  if (pickerIds.has(raw)) return raw;
  return CUSTOM_VALUE;
}

async function patchRouting(
  routing: PlatformAiRouting,
): Promise<OpsAiIntegrationReport> {
  const data = await fetchOpsJson<{
    ok?: boolean;
    report?: OpsAiIntegrationReport;
  }>("/api/ops/ai-integration", {
    method: "PATCH",
    body: JSON.stringify({ routing }),
  });
  if (!data.report) {
    throw new Error("Could not save model routing");
  }
  return data.report;
}

export function AiModelRoutingEditor({
  report,
  isLoading,
  onSaved,
}: {
  report: OpsAiIntegrationReport | undefined;
  isLoading: boolean;
  onSaved: (next: OpsAiIntegrationReport) => void;
}) {
  const [localDraft, setLocalDraft] = useState<PlatformAiRouting | null>(null);
  const [localCustoms, setLocalCustoms] = useState<Partial<
    Record<PlatformAiModelSlot, string>
  > | null>(null);
  const [advancedOpen, setAdvancedOpen] = useState<boolean | null>(null);

  const draft = useMemo(() => {
    if (localDraft) return localDraft;
    if (!report) return null;
    return clonePlatformAiRouting(report.modelRouting);
  }, [localDraft, report]);

  const customBySlot = useMemo(() => {
    if (localCustoms) return localCustoms;
    if (!report) return {} as Partial<Record<PlatformAiModelSlot, string>>;
    const customs: Partial<Record<PlatformAiModelSlot, string>> = {};
    const picker = new Set(
      opsModelPickerOptions(report.modelRouting).map((o) => o.id),
    );
    for (const slot of PLATFORM_AI_MODEL_SLOTS) {
      const v = report.modelRouting.models[slot]?.trim();
      if (v && !picker.has(v)) customs[slot] = v;
    }
    return customs;
  }, [localCustoms, report]);

  const pickerOptions = useMemo(
    () => (draft ? opsModelPickerOptions(draft) : []),
    [draft],
  );
  const pickerIds = useMemo(
    () => new Set(pickerOptions.map((o) => o.id)),
    [pickerOptions],
  );

  const dirty =
    report && draft
      ? !platformAiRoutingEqual(draft, report.modelRouting)
      : false;

  const liveEffective = useMemo(() => {
    if (!draft || !report) return null;
    const env = report.xaiModelEnv;
    return PLATFORM_AI_SLOT_INFO.map((info) => ({
      slot: info.slot,
      apiId: resolvePlatformSlotModelId(info.slot, draft, env),
      overridden: platformModelException(draft.models[info.slot]) != null,
    }));
  }, [draft, report]);

  const hasAdvancedContent = Boolean(
    draft &&
      (Object.keys(draft.aliases).length > 0 ||
        draft.catalogExtras.length > 0 ||
        draft.notes?.trim()),
  );
  const showAdvanced = advancedOpen ?? hasAdvancedContent;
  const hasOverrides = Boolean(draft && platformRoutingHasOverrides(draft));

  const saveMutation = useMutation({
    mutationFn: patchRouting,
    onSuccess: (next) => {
      onSaved(next);
      setLocalDraft(null);
      setLocalCustoms(null);
      toast.success("Model routing saved", {
        description: "Applies to new AI calls within ~15 seconds.",
      });
    },
    onError: (err: Error) => {
      toast.error("Save failed", { description: err.message });
    },
  });

  function updateDraft(
    updater: (prev: PlatformAiRouting) => PlatformAiRouting,
  ) {
    setLocalDraft((prev) => {
      const base =
        prev ??
        (report
          ? clonePlatformAiRouting(report.modelRouting)
          : emptyPlatformAiRouting());
      return updater(base);
    });
  }

  function setSlotModel(slot: PlatformAiModelSlot, value: string | null) {
    updateDraft((prev) => {
      const models = { ...prev.models };
      const trimmed = value?.trim() || "";
      models[slot] = trimmed ? trimmed : null;
      return { ...prev, models };
    });
  }

  function onSlotSelectChange(slot: PlatformAiModelSlot, value: string) {
    if (value === CUSTOM_VALUE) {
      const existing = customBySlot[slot] || draft?.models[slot] || "";
      setLocalCustoms((c) => ({
        ...(c ?? customBySlot),
        [slot]: existing,
      }));
      if (existing && isValidXaiModelIdFormat(existing)) {
        setSlotModel(slot, existing.trim());
      } else {
        setSlotModel(slot, null);
      }
      return;
    }
    if (value === INHERIT_VALUE || isCodeOwnedFlagshipPin(value)) {
      setSlotModel(slot, null);
      return;
    }
    setSlotModel(slot, value);
  }

  function onCustomSlotChange(slot: PlatformAiModelSlot, value: string) {
    setLocalCustoms((c) => ({
      ...(c ?? customBySlot),
      [slot]: value,
    }));
    const trimmed = value.trim();
    if (!trimmed) {
      setSlotModel(slot, null);
      return;
    }
    if (isValidXaiModelIdFormat(trimmed)) {
      setSlotModel(slot, trimmed);
    }
  }

  return (
    <Card className="border-[var(--ops-border)] bg-[var(--ops-panel)] shadow-none">
      <CardHeader className="flex flex-row flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <CardTitle className="flex flex-wrap items-center gap-2 text-base">
            <Cpu className="size-4 text-[var(--ops-muted)]" />
            Model routing
            {hasOverrides ? (
              <OpsMetricChip>Exception</OpsMetricChip>
            ) : (
              <OpsMetricChip>Code {XAI_API_FLAGSHIP_MODEL}</OpsMetricChip>
            )}
          </CardTitle>
          <CardDescription>
            Code chooses the flagship ({XAI_API_FLAGSHIP_MODEL}) and the effort
            for each job. A saved grok-4.6 or grok-4.7 follows the next code
            bump. Pin a different id only as a temporary exception.
          </CardDescription>
        </div>
        {draft ? (
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={!dirty || saveMutation.isPending}
              onClick={() => {
                setLocalDraft(null);
                setLocalCustoms(null);
              }}
            >
              Discard
            </Button>
            <Button
              size="sm"
              variant="outline"
              className="gap-1.5"
              disabled={saveMutation.isPending}
              onClick={() => {
                setLocalDraft(emptyPlatformAiRouting());
                setLocalCustoms({});
              }}
            >
              <RotateCcw className="size-3.5" aria-hidden />
              Clear all
            </Button>
            <Button
              size="sm"
              className="gap-1.5"
              disabled={!dirty || saveMutation.isPending || !draft}
              onClick={() => {
                if (draft) saveMutation.mutate(draft);
              }}
            >
              <Save className="size-3.5" aria-hidden />
              {saveMutation.isPending ? "Saving…" : "Save routing"}
            </Button>
          </div>
        ) : null}
      </CardHeader>
      <CardContent className="space-y-4">
        {isLoading && !report ? (
          <p className="text-sm text-[var(--ops-muted)]">Loading routing…</p>
        ) : null}
        {draft && report ? (
          <>
            {dirty ? (
              <div className="rounded-lg border border-amber-500/35 bg-amber-500/10 px-3 py-2 text-sm font-medium text-amber-800 dark:text-amber-200">
                Unsaved changes — Save to apply (cache ~15s), or Discard.
              </div>
            ) : (
              <p className="text-sm leading-relaxed text-[var(--ops-muted)]">
                Inherit follows code ({XAI_API_FLAGSHIP_MODEL}), including a
                saved grok-4.6 pin. A non-flagship{" "}
                <code className="font-mono">XAI_MODEL</code> still sets the
                deployment default and chat. Other jobs stay on the code
                flagship. Paste a non-flagship id as Custom only as a temporary
                exception.
              </p>
            )}

            <div className="space-y-3">
              {PLATFORM_AI_SLOT_INFO.map((info) => {
                const selectVal = slotSelectValue(draft, info.slot, pickerIds);
                const live = liveEffective?.find((r) => r.slot === info.slot);
                return (
                  <div
                    key={info.slot}
                    className="rounded-lg border border-[var(--ops-border)] bg-[var(--ops-bg)]/60 px-3 py-3"
                  >
                    <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
                      <div className="min-w-0 flex-1 space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-medium">
                            {info.label}
                          </span>
                          {selectVal !== INHERIT_VALUE ? (
                            <OpsMetricChip className="text-sm">
                              Override
                            </OpsMetricChip>
                          ) : (
                            <OpsMetricChip className="text-sm">
                              Inherit
                            </OpsMetricChip>
                          )}
                          {live && !isXaiFlagshipModelId(live.apiId) ? (
                            <StatusPill status="warn" label="Not 4.7" />
                          ) : null}
                        </div>
                        <p className="text-sm text-[var(--ops-muted)]">
                          {info.description}
                        </p>
                        <p className="text-sm text-[var(--ops-muted)]">
                          {info.surfaces}
                          {live ? (
                            <>
                              {" · "}
                              effective{" "}
                              <code className="font-mono">{live.apiId}</code>
                            </>
                          ) : null}
                        </p>
                      </div>
                      <div className="w-full shrink-0 space-y-2 lg:w-72">
                        <Label
                          htmlFor={`model-slot-${info.slot}`}
                          className="sr-only"
                        >
                          {info.label} model
                        </Label>
                        <OpsSelect
                          id={`model-slot-${info.slot}`}
                          size="sm"
                          value={selectVal}
                          onValueChange={(next) =>
                            onSlotSelectChange(info.slot, next)
                          }
                          className="w-full"
                          options={[
                            {
                              value: INHERIT_VALUE,
                              label: "Inherit (code / env default)",
                            },
                            ...pickerOptions.map((opt) => ({
                              value: opt.id,
                              label: opt.badge
                                ? `${opt.label} · ${opt.badge}`
                                : opt.label,
                              description: opt.id,
                            })),
                            {
                              value: CUSTOM_VALUE,
                              label: "Custom API model id…",
                            },
                          ]}
                        />
                        {selectVal === CUSTOM_VALUE ? (
                          <Input
                            value={customBySlot[info.slot] ?? ""}
                            onChange={(e) =>
                              onCustomSlotChange(info.slot, e.target.value)
                            }
                            placeholder="e.g. grok-4.3 or grok-4.20-…"
                            className="font-mono text-sm"
                            spellCheck={false}
                            autoComplete="off"
                          />
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {liveEffective ? (
              <details className="rounded-lg border border-[var(--ops-border)] px-3 py-2.5">
                <summary className="captain-focus-ring flex min-h-11 cursor-pointer items-center rounded-sm text-sm font-medium text-[var(--ops-fg)]">
                  Effort and source
                </summary>
                <div className="ops-phone-stack mt-2.5 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="border-b border-[var(--ops-border)] bg-[var(--ops-hover)] text-[var(--ops-muted)]">
                      <tr>
                        <th className="px-3 py-2 font-medium">Slot</th>
                        <th className="px-3 py-2 font-medium">
                          Effective API id
                        </th>
                        <th className="px-3 py-2 font-medium">Effort</th>
                        <th className="px-3 py-2 font-medium">Source</th>
                      </tr>
                    </thead>
                    <tbody>
                      {liveEffective.map((row) => {
                        const label =
                          PLATFORM_AI_SLOT_INFO.find((i) => i.slot === row.slot)
                            ?.label ?? row.slot;
                        const effortApplies = supportsXaiReasoningEffort(
                          row.apiId,
                        );
                        const effort = effortApplies
                          ? codeDefaultEffortForSlot(row.slot)
                          : "Not sent";
                        return (
                          <tr
                            key={row.slot}
                            className="border-b border-[var(--ops-border)] last:border-0"
                          >
                            <td className="px-3 py-1.5">{label}</td>
                            <td
                              data-label="Effective API id"
                              className="break-all px-3 py-1.5 font-mono"
                            >
                              {row.apiId}
                            </td>
                            <td
                              data-label="Effort"
                              className="px-3 py-1.5 font-mono text-[var(--ops-muted)]"
                            >
                              {effort}
                            </td>
                            <td
                              data-label="Source"
                              className="px-3 py-1.5 text-[var(--ops-muted)]"
                            >
                              {row.overridden ? "platform" : "code / env"}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </details>
            ) : null}

            <AiModelRoutingAdvanced
              draft={draft}
              open={showAdvanced}
              onOpenChange={(open) => setAdvancedOpen(open)}
              hasContent={hasAdvancedContent}
              onUpdate={updateDraft}
            />

            {report.modelRoutingMeta.updatedAt ? (
              <p className="text-sm text-[var(--ops-muted)]">
                Last saved {formatOpsWhen(report.modelRoutingMeta.updatedAt)}
                {report.modelRoutingMeta.updatedBy
                  ? ` · actor ${report.modelRoutingMeta.updatedBy.slice(0, 8)}…`
                  : null}
              </p>
            ) : (
              <p className="text-sm text-[var(--ops-muted)]">
                No platform overrides saved. Env and code defaults apply until
                you Save.
              </p>
            )}
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}
