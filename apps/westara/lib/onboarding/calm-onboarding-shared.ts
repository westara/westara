/**
 * Calm first screens (Ops switch `calmOnboardingEnabled`): at most four, one
 * question each. Client-safe rules only; the switch itself is read on the
 * server in `calm-onboarding-switch.ts`.
 */

import {
  CAPTAIN_FOCUS_VALUES,
  type CaptainFocus,
} from "@/lib/captain/core/captain-focus-shared";
import type { OnboardingFunnelStep } from "@/lib/onboarding/onboarding-funnel-analytics-shared";
import {
  ONBOARDING_HANDOFF_PATH,
  resolveOnboardingImportPath,
} from "@/lib/onboarding/onboarding-handoff-shared";

export const CALM_SCREENS = ["name", "focus", "assistant", "data"] as const;
export type CalmScreen = (typeof CALM_SCREENS)[number];

/** `builtin` is the assistant inside the app; `mcp` is the person's own client. */
export const CALM_ASSISTANTS = ["builtin", "mcp"] as const;
export type CalmAssistant = (typeof CALM_ASSISTANTS)[number];

export const CALM_DATA_PATHS = ["import", "account"] as const;
export type CalmDataPath = (typeof CALM_DATA_PATHS)[number];

/** Query flag that opens the account form on the dashboard. */
export const CALM_ADD_ACCOUNT_PARAM = "add";
export const CALM_ADD_ACCOUNT_VALUE = "account";

export type CalmAssistantAnswer = CalmAssistant | "both" | "none" | null;

export type CalmAnswers = {
  name: string;
  /** App focus. Null keeps the one already stored. */
  focus: CaptainFocus | null;
  /** `none` is an answer; `both` selects built-in + MCP; null means not answered yet. */
  assistant: CalmAssistantAnswer;
  data: CalmDataPath | null;
};

export const EMPTY_CALM_ANSWERS: CalmAnswers = {
  name: "",
  focus: null,
  assistant: null,
  data: null,
};

function isCaptainFocus(value: unknown): value is CaptainFocus {
  return CAPTAIN_FOCUS_VALUES.includes(value as CaptainFocus);
}

export function isCalmAssistant(value: unknown): value is CalmAssistant {
  return CALM_ASSISTANTS.includes(value as CalmAssistant);
}

export function calmAssistantIncludes(
  answer: CalmAssistantAnswer,
  choice: CalmAssistant,
): boolean {
  if (answer === "both") return true;
  return answer === choice;
}

export function toggleCalmAssistant(
  current: CalmAssistantAnswer,
  choice: CalmAssistant,
): CalmAssistantAnswer {
  const hasBuiltin = calmAssistantIncludes(current, "builtin");
  const hasMcp = calmAssistantIncludes(current, "mcp");
  const nextBuiltin = choice === "builtin" ? !hasBuiltin : hasBuiltin;
  const nextMcp = choice === "mcp" ? !hasMcp : hasMcp;
  if (nextBuiltin && nextMcp) return "both";
  if (nextBuiltin) return "builtin";
  if (nextMcp) return "mcp";
  return null;
}

/** Collapse multi-select `both` to `"mcp"` for the API + dashboard connect card (built-in stays on). */
export function resolveCalmAssistantPayload(
  answer: CalmAssistantAnswer,
): CalmAssistant | "none" | null {
  if (answer === "both") return "mcp";
  return answer;
}

function isCalmDataPath(value: unknown): value is CalmDataPath {
  return CALM_DATA_PATHS.includes(value as CalmDataPath);
}

/**
 * Which questions this person gets. A known name is not asked again. Someone
 * who joined another household already has company, data and an assistant
 * there. The AI question stays even while the connector is off.
 */
export function resolveCalmScreens(input: {
  hasName: boolean;
  joinedHousehold: boolean;
}): CalmScreen[] {
  return CALM_SCREENS.filter((screen) => {
    if (screen === "name") return !input.hasName;
    return !input.joinedHousehold;
  });
}

/** True when Continue may go on. The name is optional, so empty means Skip. */
export function isCalmScreenAnswered(
  screen: CalmScreen,
  answers: CalmAnswers,
): boolean {
  if (screen === "name") return answers.name.trim().length > 0;
  return answers[screen] !== null;
}

/** Where the captain lands once setup is saved. */
export function resolveCalmDestination(
  path: CalmDataPath | null,
  captainFocus: CaptainFocus,
): string {
  // "A bank file" opens the cash import; a wealth-only captain has a depot.
  if (path === "import") {
    return resolveOnboardingImportPath(
      captainFocus === "portfolio" ? "portfolio" : "household",
    );
  }
  if (path === "account") {
    return `${ONBOARDING_HANDOFF_PATH}&${CALM_ADD_ACCOUNT_PARAM}=${CALM_ADD_ACCOUNT_VALUE}`;
  }
  return ONBOARDING_HANDOFF_PATH;
}

/** The funnel had a name for every question except the AI one. */
export const CALM_FUNNEL_STEP: Record<CalmScreen, OnboardingFunnelStep> = {
  name: "profile",
  focus: "focus",
  assistant: "assistant",
  data: "portfolio",
};

export type CalmDraft = {
  /** Whose draft it is: another account in this tab must not get it. */
  email: string;
  screen: CalmScreen | null;
  answers: CalmAnswers;
};

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function serializeCalmDraft(draft: CalmDraft): string {
  return JSON.stringify({ ...draft, email: normalizeEmail(draft.email) });
}

/** The stored draft when it belongs to this email, otherwise a fresh one. */
export function parseCalmDraft(raw: string, email: string): CalmDraft {
  const fresh: CalmDraft = {
    email: normalizeEmail(email),
    screen: null,
    answers: EMPTY_CALM_ANSWERS,
  };
  if (!raw || !fresh.email) return fresh;
  try {
    const value = JSON.parse(raw) as {
      email?: unknown;
      screen?: unknown;
      answers?: Partial<Record<keyof CalmAnswers, unknown>>;
    } | null;
    if (value?.email !== fresh.email) return fresh;
    const { screen, answers } = value;
    return {
      email: fresh.email,
      screen: CALM_SCREENS.includes(screen as CalmScreen)
        ? (screen as CalmDraft["screen"])
        : null,
      answers: {
        name: typeof answers?.name === "string" ? answers.name : "",
        focus: isCaptainFocus(answers?.focus) ? answers.focus : null,
        assistant:
          answers?.assistant === "none" ||
          answers?.assistant === "both" ||
          isCalmAssistant(answers?.assistant)
            ? answers.assistant
            : null,
        data: isCalmDataPath(answers?.data) ? answers.data : null,
      },
    };
  } catch {
    return fresh;
  }
}

/** First letter of the name, as a person would write it. Empty without one. */
export function calmNameInitial(name: string): string {
  // Spread, not [0]: a letter outside the basic plane is two code units.
  const [first = ""] = [...name.normalize("NFC").trim()];
  return first.toUpperCase();
}
