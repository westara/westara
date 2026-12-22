import { describe, expect, it } from "vitest";

import {
  appendCaptainErrorReference,
  buildCaptainErrorToastDescription,
  extractCaptainErrorMeta,
} from "@/lib/api/captain-error-toast-shared";
import { CaptainFetchError } from "@/lib/api/captain-fetch-shared";

const formatRef = (id: string) => `Reference ${id}`;

describe("captain-error-toast-shared", () => {
  it("extracts request id from CaptainFetchError", () => {
    const err = new CaptainFetchError("Could not save", {
      status: 500,
      requestId: "abc12345xyz",
      code: "INTERNAL",
    });
    const meta = extractCaptainErrorMeta(err);
    expect(meta.isServerError).toBe(true);
    expect(meta.requestId).toBe("abc12345xyz");
    expect(meta.message).toBe("Could not save");
  });

  it("does not treat 400 as server error", () => {
    const err = new CaptainFetchError("Invalid amount", {
      status: 400,
      requestId: "client_err_1",
      code: "INVALID_AMOUNT",
    });
    const meta = extractCaptainErrorMeta(err);
    expect(meta.isServerError).toBe(false);
    expect(
      appendCaptainErrorReference(
        meta.message,
        meta.requestId,
        meta.isServerError,
        formatRef,
      ),
    ).toBe("Invalid amount");
  });

  it("appends reference for 5xx", () => {
    const err = new CaptainFetchError("Could not rebuild holdings", {
      status: 500,
      requestId: "req_deadbeef",
    });
    expect(buildCaptainErrorToastDescription(err, { formatRef })).toBe(
      "Could not rebuild holdings · Reference req_deadbeef",
    );
  });

  it("uses network message for TypeError", () => {
    const err = new TypeError("Failed to fetch");
    expect(
      buildCaptainErrorToastDescription(err, {
        networkMessage: "Check your connection and try again.",
        formatRef,
      }),
    ).toBe("Check your connection and try again.");
  });

  it("reads requestId from duck-typed status errors", () => {
    const err = Object.assign(new Error("Could not delete"), {
      status: 503,
      requestId: "svc_down_9",
    });
    expect(buildCaptainErrorToastDescription(err, { formatRef })).toBe(
      "Could not delete · Reference svc_down_9",
    );
  });

  it("uses a plain string error as the toast message", () => {
    expect(
      extractCaptainErrorMeta("BANK_AIS_NOT_LINKED", "fallback").message,
    ).toBe("BANK_AIS_NOT_LINKED");
  });

  it("does not surface raw Failed query SQL in the toast", () => {
    expect(
      extractCaptainErrorMeta(
        'Failed query: update "budget_rules" set "last_applied_at" = $1',
        "fallback",
      ).message,
    ).toBe("fallback");
  });

  it("does not append a support ref for catalogued 503 availability", () => {
    const err = new CaptainFetchError(
      "Bank sync is paused right now. Existing bookings stay.",
      {
        status: 503,
        requestId: "req_pause_1",
        code: "SYNC_PAUSED",
      },
    );
    const meta = extractCaptainErrorMeta(err);
    expect(meta.isServerError).toBe(false);
    expect(buildCaptainErrorToastDescription(err, { formatRef })).toBe(
      "Bank sync is paused right now. Existing bookings stay.",
    );
    expect(
      buildCaptainErrorToastDescription(err, {
        formatRef,
        localizeMessage: () =>
          "Der Bankabgleich ist gerade pausiert. Vorhandene Buchungen bleiben.",
      }),
    ).toBe(
      "Der Bankabgleich ist gerade pausiert. Vorhandene Buchungen bleiben.",
    );
  });
});
