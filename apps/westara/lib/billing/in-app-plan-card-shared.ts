/**
 * In-app plan card copy shaping. Marketing /plans keeps its own lines.
 * Live bank sync (including a Coming chip) and broker brand names
 * do not appear on these cards.
 */

const HIDDEN_CARD_LINE =
  /open banking|live[\s-]*bank|bank[\s-]*sync|bankabruf|bankenabruf|eToro|sincroniz\p{L}*\s+banc|synchro\p{L}*\s+banc|синхрониз\p{L}*\s+банк|ζωνταν\p{L}*\s+συγχρον/iu;

export function stripInAppPlanSentence(
  text: string | null | undefined,
): string | null {
  const raw = text?.trim() ?? "";
  if (!raw) return null;
  const kept = raw
    .split(/(?<=[.!?])\s+/)
    .map((sentence) => sentence.trim())
    .filter((sentence) => sentence && !HIDDEN_CARD_LINE.test(sentence));
  const joined = kept.join(" ").trim();
  return joined || null;
}

/** In-app Solo eyebrow only. Family and Free keep the marketing badge. */
export function inAppPlanBadge(input: {
  planId: string;
  marketingBadge: string | null | undefined;
  soloEyebrow: string;
}): string | null {
  if (input.planId === "saas_pro") {
    const eyebrow = input.soloEyebrow.trim();
    return eyebrow || null;
  }
  const badge = input.marketingBadge?.trim() ?? "";
  return badge || null;
}

export type InAppPlanFaceCopy = {
  freeJob: string;
  freeDescription: string;
  soloDescription: string;
  familyDescription: string;
  /** Muted line on Solo. Family already includes it, so it is not repeated there. */
  bankLimited: string;
  free: readonly string[];
  solo: readonly string[];
  family: readonly string[];
};

export type InAppPlanFace = {
  /** Null keeps the marketing job line. */
  jobTitle: string | null;
  description: string;
  includes: string[];
  /** Quiet non-check. Null when this plan has nothing limited to add. */
  limited: string | null;
};

function cleanValueLines(lines: readonly string[]): string[] {
  return lines.map((line) => line.trim()).filter(Boolean);
}

/**
 * In-app checks are the step up from the cheaper plan.
 * Free lists what that plan actually is. Solo lists AI, reports, and the
 * investment cap — not "everything in Free", and not broker CSV (every plan).
 * Family lists people, the shared morning, and the higher caps — not Solo's
 * AI again. Read-only bank stays a limited line on Solo only.
 */
export function inAppPlanFace(
  planId: string,
  copy: InAppPlanFaceCopy,
): InAppPlanFace {
  if (planId === "saas_pro") {
    return {
      jobTitle: null,
      description: copy.soloDescription,
      includes: cleanValueLines(copy.solo),
      limited: copy.bankLimited.trim() || null,
    };
  }
  if (planId === "saas_family") {
    return {
      jobTitle: null,
      description: copy.familyDescription,
      includes: cleanValueLines(copy.family),
      limited: null,
    };
  }
  return {
    jobTitle: copy.freeJob.trim() || null,
    description: copy.freeDescription,
    includes: cleanValueLines(copy.free),
    limited: null,
  };
}
