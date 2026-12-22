/**
 * Client-safe platform AI model routing — Ops can re-point models without a deploy.
 * Live API ids are still normalized via xai-integration-shared aliases.
 */

import {
  isCodeOwnedFlagshipPin,
  isXaiFlagshipModelId,
  labelForXaiModel,
  normalizeXaiModelId,
  supportsXaiReasoningEffort,
  XAI_API_FLAGSHIP_MODEL,
  XAI_DEFAULT_MODEL_ID,
  XAI_MODEL_OPTIONS,
  type XaiReasoningEffort,
} from "@/lib/captain/integrations/xai-integration-shared";

export const PLATFORM_AI_SETTINGS_ID = "default";

/** Configurable model slots (task + product paths). */
export const PLATFORM_AI_MODEL_SLOTS = [
  "default",
  "chat",
  "insights",
  "stock_pulse",
  "stock_intelligence",
  "stock_heavy",
  "budget_intelligence",
  "bank_csv",
  "budget_rules_suggest",
] as const;

export type PlatformAiModelSlot = (typeof PLATFORM_AI_MODEL_SLOTS)[number];

export type PlatformAiCatalogExtra = {
  id: string;
  label: string;
  description?: string;
};

export type PlatformAiRouting = {
  /**
   * Per-slot model id (UI alias or live API id). null/omit = use code/env default.
   */
  models: Partial<Record<PlatformAiModelSlot, string | null>>;
  /** Merge onto built-in aliases before every request (legacy → live). */
  aliases: Record<string, string>;
  /** Ops-defined presets for the picker when xAI ships a new model. */
  catalogExtras: PlatformAiCatalogExtra[];
  /** Operator notes (runbook). */
  notes: string | null;
};

export type PlatformAiRoutingMeta = {
  routing: PlatformAiRouting;
  updatedAt: string | null;
  updatedBy: string | null;
  source: "db" | "defaults";
};

export type PlatformAiSlotInfo = {
  slot: PlatformAiModelSlot;
  label: string;
  description: string;
  /** Product surface hint for operators. */
  surfaces: string;
};

export const PLATFORM_AI_SLOT_INFO: readonly PlatformAiSlotInfo[] = [
  {
    slot: "default",
    label: "Deployment default",
    description: `Fallback when a tenant has no model preference — also used for chat if chat is unset. Code: ${XAI_API_FLAGSHIP_MODEL}, effort low.`,
    surfaces: "Chat, Connection Hub default",
  },
  {
    slot: "chat",
    label: "Westara chat",
    description: `Ask Westara tool-calling when no captain model override. Code: ${XAI_API_FLAGSHIP_MODEL}, effort low.`,
    surfaces: "Top bar, AI sheet",
  },
  {
    slot: "insights",
    label: "Insights",
    description: `Short insight cards. Code: ${XAI_API_FLAGSHIP_MODEL}, effort low.`,
    surfaces: "Bridge, Budget, Fleet Insights",
  },
  {
    slot: "stock_pulse",
    label: "Watchlist pulse",
    description: `Fast stance lines on Radar watchlist. Code: ${XAI_API_FLAGSHIP_MODEL}, effort low.`,
    surfaces: "Radar → Watchlist pulse",
  },
  {
    slot: "stock_intelligence",
    label: "War Room / deep scan",
    description: `Full stock intelligence (standard, Heavy off). Code: ${XAI_API_FLAGSHIP_MODEL}, effort medium. Feature frozen.`,
    surfaces: "Radar → War Room, deep scan",
  },
  {
    slot: "stock_heavy",
    label: "War Room Heavy",
    description: `When a tenant enables deeper trading analysis. Code: ${XAI_API_FLAGSHIP_MODEL}, effort high. Feature frozen.`,
    surfaces: "War Room + Heavy toggle",
  },
  {
    slot: "budget_intelligence",
    label: "Budget analyst",
    description: `Household budget AI scenarios and summaries. Code: ${XAI_API_FLAGSHIP_MODEL}, effort medium. Feature frozen.`,
    surfaces: "Budget → Intelligence",
  },
  {
    slot: "bank_csv",
    label: "Bank CSV",
    description: `Statement leftover categorization batches. Code: ${XAI_API_FLAGSHIP_MODEL}, effort low.`,
    surfaces: "Budget bank import",
  },
  {
    slot: "budget_rules_suggest",
    label: "Autopilot rules",
    description: `Compressed payee cluster → rule suggestions. Code: ${XAI_API_FLAGSHIP_MODEL}, effort low.`,
    surfaces: "Budget → Rules",
  },
] as const;

export const EMPTY_PLATFORM_AI_ROUTING: PlatformAiRouting = {
  models: {},
  aliases: {},
  catalogExtras: [],
  notes: null,
};

/** xAI model id shape — allows future models without a code change. */
export function isValidXaiModelIdFormat(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 128) return false;
  return /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(trimmed);
}

export function emptyPlatformAiRouting(): PlatformAiRouting {
  return {
    models: {},
    aliases: {},
    catalogExtras: [],
    notes: null,
  };
}

/**
 * Concrete flagship ids. Saving them does not freeze the catalog:
 * {@link resolvePlatformSlotModelId} treats current and previous flagship
 * pins as "follow code" so the next bump does not need an Ops save.
 * Effort still comes from codeDefaultEffortForSlot (low / medium / high).
 */
export const CURRENT_CATALOG_PLATFORM_MODEL_PRESET: Partial<
  Record<PlatformAiModelSlot, string>
> = {
  default: XAI_API_FLAGSHIP_MODEL,
  chat: XAI_API_FLAGSHIP_MODEL,
  insights: XAI_API_FLAGSHIP_MODEL,
  stock_pulse: XAI_API_FLAGSHIP_MODEL,
  stock_intelligence: XAI_API_FLAGSHIP_MODEL,
  stock_heavy: XAI_API_FLAGSHIP_MODEL,
  budget_intelligence: XAI_API_FLAGSHIP_MODEL,
  bank_csv: XAI_API_FLAGSHIP_MODEL,
  budget_rules_suggest: XAI_API_FLAGSHIP_MODEL,
};

/** @deprecated Use CURRENT_CATALOG_PLATFORM_MODEL_PRESET. */
export const RADAR_SAFE_PLATFORM_MODEL_PRESET =
  CURRENT_CATALOG_PLATFORM_MODEL_PRESET;

/** Per-job reasoningEffort when the resolved model accepts the param. */
export function codeDefaultEffortForSlot(
  slot: PlatformAiModelSlot,
): XaiReasoningEffort {
  switch (slot) {
    case "stock_heavy":
      return "high";
    case "stock_intelligence":
    case "budget_intelligence":
      return "medium";
    default:
      return "low";
  }
}

/** Merge preset slot models into an existing routing (keeps aliases/catalog/notes). */
export function applyPlatformModelPreset(
  routing: PlatformAiRouting,
  preset: Partial<Record<PlatformAiModelSlot, string>>,
): PlatformAiRouting {
  const models = { ...routing.models };
  for (const [slot, id] of Object.entries(preset) as Array<
    [PlatformAiModelSlot, string]
  >) {
    if (id?.trim()) models[slot] = id.trim();
  }
  return { ...routing, models };
}

/** Slot value that actually overrides code. Flagship catalog pins do not. */
export function platformModelException(
  value: string | null | undefined,
): string | null {
  const trimmed = value?.trim() || "";
  if (!trimmed || isCodeOwnedFlagshipPin(trimmed)) return null;
  return trimmed;
}

export function codeDefaultModelForSlot(
  slot: PlatformAiModelSlot,
  envModel?: string | null,
): string {
  const env = envModel?.trim() || null;
  const deployment = isCodeOwnedFlagshipPin(env || XAI_DEFAULT_MODEL_ID)
    ? XAI_API_FLAGSHIP_MODEL
    : normalizeXaiModelId(env || XAI_DEFAULT_MODEL_ID);

  switch (slot) {
    case "default":
    case "chat":
      return deployment;
    case "insights":
    case "stock_pulse":
    case "stock_intelligence":
    case "stock_heavy":
    case "budget_intelligence":
    case "bank_csv":
    case "budget_rules_suggest":
      return XAI_API_FLAGSHIP_MODEL;
    default:
      return deployment;
  }
}

export type OpsModelCatalogOption = {
  id: string;
  label: string;
  description: string;
  badge?: string;
};

export function builtInModelCatalogOptions(): OpsModelCatalogOption[] {
  const fromUi: OpsModelCatalogOption[] = XAI_MODEL_OPTIONS.map((o) => ({
    id: o.id,
    label: o.label,
    description: o.description,
    badge: o.badge,
  }));

  // Live API ids as explicit presets (ops often paste console.x.ai names)
  const apiPresets: OpsModelCatalogOption[] = [
    {
      id: XAI_API_FLAGSHIP_MODEL,
      label: "Grok 4.7 (API)",
      description:
        "Current flagship — send reasoningEffort or it defaults high",
      badge: "API",
    },
    {
      id: "grok-4.6",
      label: "Grok 4.6 (API)",
      description: "Previous flagship — a saved pin follows the code flagship",
      badge: "API",
    },
    {
      id: "grok-4.5",
      label: "Grok 4.5 (API)",
      description: "Older flagship — supports reasoningEffort",
      badge: "API",
    },
    {
      id: "grok-4.3",
      label: "Grok 4.3 (API)",
      description: "Cheaper 1M-context tools model",
      badge: "API",
    },
    {
      id: "grok-4.20-0309-non-reasoning",
      label: "Fast 4.20 (API)",
      description: "Live non-reasoning id — no reasoningEffort param",
      badge: "API",
    },
    {
      id: "grok-4.20-0309-reasoning",
      label: "Reasoning 4.20 (API)",
      description: "Live 4.20 reasoning — no reasoningEffort param",
      badge: "API",
    },
    {
      id: "grok-4.20-multi-agent-0309",
      label: "Multi-agent (API)",
      description: "Parallel agents — high cost",
      badge: "API",
    },
  ];

  const seen = new Set(fromUi.map((o) => o.id));
  const merged: OpsModelCatalogOption[] = [...fromUi];
  for (const p of apiPresets) {
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    merged.push(p);
  }
  return merged;
}

export function opsModelPickerOptions(
  routing: PlatformAiRouting,
): Array<{ id: string; label: string; description: string; badge?: string }> {
  const base = builtInModelCatalogOptions();
  const seen = new Set(base.map((o) => o.id));
  for (const extra of routing.catalogExtras) {
    const id = extra.id.trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    base.push({
      id,
      label: extra.label.trim() || id,
      description: extra.description?.trim() || "Ops catalog extra",
      badge: "Custom",
    });
  }
  return base;
}

export function normalizePlatformAiRouting(raw: unknown): PlatformAiRouting {
  const empty = emptyPlatformAiRouting();
  if (!raw || typeof raw !== "object") return empty;
  const obj = raw as Record<string, unknown>;

  const models: PlatformAiRouting["models"] = {};
  if (obj.models && typeof obj.models === "object") {
    const m = obj.models as Record<string, unknown>;
    for (const slot of PLATFORM_AI_MODEL_SLOTS) {
      const v = m[slot];
      if (v == null || v === "") {
        models[slot] = null;
        continue;
      }
      if (typeof v === "string" && isValidXaiModelIdFormat(v)) {
        models[slot] = v.trim();
      }
    }
  }

  const aliases: Record<string, string> = {};
  if (obj.aliases && typeof obj.aliases === "object") {
    for (const [k, v] of Object.entries(
      obj.aliases as Record<string, unknown>,
    )) {
      if (
        typeof k === "string" &&
        typeof v === "string" &&
        isValidXaiModelIdFormat(k) &&
        isValidXaiModelIdFormat(v)
      ) {
        aliases[k.trim()] = v.trim();
      }
    }
  }

  const catalogExtras: PlatformAiCatalogExtra[] = [];
  if (Array.isArray(obj.catalogExtras)) {
    for (const row of obj.catalogExtras) {
      if (!row || typeof row !== "object") continue;
      const r = row as Record<string, unknown>;
      if (typeof r.id !== "string" || !isValidXaiModelIdFormat(r.id)) continue;
      const label =
        typeof r.label === "string" && r.label.trim()
          ? r.label.trim().slice(0, 80)
          : r.id.trim();
      const description =
        typeof r.description === "string"
          ? r.description.trim().slice(0, 200) || undefined
          : undefined;
      catalogExtras.push({ id: r.id.trim(), label, description });
      if (catalogExtras.length >= 40) break;
    }
  }

  const notes =
    typeof obj.notes === "string"
      ? obj.notes.trim().slice(0, 2000) || null
      : null;

  return { models, aliases, catalogExtras, notes };
}

/** Resolve a slot to a live API model id (platform override → code default). */
export function resolvePlatformSlotModelId(
  slot: PlatformAiModelSlot,
  routing: PlatformAiRouting | null | undefined,
  envModel?: string | null,
  extraAliases?: Record<string, string>,
): string {
  const mergedAliases = {
    ...(routing?.aliases ?? {}),
    ...(extraAliases ?? {}),
  };
  const stored = routing?.models[slot]?.trim() || "";
  // A saved current/previous flagship follows code, even when XAI_MODEL is stale.
  if (stored && isCodeOwnedFlagshipPin(stored)) return XAI_API_FLAGSHIP_MODEL;
  if (stored) return normalizeWithAliases(stored, mergedAliases);

  // Chat inherits deployment default when chat-specific unset.
  if (slot === "chat") {
    const def = routing?.models.default?.trim() || "";
    if (def && isCodeOwnedFlagshipPin(def)) return XAI_API_FLAGSHIP_MODEL;
    if (def) return normalizeWithAliases(def, mergedAliases);
  }

  return normalizeWithAliases(
    codeDefaultModelForSlot(slot, envModel),
    mergedAliases,
  );
}

export function normalizeWithAliases(
  modelId: string,
  aliases: Record<string, string>,
): string {
  const trimmed = modelId.trim();
  const viaOps = aliases[trimmed];
  if (viaOps) return normalizeXaiModelId(viaOps);
  return normalizeXaiModelId(trimmed);
}

export function friendlyModelLabel(modelId: string): string {
  return labelForXaiModel(modelId);
}

export function platformRoutingHasOverrides(
  routing: PlatformAiRouting,
): boolean {
  const hasModel = PLATFORM_AI_MODEL_SLOTS.some(
    (s) => platformModelException(routing.models[s]) != null,
  );
  return (
    hasModel ||
    Object.keys(routing.aliases).length > 0 ||
    routing.catalogExtras.length > 0 ||
    Boolean(routing.notes?.trim())
  );
}

export function effectiveRoutingTable(
  routing: PlatformAiRouting,
  envModel?: string | null,
): Array<{
  slot: PlatformAiModelSlot;
  label: string;
  effectiveApiId: string;
  source: "platform" | "code";
  override: string | null;
  recommendedEffort: XaiReasoningEffort;
  effortApplies: boolean;
  catalogCurrent: boolean;
}> {
  return PLATFORM_AI_SLOT_INFO.map((info) => {
    const override = platformModelException(routing.models[info.slot]);
    const effectiveApiId = resolvePlatformSlotModelId(
      info.slot,
      routing,
      envModel,
    );
    const recommendedEffort = codeDefaultEffortForSlot(info.slot);
    return {
      slot: info.slot,
      label: info.label,
      effectiveApiId,
      source: override ? ("platform" as const) : ("code" as const),
      override,
      recommendedEffort,
      effortApplies: supportsXaiReasoningEffort(effectiveApiId),
      catalogCurrent: isXaiFlagshipModelId(effectiveApiId),
    };
  });
}

export function clonePlatformAiRouting(
  routing: PlatformAiRouting,
): PlatformAiRouting {
  return {
    models: { ...routing.models },
    aliases: { ...routing.aliases },
    catalogExtras: routing.catalogExtras.map((e) => ({ ...e })),
    notes: routing.notes,
  };
}

export function platformAiRoutingEqual(
  a: PlatformAiRouting,
  b: PlatformAiRouting,
): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}
