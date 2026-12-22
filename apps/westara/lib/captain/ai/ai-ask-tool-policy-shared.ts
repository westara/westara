/** Ask Westara tool-refusal lines for system prompts (machine codes, locale-aware replies). */

import {
  AI_TOOL_CANT_SEE,
  AI_TOOL_NOT_IMPLEMENTED,
} from "@/lib/captain/ai/ai-tools-shared";
import type { CaptainLocale } from "@/lib/i18n/config";

export const AI_READ_TOOL_REFUSAL_CODES = [
  AI_TOOL_CANT_SEE,
  AI_TOOL_NOT_IMPLEMENTED,
  "invalid_input",
] as const;

export type AiReadToolRefusalCode = (typeof AI_READ_TOOL_REFUSAL_CODES)[number];

/** i18n key when the UI must show a tool refusal (namespace `aiReadTools`). */
export const AI_READ_TOOL_NOT_VISIBLE_I18N_KEY = "notVisibleYet";

export function askToolOutsideCatalogLine(locale: CaptainLocale): string {
  if (locale === "de") {
    return "Liegt ein Teil der Frage außerhalb der Werkzeuge, antworte mit allem, was du aus Werkzeugen und Kontext siehst. Nenne nur kurz auf Deutsch, was fehlt — nicht die ganze Antwort verweigern. Keine Codes oder Werkzeugnamen.";
  }
  return "If part of the question is outside these tools, answer with everything you can see from tools and context. Name only briefly — in the captain's app language — what is missing; do not refuse the whole answer. Do not quote codes or tool names.";
}

export function askToolRefusalLine(locale: CaptainLocale): string {
  const codes = AI_READ_TOOL_REFUSAL_CODES.join(", ");
  if (locale === "de") {
    return `Gibt ein Werkzeug ok:false mit code ${codes} zurück, nutze andere Werkzeuge und sichtbaren Kontext. Sage nur kurz auf Deutsch, welcher Teil in den Büchern noch fehlt — als letzter Ausweg, nicht als ganze Antwort. Keine Codes oder Werkzeugnamen zitieren.`;
  }
  return `When a tool returns ok:false with code ${codes}, use other tools and visible context. Say only briefly — in the captain's app language — which part is missing in the books — as a last resort, not the whole answer. Do not quote codes or tool names.`;
}

export function askNoWebLine(locale: CaptainLocale): string {
  if (locale === "de") {
    return "Suche nicht im Web. Fehlen Markt- oder Nachrichtenfelder, antworte mit Buchdaten und nenne kurz, was du nicht siehst.";
  }
  return "Do not search the web. If a market or news field is missing, answer from the books and say briefly what you cannot see.";
}
