import { formatMessage } from "@/lib/i18n/message-format";

/** Localized “family” kickers used as page-shell eyebrows. */
const FAMILY_EYEBROW_LEADS = [
  "Family",
  "Familie",
  "Famille",
  "Familia",
  "Família",
  "Famiglia",
  "Gezin",
  "Rodzina",
  "Семья",
  "Οικογένεια",
] as const;

const EYEBROW_SEP = " · ";

/**
 * Swap a static Family/Familie page kicker for the captain’s live plan
 * label (Solo / Familie / Free, or Solo Trial). Leaves non-family eyebrows
 * untouched.
 */
export function applyPlanLabelToFamilyEyebrow(
  eyebrow: string,
  planLabel: string,
): string {
  const trimmed = eyebrow.trim();
  const label = planLabel.trim();
  if (!trimmed || !label) return trimmed;
  for (const lead of FAMILY_EYEBROW_LEADS) {
    if (trimmed === lead) return label;
    const prefix = `${lead}${EYEBROW_SEP}`;
    if (trimmed.startsWith(prefix)) {
      return `${label}${EYEBROW_SEP}${trimmed.slice(prefix.length)}`;
    }
  }
  return trimmed;
}

/**
 * Signup-trial page eyebrows: “Solo Trial” / “Solo-Test”.
 * `trialEyebrowTemplate` is `household.billing.trialEyebrow` (`{plan} Trial`).
 */
export function applyTrialToPlanEyebrow(
  planLabel: string,
  trialEyebrowTemplate: string,
  isTrial: boolean,
): string {
  const label = planLabel.trim();
  if (!label || !isTrial) return label;
  const template = trialEyebrowTemplate.trim();
  if (!template) return label;
  return formatMessage(template, { plan: label });
}
