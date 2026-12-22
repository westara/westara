import { describe, expect, it } from "vitest";

import {
  aggregationCallbackQuerySchema,
  aggregationCountrySchema,
  aggregationVendorCallbackBodySchema,
  aggregationVendorCallbackOutcome,
  bankAisMapBodySchema,
  startAggregationSessionSchema,
  startAggregationUpdateSchema,
  vendorCallbackStatusFromPayload,
  vendorSessionIdFromCallback,
} from "@/lib/captain/account-aggregation/account-aggregation-schemas-shared";
import {
  aggregationStatusToStored,
  isAggregationConsentEvent,
} from "@/lib/captain/account-aggregation/account-aggregation-shared";

describe("aggregation schemas", () => {
  it("normalizes a 2-letter country", () => {
    expect(aggregationCountrySchema.parse("de")).toBe("DE");
    expect(() => aggregationCountrySchema.parse("deu")).toThrow();
  });

  it("requires accountId only when mapping as link", () => {
    expect(() =>
      bankAisMapBodySchema.parse({
        items: [
          {
            connectionId: "11111111-1111-4111-8111-111111111111",
            action: "link",
          },
        ],
      }),
    ).toThrow();
    expect(
      bankAisMapBodySchema.parse({
        items: [
          {
            connectionId: "11111111-1111-4111-8111-111111111111",
            action: "skip",
          },
        ],
      }).items[0]?.action,
    ).toBe("skip");
  });

  it("accepts a strict start-session body", () => {
    const parsed = startAggregationSessionSchema.parse({
      institutionId: "DE_DEMO_BANK",
      country: "de",
      accountId: "11111111-1111-4111-8111-111111111111",
      scope: "depot",
      provider: "banksapi",
    });
    expect(parsed.country).toBe("DE");
    expect(parsed.scope).toBe("depot");
    expect(parsed.provider).toBe("banksapi");
    expect(
      startAggregationSessionSchema.parse({
        institutionId: "DE_DEMO_BANK",
        scope: "card",
        forceFreshImport: true,
      }).forceFreshImport,
    ).toBe(true);
    expect(() =>
      startAggregationSessionSchema.parse({ institutionId: "x", extra: true }),
    ).toThrow();
    expect(
      startAggregationUpdateSchema.parse({
        returnTo: "accounts",
        scope: "cash",
      }).scope,
    ).toBe("cash");
    expect(startAggregationUpdateSchema.parse({ scope: "card" }).scope).toBe(
      "card",
    );
    expect(
      startAggregationUpdateSchema.parse({ returnTo: "accounts" }).scope,
    ).toBeUndefined();
    expect(
      aggregationCallbackQuerySchema.parse({
        ref: "captain.11111111-1111-4111-8111-111111111111.accounts",
        baReentry: "ACCOUNT_CREATED",
      }).baReentry,
    ).toBe("ACCOUNT_CREATED");
  });

  it("accepts callback query without leaking extra keys", () => {
    const parsed = aggregationCallbackQuerySchema.parse({
      ref: "abc",
      error: "access_denied",
    });
    expect(parsed.ref).toBe("abc");
  });

  it("reads AIS import and update-connection callbacks", () => {
    const imported = aggregationVendorCallbackBodySchema.parse({
      webFormId: "31c508d8-51da-11eb-ae93-0242ac130002",
      status: "COMPLETED",
      extra: true,
    });
    expect(vendorSessionIdFromCallback(imported)).toBe(
      "31c508d8-51da-11eb-ae93-0242ac130002",
    );
    expect(vendorCallbackStatusFromPayload(imported)).toBe("COMPLETED");

    const updated = aggregationVendorCallbackBodySchema.parse({
      taskId: "task-1",
      status: "COMPLETED",
      webForm: {
        id: "946db09e-5bfc-11eb-ae93-0242ac130002",
        status: "ABORTED",
      },
    });
    expect(vendorSessionIdFromCallback(updated)).toBe(
      "946db09e-5bfc-11eb-ae93-0242ac130002",
    );
    expect(vendorCallbackStatusFromPayload(updated)).toBe("ABORTED");
  });

  it("maps vendor callback status to an outcome", () => {
    expect(aggregationVendorCallbackOutcome("COMPLETED")).toBe("complete");
    expect(aggregationVendorCallbackOutcome(null)).toBe("ignore");
    expect(aggregationVendorCallbackOutcome("")).toBe("ignore");
    expect(aggregationVendorCallbackOutcome("ABORTED")).toBe("failed");
    expect(aggregationVendorCallbackOutcome("EXPIRED")).toBe("failed");
    expect(aggregationVendorCallbackOutcome("COMPLETED_WITH_ERROR")).toBe(
      "failed",
    );
    expect(aggregationVendorCallbackOutcome("WEB_FORM_REQUIRED")).toBe(
      "ignore",
    );
  });
});

describe("aggregation status + consent", () => {
  it("stores active and reauth as linked", () => {
    expect(aggregationStatusToStored("active")).toBe("linked");
    expect(aggregationStatusToStored("needs_reauth")).toBe("linked");
    expect(aggregationStatusToStored("error")).toBe("error");
    expect(isAggregationConsentEvent("linked")).toBe(true);
    expect(isAggregationConsentEvent("add_scope_fresh_import")).toBe(true);
    expect(isAggregationConsentEvent("hacked")).toBe(false);
  });
});
