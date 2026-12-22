import { z } from "zod";

/** Ops household control. German is the control name; English sits beside it. */
export const HOUSEHOLD_AI_AUTO_OPS_COPY = {
  de: {
    label: "Automatische KI aus (Widerspruch Art. 21)",
    reason: "Grund (Pflicht)",
    save: "Speichern",
    hint: "Automatische KI für diesen Haushalt aus. Westara fragen und Erklären bleiben an.",
  },
  en: {
    label: "Automatic AI off (Art. 21 objection)",
    reason: "Reason (required)",
    save: "Save",
    hint: "Turns off automatic AI for this household. Ask Westara and Explain stay available.",
  },
} as const;

export const householdAiAutoUpdateSchema = z
  .object({
    aiAutoDisabled: z.boolean(),
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export type HouseholdAiAutoState = {
  aiAutoDisabled: boolean;
  aiAutoDisabledAt: string | null;
  aiAutoDisabledBy: string | null;
  aiAutoDisabledReason: string | null;
};

export function householdAiAutoAuditMetadata(input: {
  previous: boolean;
  next: boolean;
  reason: string;
  previousReason: string | null;
}): Record<string, unknown> {
  return {
    previousAiAutoDisabled: input.previous,
    aiAutoDisabled: input.next,
    reason: input.reason,
    previousReason: input.previousReason,
  };
}
