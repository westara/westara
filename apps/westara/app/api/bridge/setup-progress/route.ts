import { eq } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";

import { jsonApiError, mapApiError } from "@/lib/api/map-api-error";
import { resolveRequestId } from "@/lib/api/request-id-shared";
import { jsonOk, unauthorizedJson } from "@/lib/auth/api-response";
import { getApiUserId } from "@/lib/auth/session";
import {
  ACTIVATION_STEP_IDS,
  type ActivationFeatureAccess,
  buildActivationChecklist,
  DEFAULT_ACTIVATION_FEATURE_ACCESS,
  OPEN_BANKING_SETUP_LIVE,
} from "@/lib/captain/bridge/bridge-activation-checklist-shared";
import {
  applySetupChecklistAction,
  getSetupChecklistPrefs,
  recordSetupCoreComplete,
} from "@/lib/captain/bridge/setup-checklist-prefs";
import { DEFAULT_CAPTAIN_FOCUS } from "@/lib/captain/core/captain-focus-shared";
import { getFamilyWealthSetupSnapshot } from "@/lib/captain/core/family-wealth-onboarding";
import { getCaptainFocus } from "@/lib/captain/profile/user-settings";
import { withServiceDb } from "@/lib/db";
import { profiles, users } from "@/lib/db/auth-schema";
import { hasFeatureAccess } from "@/lib/entitlements/catalog-shared";
import { getEntitlementsForUser } from "@/lib/entitlements/resolve";
import { logger } from "@/lib/logger";
import { getGettingStartedChromeDays } from "@/lib/ops/platform-activation-settings";
import { OPS_FORCE_SETUP_STEP } from "@/lib/ops/tenant-onboarding-reopen-shared";

export const dynamic = "force-dynamic";

/**
 * Getting started progress for header chrome.
 * Includes Marketing Ops window so complete captains still see the beacon
 * for N days after first product entry + plan feature gates for setup locks.
 */
export async function GET() {
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson();

  try {
    const [setupSnapshot, focus, windowDays, anchors, entitlements, prefs] =
      await Promise.all([
        getFamilyWealthSetupSnapshot(userId),
        getCaptainFocus(userId).catch(() => DEFAULT_CAPTAIN_FOCUS),
        getGettingStartedChromeDays(),
        withServiceDb(async (db) => {
          const [row] = await db
            .select({
              onboardingCompletedAt: profiles.onboardingCompletedAt,
              onboardingLastStep: profiles.onboardingLastStep,
              profileCreatedAt: profiles.createdAt,
              emailVerified: users.emailVerified,
            })
            .from(users)
            .leftJoin(profiles, eq(profiles.id, users.id))
            .where(eq(users.id, userId))
            .limit(1);
          return row ?? null;
        }).catch(() => null),
        getEntitlementsForUser(userId).catch(() => null),
        getSetupChecklistPrefs(userId),
      ]);
    // A setup stamped complete keeps the Depot tick; the prefs hold the stamp.
    const snapshot = {
      ...setupSnapshot,
      setupCoreCompleted: prefs.coreCompletedAt != null,
    };

    // Prefer onboarding complete; else profile create / email verify as first entry.
    const anchorAt =
      anchors?.onboardingCompletedAt?.toISOString() ??
      anchors?.profileCreatedAt?.toISOString() ??
      (anchors?.emailVerified
        ? new Date(anchors.emailVerified).toISOString()
        : null);

    // Fail-closed commercial gates when entitlements cannot be resolved.
    const features: ActivationFeatureAccess = entitlements
      ? {
          household_invites: hasFeatureAccess(
            entitlements,
            "household_invites",
          ),
          bank_open_banking: hasFeatureAccess(
            entitlements,
            "bank_open_banking",
          ),
          openBankingLive: OPEN_BANKING_SETUP_LIVE,
          planId: entitlements.planId,
        }
      : DEFAULT_ACTIVATION_FEATURE_ACCESS;

    const forceSetup = anchors?.onboardingLastStep === OPS_FORCE_SETUP_STEP;
    const resolvedFocus = focus ?? DEFAULT_CAPTAIN_FOCUS;
    const coreDone = buildActivationChecklist({
      snapshot,
      focus: resolvedFocus,
      features,
    }).allResolved;
    // Every page asks for this. Stamp the finish once, not a write each time.
    let setup = prefs;
    if (coreDone && !prefs.coreCompletedAt) {
      await recordSetupCoreComplete(userId);
      setup = await getSetupChecklistPrefs(userId);
    }

    return NextResponse.json({
      snapshot,
      focus: resolvedFocus,
      features,
      forceSetup,
      chrome: {
        windowDays,
        anchorAt,
      },
      setup,
    });
  } catch (error) {
    logger.error("bridge.setup_progress_failed", {
      userId,
      message: error instanceof Error ? error.message : String(error),
    });
    return NextResponse.json(
      { error: "Could not load setup progress" },
      { status: 500 },
    );
  }
}

const postSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("dismiss") }),
  z.object({ action: z.literal("resume") }),
  z.object({ action: z.literal("completion-seen") }),
  z.object({ action: z.literal("card-seen") }),
  z.object({
    action: z.literal("cta"),
    stepId: z.enum([
      "setup-accounts",
      "fetch-activity",
      "plan-budget",
      "broker-holdings",
      "invite-family",
      "btc-watch",
    ]),
  }),
  z.object({
    action: z.enum(["skip", "unskip"]),
    stepId: z.enum(ACTIVATION_STEP_IDS),
  }),
  z.object({
    action: z.literal("adopt-skips"),
    stepIds: z
      .array(z.enum(ACTIVATION_STEP_IDS))
      .min(1)
      .max(ACTIVATION_STEP_IDS.length),
  }),
]);

/** Store Einrichten dismiss, finish, and which steps were opened or put off. */
export async function POST(request: Request) {
  const requestId = resolveRequestId(request);
  const userId = await getApiUserId();
  if (!userId) return unauthorizedJson(requestId);

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return jsonApiError(
      { error: "Invalid JSON", code: "VALIDATION_ERROR", requestId },
      400,
    );
  }
  const parsed = postSchema.safeParse(json);
  if (!parsed.success) {
    return jsonApiError(
      {
        error: "Invalid setup action",
        code: "VALIDATION_ERROR",
        requestId,
      },
      400,
    );
  }

  try {
    const setup = await applySetupChecklistAction(userId, parsed.data);
    return jsonOk({ setup }, requestId);
  } catch (error) {
    return mapApiError(error, {
      route: "bridge.setup_progress",
      userId,
      requestId,
      fallbackMessage: "Could not store setup progress",
    });
  }
}
