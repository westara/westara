import "server-only";

import {
  type CancellationNotice,
  settleStripeCancellation,
} from "@/lib/billing/contract-cancellation";
import {
  claimCancellationConfirmToken,
  findCancellationOwners,
  loadContractCancellation,
  peekCancellationConfirmToken,
  releaseCancellationConfirmToken,
  type StoredCancellation,
  saveCancellationStripeResult,
} from "@/lib/billing/contract-cancellation-db";
import { cancellationAccountRecordedNotice } from "@/lib/billing/contract-cancellation-notice-shared";
import {
  buildCancellationMessage,
  cancellationStatusFor,
  type PreparedCancellation,
} from "@/lib/billing/contract-cancellation-shared";
import {
  cancellationConfirmSecret,
  parseCancellationConfirmToken,
} from "@/lib/billing/contract-cancellation-token";
import { logger } from "@/lib/logger";

export type ConfirmCancellationResult =
  | {
      outcome: "confirmed";
      cancellationId: string;
      accountNotice: CancellationNotice | null;
    }
  | { outcome: "already" | "invalid" };

function preparedFrom(row: StoredCancellation): PreparedCancellation {
  return {
    kind: row.kind,
    reason: row.reason,
    name: row.accountName,
    accountEmail: row.accountEmail,
    confirmationEmail: row.confirmationEmail,
    plan: row.plan,
    timing: row.timing,
    requestedEndOn: row.requestedEndOn,
    locale: row.locale,
  };
}

/** Page peek. Does not consume the token and does not call Stripe. */
export async function inspectCancellationConfirmToken(
  token: string,
  now = new Date(),
): Promise<"pending" | "already" | "invalid"> {
  const parsed = parseCancellationConfirmToken(
    token,
    now,
    cancellationConfirmSecret(),
  );
  if (!parsed) return "invalid";
  return peekCancellationConfirmToken(parsed.tokenHash, now);
}

/**
 * Account-owner confirm. The first successful claim is the only Stripe call.
 */
export async function confirmCancellationByToken(input: {
  token: string;
  now?: Date;
}): Promise<ConfirmCancellationResult> {
  const now = input.now ?? new Date();
  const parsed = parseCancellationConfirmToken(
    input.token,
    now,
    cancellationConfirmSecret(),
  );
  if (!parsed) return { outcome: "invalid" };

  const claimed = await claimCancellationConfirmToken(parsed.tokenHash, now);
  if (!claimed || claimed.cancellationId !== parsed.cancellationId) {
    const peek = await peekCancellationConfirmToken(parsed.tokenHash, now);
    return { outcome: peek === "already" ? "already" : "invalid" };
  }

  const row = await loadContractCancellation(claimed.cancellationId);
  if (!row) return { outcome: "invalid" };
  const prepared = preparedFrom(row);
  const matches = await findCancellationOwners(row.accountEmail);
  const match = matches.length === 1 ? matches[0] : null;
  const ownerMatches =
    match != null &&
    row.userId != null &&
    match.userId === row.userId &&
    row.stripeSubscriptionId != null &&
    (match.stripeSubscriptionId === row.stripeSubscriptionId ||
      match.stripeSubscriptionIdSandbox === row.stripeSubscriptionId);
  if (!ownerMatches || !match) return { outcome: "invalid" };
  const scheduled = await settleStripeCancellation({ prepared, matches, now });
  if (!scheduled.applied) {
    await releaseCancellationConfirmToken(parsed.tokenHash);
    return { outcome: "invalid" };
  }
  const status = cancellationStatusFor({
    kind: prepared.kind,
    stripePlanned: scheduled.applied,
  });
  await saveCancellationStripeResult({
    id: row.id,
    status,
    contractEndAt: scheduled.endAt,
    endDateKnown: scheduled.endAt != null,
    stripeSubscriptionId:
      scheduled.applied && match
        ? match.stripeSubscriptionId?.trim() ||
          match.stripeSubscriptionIdSandbox?.trim() ||
          null
        : null,
  });

  const accountTo = match?.accountEmail || row.accountEmail;
  const detailed = buildCancellationMessage({
    locale: row.locale,
    receivedAt: now,
    plan: row.plan,
    kind: row.kind,
    endAt: scheduled.endAt,
    refund: scheduled.refund,
  });
  const recorded = cancellationAccountRecordedNotice(row.locale);
  logger.info("billing.cancellation.confirmed", {
    id: row.id,
    status,
    applied: scheduled.applied,
  });
  return {
    outcome: "confirmed",
    cancellationId: row.id,
    accountNotice: {
      to: accountTo,
      subject: scheduled.applied ? detailed.subject : recorded.subject,
      text: scheduled.applied ? detailed.text : recorded.text,
    },
  };
}
