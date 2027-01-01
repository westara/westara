/**
 * Pure HTTP error mapping for Bank AIS / account-aggregation routes.
 * No DB, no server-only — unit-test friendly.
 */

import { domainErrorCode } from "@/lib/api/domain-error-shared";
import {
  ACCOUNT_AGGREGATION_CONNECTS_PAUSED,
  ACCOUNT_AGGREGATION_NOT_CONFIGURED,
  ACCOUNT_AGGREGATION_SYNC_PAUSED,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";
import {
  BANK_AIS_HOST_MISMATCH,
  BankAisAlreadyLinkedError,
} from "@/lib/captain/bank-ais/bank-ais-shared";
import { EntitlementError } from "@/lib/entitlements/access";

export const BANK_AIS_AVAILABILITY_CODES = [
  "SYNC_PAUSED",
  "CONNECTS_PAUSED",
  "NOT_CONFIGURED",
  "VENDOR_AUTH",
  "VENDOR_PAYMENT_REQUIRED",
] as const;

export type BankAisAvailabilityCode =
  (typeof BANK_AIS_AVAILABILITY_CODES)[number];

export function isBankAisAvailabilityCode(
  code: string | null | undefined,
): code is BankAisAvailabilityCode {
  return (
    code === "SYNC_PAUSED" ||
    code === "CONNECTS_PAUSED" ||
    code === "NOT_CONFIGURED" ||
    code === "VENDOR_AUTH" ||
    code === "VENDOR_PAYMENT_REQUIRED"
  );
}

export function mapBankAisError(err: unknown): {
  status: number;
  body: Record<string, unknown>;
} {
  if (err instanceof EntitlementError) {
    return {
      status: 403,
      body: {
        error: err.message,
        code: err.code,
        feature: err.feature,
      },
    };
  }
  const message = err instanceof Error ? err.message : "Unknown error";
  if (domainErrorCode(err) === "ACCOUNT_REQUIRED") {
    return {
      status: 400,
      body: {
        error: "Link this bank to a Captain account first.",
        code: "ACCOUNT_REQUIRED",
      },
    };
  }
  if (message === ACCOUNT_AGGREGATION_NOT_CONFIGURED) {
    return {
      status: 503,
      body: {
        error: "Open Banking is not configured on this deployment.",
        code: "NOT_CONFIGURED",
      },
    };
  }
  if (message === ACCOUNT_AGGREGATION_CONNECTS_PAUSED) {
    return {
      status: 503,
      body: {
        error:
          "Connecting a bank is paused right now. File import stays available.",
        code: "CONNECTS_PAUSED",
      },
    };
  }
  if (message === ACCOUNT_AGGREGATION_SYNC_PAUSED) {
    return {
      status: 503,
      body: {
        error: "Bank sync is paused right now. Existing bookings stay.",
        code: "SYNC_PAUSED",
      },
    };
  }
  if (message === "CONNECTION_NOT_FOUND") {
    return { status: 404, body: { error: "Connection not found" } };
  }
  if (message === "DISCONNECT_PENDING") {
    return {
      status: 409,
      body: {
        error:
          "This bank connection is still being removed. Wait until access at the bank is gone.",
        code: "DISCONNECT_PENDING",
      },
    };
  }
  if (message === "DISCONNECT_UNDO_EXPIRED") {
    return {
      status: 409,
      body: {
        error: "The undo window has ended. Connect the bank again to resume.",
        code: "DISCONNECT_UNDO_EXPIRED",
      },
    };
  }
  if (message === "NOTHING_TO_WIPE") {
    return {
      status: 409,
      body: {
        error: "No Open Banking bookings to delete on these accounts.",
        code: "NOTHING_TO_WIPE",
      },
    };
  }
  if (message === "WIPE_STILL_CONNECTED") {
    return {
      status: 409,
      body: {
        error:
          "Remove the bank connection on Integrations before deleting imported Open Banking rows.",
        code: "WIPE_STILL_CONNECTED",
      },
    };
  }
  if (message === "WIPE_CONFIRM_MISMATCH") {
    return {
      status: 400,
      body: {
        error: "Type the bank name to confirm.",
        code: "WIPE_CONFIRM_MISMATCH",
      },
    };
  }
  if (
    message === "WIPE_RESTORE_EXPIRED" ||
    message === "WIPE_BATCH_NOT_FOUND"
  ) {
    return {
      status: 409,
      body: {
        error: "Those imported rows can no longer be restored.",
        code: "WIPE_RESTORE_EXPIRED",
      },
    };
  }
  if (message === "BANK_AIS_CONSENT_EXPIRED") {
    return {
      status: 409,
      body: {
        error: "Bank consent expired. Reconnect your bank to continue syncing.",
        code: "CONSENT_EXPIRED",
      },
    };
  }
  if (message === "BANK_AIS_EARLIER_UNSUPPORTED") {
    return {
      status: 400,
      body: {
        error: "Earlier bookings are only for a linked cash account.",
        code: "VALIDATION_ERROR",
      },
    };
  }
  if (message === "BANK_AIS_NOT_LINKED") {
    return {
      status: 409,
      body: {
        error: "Bank link is not complete yet. Finish consent and try again.",
        code: "NOT_LINKED",
      },
    };
  }
  if (message === "BANK_AIS_ACCOUNT_NOT_LINKED") {
    return {
      status: 409,
      body: {
        error: "Link this bank to a Westara account first.",
        code: "ACCOUNT_NOT_LINKED",
      },
    };
  }
  if (message === BANK_AIS_HOST_MISMATCH) {
    return {
      status: 409,
      body: {
        error:
          "This bank account is mapped onto a depot. Reassign it to a cash account to load Istwerte.",
        code: "HOST_MISMATCH",
      },
    };
  }
  if (
    message === "ACCOUNT_NOT_FOUND" ||
    domainErrorCode(err) === "ACCOUNT_NOT_FOUND"
  ) {
    return {
      status: 409,
      body: {
        error: "That Westara account cannot receive this bank fetch.",
        code: "ACCOUNT_NOT_FOUND",
      },
    };
  }
  if (message.startsWith("FINAPI_HTTP_5")) {
    return {
      status: 409,
      body: {
        error: "The bank did not return data. Try again or renew access.",
        code: "VENDOR_UNAVAILABLE",
      },
    };
  }
  if (
    message === "BANKSAPI_HTTP_401" ||
    message === "BANKSAPI_HTTP_403" ||
    message === "BANKSAPI_WEBFORM_FAILED"
  ) {
    return {
      status: 503,
      body: {
        error:
          "BANKSapi rejected the API credentials. Check the trial client id and secret in Ops.",
        code: "VENDOR_AUTH",
      },
    };
  }
  if (message === "BANKSAPI_HTTP_402") {
    return {
      status: 503,
      body: {
        error:
          "Bank sync is temporarily unavailable on our side. Your data is safe — import CSV or CAMT if you need transactions now.",
        code: "VENDOR_PAYMENT_REQUIRED",
      },
    };
  }
  if (message.startsWith("BANKSAPI_HTTP_5")) {
    return {
      status: 409,
      body: {
        error: "The bank did not return data. Try again or renew access.",
        code: "VENDOR_UNAVAILABLE",
      },
    };
  }
  if (message === "CAPTAIN_ACCOUNT_NOT_FOUND") {
    return {
      status: 404,
      body: { error: "Account not found", code: "ACCOUNT_NOT_FOUND" },
    };
  }
  if (message === "AIS_ACCOUNT_CURRENCY_MISMATCH") {
    return {
      status: 409,
      body: {
        error: "The account at the bank is in another currency.",
        code: "BANK_ACCOUNT_CURRENCY_MISMATCH",
      },
    };
  }
  if (message === "AIS_MERGE_SAME_ACCOUNT") {
    return {
      status: 400,
      body: {
        error: "Choose two different cash accounts to combine.",
        code: "MERGE_SAME_ACCOUNT",
      },
    };
  }
  if (message === "AIS_MERGE_IBAN_MISMATCH") {
    return {
      status: 409,
      body: {
        error: "These cash accounts are not the same IBAN.",
        code: "MERGE_IBAN_MISMATCH",
      },
    };
  }
  if (
    message === "AIS_MERGE_CURRENCY_MISMATCH" ||
    message === "ACCOUNT_MERGE_CURRENCY"
  ) {
    return {
      status: 409,
      body: {
        error: "These cash accounts use different currencies.",
        code: "MERGE_CURRENCY_MISMATCH",
      },
    };
  }
  if (
    message === "ACCOUNT_MERGE_KIND" ||
    message === "ACCOUNT_MERGE_PRODUCT" ||
    message === "ACCOUNT_MERGE_IBAN"
  ) {
    return {
      status: 409,
      body: {
        error: "These accounts cannot be combined.",
        code: "MERGE_REFUSED",
      },
    };
  }
  if (message === "ACCOUNT_MERGE_OWNER") {
    return {
      status: 403,
      body: {
        error: "These accounts belong to another person.",
        code: "MERGE_OWNER",
      },
    };
  }
  if (message === "ACCOUNT_MERGE_AMBIGUOUS") {
    return {
      status: 409,
      body: {
        error:
          "Some bookings need a choice before the accounts can be combined.",
        code: "MERGE_AMBIGUOUS",
      },
    };
  }
  if (message === "ACCOUNT_MERGE_MANY") {
    return {
      status: 409,
      body: {
        error: "Combine one account at a time.",
        code: "MERGE_MANY",
      },
    };
  }
  if (
    message === "ACCOUNT_MERGE_RESTORE_EXPIRED" ||
    message === "ACCOUNT_MERGE_ALREADY_RESTORED" ||
    message === "ACCOUNT_MERGE_NOT_FOUND"
  ) {
    return {
      status: 409,
      body: {
        error: "That merge can no longer be restored.",
        code: "MERGE_RESTORE_CLOSED",
      },
    };
  }
  if (
    err instanceof BankAisAlreadyLinkedError ||
    message === "SCOPE_ALREADY_LINKED"
  ) {
    const missingScopes =
      err instanceof BankAisAlreadyLinkedError ? [...err.missingScopes] : [];
    return {
      status: 409,
      body: {
        error:
          "That product type is already connected at this bank. Choose another type to add.",
        code: "SCOPE_ALREADY_LINKED",
        connectionId:
          err instanceof BankAisAlreadyLinkedError
            ? err.connectionId
            : undefined,
        missingScopes,
      },
    };
  }
  if (message === "FINAPI_BANK_CONNECTION_EXISTS") {
    return {
      status: 409,
      body: {
        error:
          "This bank login is already connected. Choose another product type to add.",
        code: "BANK_ALREADY_LINKED",
      },
    };
  }
  if (message === "FINAPI_RATE_LIMITED") {
    return {
      status: 429,
      body: {
        error: "The bank service is busy. Try again in a few minutes.",
        code: "RATE_LIMITED",
      },
    };
  }
  if (
    message === "BANK_AIS_ADD_SCOPE_NO_FORM" ||
    message === "FINAPI_WEBFORM_FAILED" ||
    message.startsWith("FINAPI_HTTP_4")
  ) {
    return {
      status: 409,
      body: {
        error:
          "The bank did not start that product type. Try another type or renew access first.",
        code: "VENDOR_REJECTED",
      },
    };
  }
  // Never echo exception text — status + write callers treat this as public.
  return {
    status: 500,
    body: {
      error:
        "Bank connection status is temporarily unavailable. Your data is safe — import CSV or CAMT if you need transactions now.",
      code: "STATUS_UNAVAILABLE",
    },
  };
}
