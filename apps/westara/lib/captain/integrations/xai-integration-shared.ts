/** Client-safe xAI Grok integration types. */

import type { AiChatContextRequest } from "@/lib/captain/ai/ai-chat-context-shared";
import type { CaptainOpenInsightsDetail } from "@/lib/captain/ai/ai-insights-shared";
import type { AiMonthlyUsageStatus } from "@/lib/captain/ai/ai-monthly-credits-shared";
import type { ExplainKpiToolInput } from "@/lib/captain/ai/ai-tools-shared";
import {
  GROK_FREE_PLAN_UPGRADE_HINT,
  GROK_INCLUDED_DPA_NOTE,
  GROK_INCLUDED_EARLY_ACCESS_NOTE,
  GROK_INCLUDED_TITLE,
  isSaasGrokIncludedPlan,
} from "@/lib/captain/integrations/grok-plan-shared";
import type { PlanId } from "@/lib/entitlements/catalog-shared";

export const XAI_DAILY_MESSAGE_LIMIT = 80;

export const XAI_CONSOLE_URL = "https://console.x.ai";
export const XAI_CONSOLE_BILLING_URL =
  "https://console.x.ai/team/default/billing";
export const XAI_CONSOLE_API_KEYS_URL =
  "https://console.x.ai/team/default/api-keys";
export const XAI_GROK_APP_URL = "https://grok.com";

/** localStorage — demo replies without API credits (preview mode). */
export const GROK_DEMO_MODE_STORAGE_KEY = "captain:grok-demo-mode";

/** localStorage — Stock War Room routes to grok-4-heavy when "1". */
export const GROK_TRADING_HEAVY_STORAGE_KEY = "captain:grok-trading-heavy";

/** @deprecated UI uses a single BYOK path — kept for type compatibility. */
export type GrokSetupMode = "api-key";

/**
 * Captain UI model picker ids (stable). normalizeXaiModelId() maps these to
 * current console.x.ai API model ids before every request.
 *
 * Catalog checked against docs.x.ai/developers/models (Grok 4.7 flagship).
 */
export const XAI_MODEL_OPTIONS = [
  {
    id: "grok-4.7",
    label: "Grok 4.7",
    description: "Current flagship — chat, tools, and analysis",
    badge: "Latest",
  },
  {
    id: "grok-4.6",
    label: "Grok 4.6",
    description: "Previous flagship — same reasoning controls",
    badge: "Prior",
  },
  {
    id: "grok-4.5",
    label: "Grok 4.5",
    description: "Older flagship — configurable reasoning",
    badge: "Prior",
  },
  {
    id: "grok-4.3",
    label: "Grok 4.3",
    description: "Strong tools — cheaper 1M context",
    badge: "Value",
  },
  {
    id: "grok-4.20-reasoning",
    label: "Reasoning (4.20)",
    description: "Built-in reasoning — slower, more thorough",
    badge: "Deep",
  },
  {
    id: "grok-4.20-non-reasoning",
    label: "Fast (4.20)",
    description: "Cheaper daily Q&A — no reasoning",
    badge: "Cheap",
  },
  {
    id: "grok-4-heavy",
    label: "Deep (multi-agent)",
    description: "Maps to xAI multi-agent — highest cost, optional War Room",
    badge: "Heavy",
  },
] as const;

export type XaiModelId = (typeof XAI_MODEL_OPTIONS)[number]["id"];

/**
 * UI / legacy ids → live xAI API model ids (see docs.x.ai/docs/models).
 * Short aliases and retired slugs normalize here before generateText.
 */
export const XAI_API_MODEL_ALIASES: Record<string, string> = {
  "grok-4.20-non-reasoning": "grok-4.20-0309-non-reasoning",
  "grok-4.20-reasoning": "grok-4.20-0309-reasoning",
  // Retired / product "Heavy" toggle → current multi-agent API model
  "grok-4-heavy": "grok-4.20-multi-agent-0309",
  "grok-4.20-multi-agent": "grok-4.20-multi-agent-0309",
};

/** @deprecated Prefer XAI_API_MODEL_ALIASES — kept for older imports. */
export const XAI_LEGACY_MODEL_ALIASES = XAI_API_MODEL_ALIASES;

export const XAI_DEFAULT_MODEL_ID: XaiModelId = "grok-4.7";

/** Live API id for the current xAI flagship (chat + tools). */
export const XAI_API_FLAGSHIP_MODEL = "grok-4.7";
/**
 * Flagship ids Ops or `XAI_MODEL` may still store after a catalog bump.
 * They mean "use the code flagship", not a freeze. Add the retiring id here
 * on the next bump so a saved pin cannot keep production on the old model.
 */
export const XAI_CODE_OWNED_FLAGSHIP_IDS = ["grok-4.7", "grok-4.6"] as const;
/**
 * Fast / latency-sensitive jobs. Send reasoningEffort `low`
 * (4.7 and 4.6 default to high if omitted).
 */
export const XAI_API_FAST_MODEL = XAI_API_FLAGSHIP_MODEL;
/** Deep analysis jobs — same flagship with medium effort. */
export const XAI_API_REASONING_MODEL = XAI_API_FLAGSHIP_MODEL;
/** War Room Heavy — same flagship with high effort. */
export const XAI_API_HEAVY_MODEL = XAI_API_FLAGSHIP_MODEL;

/** Map captain/env model ids to current xAI Responses API ids. */
export function normalizeXaiModelId(modelId: string): string {
  const trimmed = modelId.trim();
  return XAI_API_MODEL_ALIASES[trimmed] ?? trimmed;
}

export function isXaiFlagshipModelId(modelId: string): boolean {
  return normalizeXaiModelId(modelId).toLowerCase().startsWith("grok-4.7");
}

/** Saved catalog pin (current or previous flagship) follows {@link XAI_API_FLAGSHIP_MODEL}. */
export function isCodeOwnedFlagshipPin(modelId: string): boolean {
  const id = normalizeXaiModelId(modelId).trim().toLowerCase();
  return (XAI_CODE_OWNED_FLAGSHIP_IDS as readonly string[]).includes(id);
}

export type XaiReasoningEffort = "low" | "medium" | "high";

/**
 * Only models that accept reasoningEffort / reasoning.effort (xAI docs):
 * - grok-4.7 / grok-4.6 / grok-4.5 — controls reasoning depth (default high if omitted)
 * - grok-4.20-multi-agent* — controls agent count
 * grok-4.20-*-reasoning always reasons and rejects the param.
 * grok-4.3 does not document reasoning_effort support.
 */
export function supportsXaiReasoningEffort(modelId: string): boolean {
  const id = normalizeXaiModelId(modelId).toLowerCase();
  if (id.startsWith("grok-4.7")) return true;
  if (id.startsWith("grok-4.6")) return true;
  if (id.startsWith("grok-4.5")) return true;
  if (id.includes("multi-agent")) return true;
  return false;
}

/**
 * xAI providerOptions for every Westara call (AI SDK `providerOptions`).
 *
 * - `store: false` always: the Responses API stores requests/responses for
 *   30 days unless told otherwise (docs.x.ai "Generate Text"); Westara never
 *   chains via `previous_response_id`, so nothing needs server-side state.
 *   `createCaptainXaiProvider` also forces it at the model level.
 * - `reasoningEffort` only when the model accepts it.
 */
export type XaiCallProviderOptions = {
  xai: { store: false; reasoningEffort?: XaiReasoningEffort };
};

export function buildXaiProviderOptions(
  modelId: string,
  effort?: XaiReasoningEffort | null,
): XaiCallProviderOptions {
  if (!effort || !supportsXaiReasoningEffort(modelId)) {
    return { xai: { store: false } };
  }
  return { xai: { store: false, reasoningEffort: effort } };
}

export type XaiIntegrationSettings = {
  /** Captain override; null inherits deployment default (XAI_MODEL env). */
  modelOverride: XaiModelId | null;
  /** Per-captain API key; takes precedence over XAI_API_KEY env when set. */
  apiKey: string | null;
  /** Stock War Room routes to flagship Grok with high reasoning when true. */
  useHeavyForTrading: boolean;
};

export type XaiKeySource = "user" | "env" | "none";

export type XaiIntegrationStatus = {
  modelOverride: XaiModelId | null;
  useHeavyForTrading: boolean;
  configured: boolean;
  /** Where the active API key comes from (user DB row beats deployment env). */
  keySource: XaiKeySource;
  /** Masked captain key when keySource is user. */
  apiKeyMasked: string | null;
  hasUserApiKey: boolean;
  /** Effective model for this captain (override → env → default). */
  modelId: string;
  /** Deployment default from XAI_MODEL env. */
  envModelId: string;
  dailyLimit: number;
  dailyUsed: number;
  /** Monthly KI credits (SaaS): Solo per person, Family shared pool. */
  monthly?: AiMonthlyUsageStatus | null;
  hasConversation: boolean;
  conversationUpdatedAt: string | null;
  /** Primary household plan when known (SaaS billing). */
  planId: PlanId | null;
  /** Product Solo trial (`trial`) — Grok included without BYOK. */
  billingMode?: string | null;
  /** Solo trial / Solo / Family (or sovereign) — Grok included without BYOK. */
  grokIncludedWithPlan: boolean;
  /** ENABLE_PLATFORM_GROK — platform key may back included plans. */
  platformGrokEnabled: boolean;
  /** Art. 21 self-service objection to automatic AI insights (own data). */
  autoInsightsOff?: boolean;
};

export const XAI_API_KEY_PREFIX = "xai-";

export function isValidXaiApiKey(value: string): boolean {
  const trimmed = value.trim();
  return trimmed.startsWith(XAI_API_KEY_PREFIX) && trimmed.length >= 20;
}

export function maskXaiApiKey(key: string | null): string | null {
  if (!key) return null;
  if (key.length <= 12) return `${XAI_API_KEY_PREFIX}…`;
  return `${XAI_API_KEY_PREFIX}…${key.slice(-4)}`;
}

export function isValidXaiModelId(value: string): value is XaiModelId {
  if (XAI_MODEL_OPTIONS.some((option) => option.id === value)) return true;
  return value in XAI_LEGACY_MODEL_ALIASES;
}

export function labelForXaiModel(modelId: string): string {
  const trimmed = modelId.trim();
  const direct = XAI_MODEL_OPTIONS.find((option) => option.id === trimmed);
  if (direct) return direct.label;

  const normalized = normalizeXaiModelId(trimmed);
  const byApiId = XAI_MODEL_OPTIONS.find(
    (option) => normalizeXaiModelId(option.id) === normalized,
  );
  if (byApiId) return byApiId.label;

  if (normalized.startsWith("grok-4.7")) return "Grok 4.7";
  if (normalized.startsWith("grok-4.6")) return "Grok 4.6";
  if (normalized.startsWith("grok-4.5")) return "Grok 4.5";
  if (normalized.startsWith("grok-4.3")) return "Grok 4.3";
  return modelId;
}

export const CAPTAIN_OPEN_AI_EVENT = "captain:open-ai";

export type CaptainOpenAiDetail = {
  initialPrompt?: string;
  /**
   * Prefill the Ask composer without sending — user still presses send.
   * Mutually exclusive with `initialPrompt` (draft wins when both are set).
   */
  initialDraft?: string;
  /**
   * Monotonic key so the same prompt can re-fire while the sheet is open.
   * Auto-filled by `requestCaptainAiAssistant` when omitted.
   */
  promptNonce?: number;
  /** Focused Grok context — defaults to equities-only fleet snapshot. */
  context?: AiChatContextRequest;
  /** Explain → Ask: structured KPI the captain tapped (one-shot on first send). */
  explainContext?: ExplainKpiToolInput;
  /** Open Ask or the Recap section inside the same sheet. */
  surface?: "ask" | "recap";
  /** Monthly insights scope when `surface` is `recap` (on-tap `/api/ai/insights`). */
  insightsRequest?: CaptainOpenInsightsDetail;
};

let captainOpenAiPromptNonce = 0;

export function requestCaptainAiAssistant(detail?: CaptainOpenAiDetail): void {
  if (typeof window === "undefined") return;
  captainOpenAiPromptNonce += 1;
  const next: CaptainOpenAiDetail = {
    ...detail,
    promptNonce: detail?.promptNonce ?? captainOpenAiPromptNonce,
  };
  window.dispatchEvent(
    new CustomEvent<CaptainOpenAiDetail>(CAPTAIN_OPEN_AI_EVENT, {
      detail: next,
    }),
  );
}

export type XaiErrorKind =
  | "no_key"
  | "invalid_key"
  | "no_credits"
  | "forbidden"
  | "rate_limit"
  | "daily_cap"
  | "monthly_cap"
  /** Solo/trial: this person's monthly KI credits are used up (info). */
  | "monthly_limit"
  /** Family: the household's shared monthly KI pool is used up (info). */
  | "monthly_limit_household"
  | "plan_locked"
  | "household_required"
  /** Own xAI key + other household members' data in scope: no call (P0). */
  | "byok_household_scope"
  | "deprecated"
  | "unknown";

export type AiEntitlementErrorCode =
  | "FEATURE_LOCKED"
  | "QUOTA_EXCEEDED"
  | "AI_MONTHLY_LIMIT_REACHED"
  | "AI_BYOK_HOUSEHOLD_SCOPE";

export type AiEntitlementErrorPayload = {
  error?: string;
  message?: string;
  code?: AiEntitlementErrorCode;
  feature?: string;
  quota?: string;
  /** AI_MONTHLY_LIMIT_REACHED: "household" (Family pool) or "user" (Solo). */
  scope?: string;
  resetsAt?: string;
};

/** Monthly KI credits used up — calm info notice, not an error or upsell. */
export function isAiMonthlyLimitKind(kind: XaiErrorKind | null | undefined) {
  return kind === "monthly_limit" || kind === "monthly_limit_household";
}

/** Map structured entitlement API errors to captain-friendly kinds. */
export function classifyEntitlementErrorPayload(
  payload: AiEntitlementErrorPayload,
): XaiErrorKind | null {
  if (!payload.code) return null;
  if (payload.code === "AI_BYOK_HOUSEHOLD_SCOPE") return "byok_household_scope";

  const msg = (payload.error ?? "").toLowerCase();
  if (msg.includes("complete household setup")) {
    return "household_required";
  }

  if (payload.code === "AI_MONTHLY_LIMIT_REACHED") {
    return payload.scope === "household"
      ? "monthly_limit_household"
      : "monthly_limit";
  }

  if (payload.code === "QUOTA_EXCEEDED") {
    if (
      payload.quota === "max_ai_messages_month" ||
      msg.includes("max_ai_messages_month")
    ) {
      return "monthly_cap";
    }
    if (msg.includes("daily ai limit")) {
      return "daily_cap";
    }
    return "monthly_cap";
  }

  if (payload.code === "FEATURE_LOCKED") {
    return "plan_locked";
  }

  return null;
}

export type XaiErrorContext = {
  grokIncludedWithPlan?: boolean;
  platformGrokEnabled?: boolean;
  planId?: PlanId | null;
  billingMode?: string | null;
};

export function grokErrorContextFromStatus(
  status: Pick<
    XaiIntegrationStatus,
    "grokIncludedWithPlan" | "platformGrokEnabled" | "planId" | "billingMode"
  >,
): XaiErrorContext {
  return {
    grokIncludedWithPlan: status.grokIncludedWithPlan,
    platformGrokEnabled: status.platformGrokEnabled,
    planId: status.planId,
    billingMode: status.billingMode,
  };
}

export type XaiErrorGuidance = {
  kind: XaiErrorKind;
  title: string;
  message: string;
  steps: string[];
  primaryHref: string;
  primaryLabel: string;
  secondaryHref?: string;
  secondaryLabel?: string;
};

export type XaiConnectionTestResult = {
  ok: boolean;
  testedAt: string;
  modelId: string;
  latencyMs: number;
  replyPreview: string | null;
  errorKind: XaiErrorKind | null;
  error: string | null;
};

export const GROK_DEMO_REPLIES: Record<string, string> = {
  default:
    "Demo Mode is on. Your live context would load here with Grok included on Solo/Family. Open Integrations → AI for status after setup.",
  overweight:
    "Demo insight: review positions above 12% weight — concentration risk is the first thing a real Grok reply would flag from your equities book.",
  momentum:
    "Demo insight: momentum leaders and laggards would rank here from your Radar composite scores — connect Grok for live analysis.",
};

/** Classify provider / app errors into captain-friendly guidance. */
export function classifyXaiErrorMessage(message: string): XaiErrorKind {
  const lower = message.toLowerCase();
  if (
    lower.includes("own xai key is only used for data you manage yourself") ||
    lower.includes("own xai key is only used for your own data")
  ) {
    return "byok_household_scope";
  }
  if (lower.includes("complete household setup")) {
    return "household_required";
  }
  if (
    lower.includes("feature not available on your plan") ||
    (lower.includes("ai_chat") && lower.includes("plan"))
  ) {
    return "plan_locked";
  }
  // "KI" is the pre-rename wording (older servers / cached responses).
  if (/this month's (?:ai|ki) credits/.test(lower)) {
    return lower.includes("your household")
      ? "monthly_limit_household"
      : "monthly_limit";
  }
  if (lower.includes("plan limit reached for max_ai_messages_month")) {
    return "monthly_cap";
  }
  if (
    lower.includes("no xai api key") ||
    lower.includes("add one under integrations") ||
    lower.includes("grok is included with your plan") ||
    lower.includes("upgrade to pro for included grok")
  ) {
    return "no_key";
  }
  if (lower.includes("daily ai limit")) return "daily_cap";
  if (
    lower.includes("permission-denied") ||
    lower.includes("available credits") ||
    lower.includes("spending limit") ||
    lower.includes("no credits")
  ) {
    return "no_credits";
  }
  if (
    lower.includes("incorrect api key") ||
    lower.includes("invalid_api_key") ||
    lower.includes("invalid xai api key") ||
    lower.includes("unauthorized")
  ) {
    return "invalid_key";
  }
  if (lower.includes("rate limit")) return "rate_limit";
  if (lower.includes("live search is deprecated") || lower.includes("gone")) {
    return "deprecated";
  }
  if (lower.includes("403") || lower.includes("forbidden")) {
    return "forbidden";
  }
  return "unknown";
}

export function xaiErrorGuidance(
  kind: XaiErrorKind,
  captainName = "You",
  context: XaiErrorContext = {},
): XaiErrorGuidance {
  const included =
    context.grokIncludedWithPlan === true ||
    isSaasGrokIncludedPlan(context.planId, context.billingMode);

  switch (kind) {
    case "no_key":
      if (included) {
        return {
          kind,
          title: GROK_INCLUDED_TITLE,
          message: `${captainName}, chat help is included with Solo and Family — you do not need a personal API key. ${GROK_INCLUDED_DPA_NOTE}`,
          steps: [
            "Open AI from the top bar or Insights on Budget, Bridge, or Fleet",
            context.platformGrokEnabled
              ? "Your household uses the Westara-managed connection — check status under Integrations → AI"
              : GROK_INCLUDED_EARLY_ACCESS_NOTE,
            "A personal API key is not required on Solo or Family",
          ],
          primaryHref: "/settings/integrations#intelligence",
          primaryLabel: "Grok status",
          secondaryHref: "/help?q=ai-enable",
          secondaryLabel: "How Grok works",
        };
      }
      return {
        kind,
        title: "Chat help not available on Free",
        message: `${captainName}, ${GROK_FREE_PLAN_UPGRADE_HINT}`,
        steps: [
          "Upgrade to Solo or Family under Plans for included chat help",
          "After upgrading, check status under Integrations → AI",
        ],
        primaryHref: "/settings/billing?plan=solo&source=ai_gate",
        primaryLabel: "View plans",
        secondaryHref: "/settings/integrations#intelligence",
        secondaryLabel: "Grok status",
      };
    case "no_credits":
      if (included && context.platformGrokEnabled) {
        return {
          kind,
          title: "Grok temporarily unavailable",
          message:
            "Westara-managed Grok connection hit a platform limit. Your plan still includes Grok — try again shortly or contact support if this persists.",
          steps: [
            "Wait a few minutes and open the assistant again",
            "Check your monthly AI quota under Plans",
          ],
          primaryHref: "/settings/integrations#intelligence",
          primaryLabel: "Grok status",
          secondaryHref: "/help?q=ai-limits",
          secondaryLabel: "AI limits",
        };
      }
      return {
        kind,
        title: included ? "Personal API credits needed" : "API credits needed",
        message: included
          ? "Your personal xAI key has no remaining credits. Remove it under Integrations → AI to use Grok included with your plan, or add credits at console.x.ai."
          : "Your key is valid but the xAI API team has no remaining credits or hit its monthly spend cap. Add credits at console.x.ai.",
        steps: included
          ? [
              "Integrations → AI → Remove personal key to use plan inclusion",
              "Or console.x.ai → Billing → Add credits on your own key",
              "Open the assistant again from the top bar",
            ]
          : [
              "console.x.ai → Billing → Add credits or raise spending limit",
              "Wait a minute, then try the assistant again",
              "Open the assistant again from the top bar",
            ],
        primaryHref: included
          ? "/settings/integrations#intelligence"
          : XAI_CONSOLE_BILLING_URL,
        primaryLabel: included ? "Grok status" : "Add credits → console.x.ai",
        secondaryHref: included
          ? XAI_CONSOLE_BILLING_URL
          : "/settings/integrations#intelligence",
        secondaryLabel: included ? "Add credits (own key)" : "Grok status",
      };
    case "invalid_key":
      return {
        kind,
        title: "Invalid API key",
        message:
          "xAI rejected this key. Generate a fresh xai-… key — do not paste your grok.com login password.",
        steps: [
          "console.x.ai → API keys → Revoke old key if needed",
          "Create a new key",
          "Check status under Integrations → AI",
        ],
        primaryHref: XAI_CONSOLE_API_KEYS_URL,
        primaryLabel: "Manage API keys",
        secondaryHref: "/settings/integrations#intelligence",
        secondaryLabel: "Grok status",
      };
    case "daily_cap":
      return {
        kind,
        title: "Daily message cap reached",
        message: `See you tomorrow, ${captainName} — today's AI limit on this self-hosted server is used up (resets midnight UTC). On Westara Cloud, AI uses monthly credits instead.`,
        steps: ["Try again after midnight UTC"],
        primaryHref: "/settings/integrations#intelligence",
        primaryLabel: "Grok status",
      };
    case "monthly_cap":
      return {
        kind,
        title: "Monthly AI quota reached",
        message: `${captainName}, you've used this month's included Grok messages on your plan. The quota resets with your next billing cycle.`,
        steps: [
          "Check usage under Billing / Tarife",
          "Try again next month, or upgrade for a higher quota",
        ],
        primaryHref: "/settings/billing",
        primaryLabel: "View usage",
        secondaryHref: "/settings/integrations#intelligence",
        secondaryLabel: "Grok status",
      };
    case "monthly_limit":
    case "monthly_limit_household":
      return {
        kind,
        title: "AI credits used up",
        message:
          kind === "monthly_limit_household"
            ? "Your household has used up this month's AI credits. They reset on the 1st. Questions? support@westara.io"
            : "You've used up this month's AI credits. They reset on the 1st. Questions? support@westara.io",
        steps: [],
        primaryHref: "/settings/integrations#intelligence",
        primaryLabel: "Grok status",
      };
    case "household_required":
      return {
        kind,
        title: "Finish household setup",
        message: `${captainName}, set up your household first — then Grok chat and budget AI features unlock for your family.`,
        steps: [
          "Household → Overview → complete your household profile",
          "Invite a partner later if you want — solo setup works too",
          "Return here and open the assistant again",
        ],
        primaryHref: "/settings/household",
        primaryLabel: "Household settings",
        secondaryHref: "/help?q=household",
        secondaryLabel: "Household help",
      };
    case "plan_locked":
      return {
        kind,
        title: "Chat help unlocks on Solo",
        message: `${captainName}, you're in good shape on Free — Bridge, Fleet, and Budget are all yours. When you're ready for AI to explain your numbers and chat through ideas, Solo and Family include it — no separate setup.`,
        steps: [
          "Household → Usage → compare Solo and Family plans",
          "Everything you've logged stays — upgrading only adds AI",
        ],
        primaryHref: "/settings/billing?plan=solo&source=grok_hub",
        primaryLabel: "Explore plans",
        secondaryHref: "/settings/integrations#intelligence",
        secondaryLabel: "Grok status",
      };
    case "rate_limit":
      return {
        kind,
        title: "Too many requests",
        message:
          "xAI or Westara rate limits tripped — pause a moment and retry.",
        steps: ["Wait 30–60 seconds", "Send a shorter prompt"],
        primaryHref: "/settings/integrations#intelligence",
        primaryLabel: "Grok status",
      };
    case "byok_household_scope":
      return {
        kind,
        title: "Your own key is for your data only",
        message:
          "Your own xAI key is only used for data you manage yourself. This request includes other people's data, for example from “All”, from a joint or partner account, or from a chat that started in “All”. Start a new chat in “Me” or ask without that data.",
        steps: [],
        primaryHref: "/settings/integrations#intelligence",
        primaryLabel: "Grok status",
      };
    case "deprecated":
      return {
        kind,
        title: "Deprecated xAI feature",
        message:
          "An outdated API option was requested. Refresh the page — Westara keeps web search off by design.",
        steps: ["Hard refresh the app", "Retry chat"],
        primaryHref: "/settings/integrations#intelligence",
        primaryLabel: "Grok status",
      };
    case "forbidden":
      return {
        kind,
        title: "Access denied",
        message:
          "xAI returned 403. Usually credits, team permissions, or a revoked key.",
        steps: [
          "Billing → confirm credits on console.x.ai",
          "API keys → confirm key is active",
        ],
        primaryHref: XAI_CONSOLE_BILLING_URL,
        primaryLabel: "Open billing",
        secondaryHref: XAI_CONSOLE_API_KEYS_URL,
        secondaryLabel: "API keys",
      };
    default:
      return {
        kind: "unknown",
        title: "Grok unavailable",
        message:
          "Something went wrong reaching xAI. Try Test Connection for a precise diagnosis.",
        steps: [
          "Check Grok status under Integrations",
          "Confirm credits at console.x.ai",
        ],
        primaryHref: "/settings/integrations#intelligence",
        primaryLabel: "Grok status",
        secondaryHref: XAI_CONSOLE_URL,
        secondaryLabel: "console.x.ai",
      };
  }
}

export function isGrokDemoModeEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(GROK_DEMO_MODE_STORAGE_KEY) === "1";
}

export function setGrokDemoModeEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  if (enabled) {
    window.localStorage.setItem(GROK_DEMO_MODE_STORAGE_KEY, "1");
  } else {
    window.localStorage.removeItem(GROK_DEMO_MODE_STORAGE_KEY);
  }
}

export function isGrokTradingHeavyEnabled(): boolean {
  if (typeof window === "undefined") return false;
  return window.localStorage.getItem(GROK_TRADING_HEAVY_STORAGE_KEY) === "1";
}

export function setGrokTradingHeavyEnabled(enabled: boolean): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(
    GROK_TRADING_HEAVY_STORAGE_KEY,
    enabled ? "1" : "0",
  );
}

export function pickGrokDemoReply(prompt: string): string {
  const lower = prompt.toLowerCase();
  if (lower.includes("overweight") || lower.includes("concentration")) {
    return GROK_DEMO_REPLIES.overweight;
  }
  if (lower.includes("momentum")) {
    return GROK_DEMO_REPLIES.momentum;
  }
  return GROK_DEMO_REPLIES.default;
}
