import "server-only";

import {
  LEGAL_OPERATOR_CACHE_TAG,
  LEGAL_OPERATOR_REVALIDATE_HOOK_PATH,
} from "@captain/marketing-shared";
import { dangerouslyDeleteByTag } from "@vercel/functions";
import { logger } from "@/lib/logger";
import { resolveLegalMarketingOrigin } from "@/lib/ops/legal-posture";

const PURGE_TIMEOUT_MS = 5_000;

export type LegalOperatorPurgeStep = "ok" | "skipped" | "failed";

export type LegalOperatorPurgeResult = {
  marketing: LegalOperatorPurgeStep;
  cdn: LegalOperatorPurgeStep;
};

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  return fetch(url, {
    ...init,
    cache: "no-store",
    signal: AbortSignal.timeout(PURGE_TIMEOUT_MS),
  });
}

/** Marketing data cache: authenticated hook that calls `revalidateTag`. */
async function revalidateMarketing(): Promise<LegalOperatorPurgeStep> {
  const secret = process.env.LEGAL_OPERATOR_HOOK_SECRET?.trim();
  const origin = resolveLegalMarketingOrigin();
  if (!secret || !origin) {
    logger.warn("legal_operator.purge.marketing_skipped", {
      hasSecret: Boolean(secret),
      hasOrigin: Boolean(origin),
    });
    return "skipped";
  }
  try {
    const res = await timedFetch(
      `${origin.replace(/\/$/, "")}${LEGAL_OPERATOR_REVALIDATE_HOOK_PATH}`,
      { method: "POST", headers: { Authorization: `Bearer ${secret}` } },
    );
    if (!res.ok) {
      logger.warn("legal_operator.purge.marketing_failed", {
        status: res.status,
      });
      return "failed";
    }
    return "ok";
  } catch (error) {
    logger.warn("legal_operator.purge.marketing_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }
}

/**
 * Vercel CDN: delete (not invalidate) every entry carrying the
 * `legal-operator` `Vercel-Cache-Tag`, so the next request waits for the
 * origin and marketing's refetch cannot re-cache a stale copy. Runs inside
 * this Vercel project, no token. Outside Vercel it may throw: logged only.
 */
async function purgeCdn(): Promise<LegalOperatorPurgeStep> {
  try {
    await dangerouslyDeleteByTag(LEGAL_OPERATOR_CACHE_TAG);
    return "ok";
  } catch (error) {
    logger.warn("legal_operator.purge.cdn_failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return "failed";
  }
}

/**
 * Best-effort, never throws: the Ops save has already committed. Order is
 * CDN first, so marketing's refetch after the tag expires can't re-read the
 * old CDN copy.
 */
export async function purgeLegalOperatorCaches(): Promise<LegalOperatorPurgeResult> {
  try {
    const cdn = await purgeCdn();
    const marketing = await revalidateMarketing();
    return { cdn, marketing };
  } catch (error) {
    logger.warn("legal_operator.purge.failed", {
      error: error instanceof Error ? error.message : String(error),
    });
    return { cdn: "failed", marketing: "failed" };
  }
}
