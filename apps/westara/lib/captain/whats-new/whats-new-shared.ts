import {
  CHANGELOG_GROUP_IDS,
  type ChangelogView,
  getPublicChangelogSource,
  readChangelogEntries,
} from "@captain/marketing-shared/changelog-shared";
import { z } from "zod";

import {
  WHATS_NEW_COMMENT_MAX,
  WHATS_NEW_VOTE_VALUES,
  type WhatsNewSheetModel,
  type WhatsNewUpdateModel,
  type WhatsNewVoteValue,
} from "@/lib/captain/whats-new/whats-new-sheet-shared";

/**
 * What's new selection.
 *
 * The public changelog file is the only source. An entry is LIVE when
 * `status` is missing (every shipped public entry) or `live`. `coming` and
 * any other status are dropped, so a COMING row never reaches the sheet.
 *
 * Only the newest LIVE release is offered. Dismissing it does not surface
 * older releases. A captain sees that release only when `profiles.created_at`
 * is strictly before 00:00:00.000Z on the release date. An account created
 * on or after that UTC day signed up with the release already shipped, and
 * the sheet stays closed.
 *
 * Update ids are `${groupId}:${index}` in public group order. They do not
 * depend on locale. A second vote for the same user, release, and update
 * is the same id, so the unique index updates one row.
 */

export const WHATS_NEW_RELEASE_ID_SOURCE = "^[a-z0-9][a-z0-9-]{0,127}$";

export const WHATS_NEW_UPDATE_ID_SOURCE = `^(${CHANGELOG_GROUP_IDS.join("|")}):[0-9]{1,4}$`;

const RELEASE_ID_PATTERN = new RegExp(WHATS_NEW_RELEASE_ID_SOURCE);
const UPDATE_ID_PATTERN = new RegExp(WHATS_NEW_UPDATE_ID_SOURCE);

const voteShape = z.object({
  releaseId: z.string().trim().regex(RELEASE_ID_PATTERN),
  updateId: z.string().trim().regex(UPDATE_ID_PATTERN),
  value: z.enum(WHATS_NEW_VOTE_VALUES),
  comment: z.union([z.string().max(2_000), z.null()]).optional(),
});

const dismissShape = z.object({
  releaseId: z.string().trim().regex(RELEASE_ID_PATTERN),
});

export type WhatsNewVoteInput = {
  releaseId: string;
  updateId: string;
  value: WhatsNewVoteValue;
  comment: string | null;
};

export function isLiveChangelogEntry(entry: unknown): boolean {
  if (!entry || typeof entry !== "object") return false;
  const status = (entry as { status?: unknown }).status;
  if (status == null) return true;
  if (typeof status !== "string") return false;
  return status.trim().toLowerCase() === "live";
}

export function liveChangelogSource(source: unknown): { entries: unknown[] } {
  const entries =
    source &&
    typeof source === "object" &&
    Array.isArray((source as { entries?: unknown }).entries)
      ? (source as { entries: unknown[] }).entries
      : [];
  return { entries: entries.filter(isLiveChangelogEntry) };
}

/** True when the account existed before the release's UTC calendar day. */
export function userSignedUpBeforeReleaseDay(
  userCreatedAt: Date,
  releaseDate: string,
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(releaseDate)) return false;
  const releaseStart = Date.parse(`${releaseDate}T00:00:00.000Z`);
  const created = userCreatedAt.getTime();
  if (!Number.isFinite(releaseStart) || !Number.isFinite(created)) {
    return false;
  }
  return created < releaseStart;
}

export function whatsNewUpdateId(groupId: string, index: number): string {
  return `${groupId}:${index}`;
}

export function listWhatsNewUpdates(
  release: ChangelogView,
): WhatsNewUpdateModel[] {
  const updates: WhatsNewUpdateModel[] = [];
  for (const group of release.groups) {
    group.items.forEach((item, index) => {
      updates.push({
        id: whatsNewUpdateId(group.id, index),
        groupId: group.id,
        groupLabel: group.label,
        text: item.text,
        plans: item.plans ?? [],
        saved: null,
      });
    });
  }
  return updates;
}

function toSheetModel(release: ChangelogView): WhatsNewSheetModel {
  return {
    releaseId: release.id,
    date: release.date,
    dateLabel: release.dateLabel,
    headline: release.headline,
    summary: release.summary,
    areas: release.areas,
    plans: release.plans,
    updates: listWhatsNewUpdates(release),
    ...(release.footnote ? { footnote: release.footnote } : {}),
  };
}

export function selectWhatsNewRelease(input: {
  source: unknown;
  locale: string;
  userCreatedAt: Date;
  dismissedReleaseIds: readonly string[];
}): WhatsNewSheetModel | null {
  const views = readChangelogEntries(
    liveChangelogSource(input.source),
    input.locale,
  );
  const newest = views[0];
  if (!newest) return null;
  if (input.dismissedReleaseIds.includes(newest.id)) return null;
  if (!userSignedUpBeforeReleaseDay(input.userCreatedAt, newest.date)) {
    return null;
  }
  return toSheetModel(newest);
}

export function selectCurrentWhatsNewRelease(
  locale: string,
  userCreatedAt: Date,
  dismissedReleaseIds: readonly string[],
): WhatsNewSheetModel | null {
  return selectWhatsNewRelease({
    source: getPublicChangelogSource(),
    locale,
    userCreatedAt,
    dismissedReleaseIds,
  });
}

function liveRelease(source: unknown, releaseId: string): ChangelogView | null {
  const views = readChangelogEntries(liveChangelogSource(source), "en");
  return views.find((entry) => entry.id === releaseId) ?? null;
}

function normalizeComment(
  value: string | null | undefined,
): string | null | "invalid" {
  if (value == null) return null;
  const trimmed = value.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.length > WHATS_NEW_COMMENT_MAX) return "invalid";
  return trimmed;
}

export function validateWhatsNewVote(
  source: unknown,
  input: unknown,
): { ok: true; vote: WhatsNewVoteInput } | { ok: false } {
  const parsed = voteShape.safeParse(input);
  if (!parsed.success) return { ok: false };
  const comment = normalizeComment(parsed.data.comment);
  if (comment === "invalid") return { ok: false };
  const release = liveRelease(source, parsed.data.releaseId);
  if (!release) return { ok: false };
  const update = listWhatsNewUpdates(release).find(
    (item) => item.id === parsed.data.updateId,
  );
  if (!update) return { ok: false };
  return {
    ok: true,
    vote: {
      releaseId: parsed.data.releaseId,
      updateId: parsed.data.updateId,
      value: parsed.data.value,
      comment,
    },
  };
}

export function validateWhatsNewDismiss(
  source: unknown,
  input: unknown,
): { ok: true; releaseId: string } | { ok: false } {
  const parsed = dismissShape.safeParse(input);
  if (!parsed.success) return { ok: false };
  if (!liveRelease(source, parsed.data.releaseId)) return { ok: false };
  return { ok: true, releaseId: parsed.data.releaseId };
}
