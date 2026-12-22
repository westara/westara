import type { ChangelogLabel } from "@captain/marketing-shared/changelog-shared";

/** Stored comment after trim. Matches the votes CHECK. */
export const WHATS_NEW_COMMENT_MAX = 500;

export const WHATS_NEW_VOTE_VALUES = ["up", "down"] as const;

export type WhatsNewVoteValue = (typeof WHATS_NEW_VOTE_VALUES)[number];

export type WhatsNewSavedVote = {
  value: WhatsNewVoteValue;
  comment: string | null;
};

/** One public changelog bullet, already localized. */
export type WhatsNewUpdateModel = {
  id: string;
  groupId: string;
  groupLabel: string;
  text: string;
  plans: ChangelogLabel[];
  saved: WhatsNewSavedVote | null;
};

/**
 * One LIVE release, rendered from `readChangelogEntries`.
 * Chrome strings stay in i18n. These fields are the public entry.
 */
export type WhatsNewSheetModel = {
  releaseId: string;
  date: string;
  dateLabel: string;
  headline: string;
  summary: string;
  areas: ChangelogLabel[];
  plans: ChangelogLabel[];
  updates: WhatsNewUpdateModel[];
  /** Optional reader note under the bullets. Omitted when the release has none. */
  footnote?: string;
};
