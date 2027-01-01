import type {
  HelpFaqItem,
  HelpFaqSection,
} from "@/lib/captain/core/help-shared";

/** The few guides Help home offers before the topic map. Keep it at five. */
export const HELP_STARTER_GUIDE_IDS = [
  "household-bank-import",
  "data-broker-import",
  "household-share",
  "security-encryption",
  "start-install",
] as const;

/** Starter guides in list order. A guide this deployment hides is left out. */
export function pickHelpStarterGuides(
  sections: readonly HelpFaqSection[],
): HelpFaqItem[] {
  const byId = new Map(
    sections.flatMap((section) =>
      section.items.map((item) => [item.id, item] as const),
    ),
  );
  return HELP_STARTER_GUIDE_IDS.flatMap((id) => byId.get(id) ?? []);
}
