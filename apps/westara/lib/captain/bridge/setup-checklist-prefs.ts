import "server-only";

import { and, eq, isNull, sql } from "drizzle-orm";

import {
  ACTIVATION_STEP_IDS,
  type ActivationStepId,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import { withEnsuredUserSettingsWrite } from "@/lib/captain/profile/ensure-captain-profile";
import { withUserDb } from "@/lib/db";
import { userSettings } from "@/lib/db/auth-schema";

/** Step ids the Einrichten card can record as a clicked action. */
export const SETUP_CHECKLIST_CTA_STEP_IDS = [
  "setup-accounts",
  "fetch-activity",
  "plan-budget",
  "broker-holdings",
  "invite-family",
  "btc-watch",
] as const;

export type SetupChecklistCtaStepId =
  (typeof SETUP_CHECKLIST_CTA_STEP_IDS)[number];

export type SetupChecklistAction =
  | { action: "dismiss" }
  | { action: "resume" }
  | { action: "completion-seen" }
  | { action: "card-seen" }
  | { action: "cta"; stepId: SetupChecklistCtaStepId }
  /** „Später“, and taking it back. */
  | { action: "skip" | "unskip"; stepId: ActivationStepId }
  /** One browser's list from before skips were stored here. First one wins. */
  | { action: "adopt-skips"; stepIds: ActivationStepId[] };

/** Server prefs for the Übersicht Einrichten card. Booleans and ids only. */
export type SetupChecklistPrefs = {
  dismissed: boolean;
  completionSeen: boolean;
  cardSeen: boolean;
  reopenCount: number;
  ctaSteps: string[];
  coreCompletedAt: string | null;
  /** Steps put off with „Später“. Null until this captain stored any. */
  skippedSteps: ActivationStepId[] | null;
};

type PrefsRow = {
  setupDismissedAt: Date | null;
  setupCompletionSeenAt: Date | null;
  setupCoreCompletedAt: Date | null;
  setupCardSeenAt: Date | null;
  setupReopenCount: number;
  setupCtaSteps: string[] | null;
  setupSkippedSteps: string[] | null;
};

const EMPTY_PREFS: SetupChecklistPrefs = {
  dismissed: false,
  completionSeen: false,
  cardSeen: false,
  reopenCount: 0,
  ctaSteps: [],
  coreCompletedAt: null,
  skippedSteps: null,
};

/** Only known ids, each once. Null stays null: nothing was stored yet. */
function mapSkippedSteps(stored: string[] | null): ActivationStepId[] | null {
  if (!Array.isArray(stored)) return null;
  return ACTIVATION_STEP_IDS.filter((id) => stored.includes(id));
}

function mapPrefs(row: PrefsRow | undefined): SetupChecklistPrefs {
  if (!row) return EMPTY_PREFS;
  const ctaSteps = Array.isArray(row.setupCtaSteps)
    ? row.setupCtaSteps.filter((step) => typeof step === "string")
    : [];
  return {
    dismissed: row.setupDismissedAt != null,
    completionSeen: row.setupCompletionSeenAt != null,
    cardSeen: row.setupCardSeenAt != null,
    reopenCount: row.setupReopenCount ?? 0,
    ctaSteps,
    coreCompletedAt: row.setupCoreCompletedAt?.toISOString() ?? null,
    skippedSteps: mapSkippedSteps(row.setupSkippedSteps),
  };
}

const PREFS_COLUMNS = {
  setupDismissedAt: userSettings.setupDismissedAt,
  setupCompletionSeenAt: userSettings.setupCompletionSeenAt,
  setupCoreCompletedAt: userSettings.setupCoreCompletedAt,
  setupCardSeenAt: userSettings.setupCardSeenAt,
  setupReopenCount: userSettings.setupReopenCount,
  setupCtaSteps: userSettings.setupCtaSteps,
  setupSkippedSteps: userSettings.setupSkippedSteps,
};

export function isSetupChecklistCtaStepId(
  value: string,
): value is SetupChecklistCtaStepId {
  return (SETUP_CHECKLIST_CTA_STEP_IDS as readonly string[]).includes(value);
}

export async function getSetupChecklistPrefs(
  userId: string,
): Promise<SetupChecklistPrefs> {
  return withUserDb(userId, async (db) => {
    const [row] = await db
      .select(PREFS_COLUMNS)
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    return mapPrefs(row);
  });
}

/** First time every core step is done. Later calls leave the stamp. */
export async function recordSetupCoreComplete(userId: string): Promise<void> {
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    const [row] = await db
      .select({ at: userSettings.setupCoreCompletedAt })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    if (row?.at) return;
    await db
      .update(userSettings)
      .set({ setupCoreCompletedAt: new Date(), updatedAt: new Date() })
      .where(eq(userSettings.userId, userId));
  });
}

export async function applySetupChecklistAction(
  userId: string,
  action: SetupChecklistAction,
): Promise<SetupChecklistPrefs> {
  await withEnsuredUserSettingsWrite(userId, async (db) => {
    const now = new Date();
    // One statement each, so two devices never write over each other's list.
    if (action.action === "skip" || action.action === "unskip") {
      const stored = sql`COALESCE(${userSettings.setupSkippedSteps}, '[]'::jsonb)`;
      const without = sql`${stored} - ${action.stepId}::text`;
      await db
        .update(userSettings)
        .set({
          setupSkippedSteps:
            action.action === "unskip"
              ? without
              : sql`(${without}) || jsonb_build_array(${action.stepId}::text)`,
          updatedAt: now,
        })
        .where(eq(userSettings.userId, userId));
      return;
    }
    if (action.action === "adopt-skips") {
      await db
        .update(userSettings)
        .set({ setupSkippedSteps: action.stepIds, updatedAt: now })
        .where(
          and(
            eq(userSettings.userId, userId),
            isNull(userSettings.setupSkippedSteps),
          ),
        );
      return;
    }
    if (action.action === "dismiss") {
      await db
        .update(userSettings)
        .set({ setupDismissedAt: now, updatedAt: now })
        .where(eq(userSettings.userId, userId));
      return;
    }
    if (action.action === "resume") {
      const [row] = await db
        .select({ count: userSettings.setupReopenCount })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      await db
        .update(userSettings)
        .set({
          setupDismissedAt: null,
          setupReopenCount: (row?.count ?? 0) + 1,
          updatedAt: now,
        })
        .where(eq(userSettings.userId, userId));
      return;
    }
    if (action.action === "completion-seen") {
      const [row] = await db
        .select({ at: userSettings.setupCompletionSeenAt })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      if (row?.at) return;
      await db
        .update(userSettings)
        .set({ setupCompletionSeenAt: now, updatedAt: now })
        .where(eq(userSettings.userId, userId));
      return;
    }
    if (action.action === "card-seen") {
      const [row] = await db
        .select({ at: userSettings.setupCardSeenAt })
        .from(userSettings)
        .where(eq(userSettings.userId, userId))
        .limit(1);
      if (row?.at) return;
      await db
        .update(userSettings)
        .set({ setupCardSeenAt: now, updatedAt: now })
        .where(eq(userSettings.userId, userId));
      return;
    }
    const [row] = await db
      .select({ steps: userSettings.setupCtaSteps })
      .from(userSettings)
      .where(eq(userSettings.userId, userId))
      .limit(1);
    const current = Array.isArray(row?.steps) ? row.steps : [];
    if (current.includes(action.stepId)) return;
    await db
      .update(userSettings)
      .set({
        setupCtaSteps: [...current, action.stepId],
        updatedAt: now,
      })
      .where(eq(userSettings.userId, userId));
  });
  return getSetupChecklistPrefs(userId);
}
