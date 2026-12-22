import { describe, expect, it } from "vitest";

import {
  EMAIL_LANES,
  emailFromHost,
  emailFromLocalPart,
  isLegacyApexTransactionalFrom,
  isMarketingFromAddress,
  isNoreplyFromAddress,
  isTargetMailTransactionalFrom,
  isTransactionalBounceFrom,
  isTransactionalFromAddress,
  isValidBrevoApiKey,
} from "./email-lanes-shared";

describe("EMAIL_LANES", () => {
  it("names the three domains", () => {
    expect(EMAIL_LANES.human.domain).toBe("westara.io");
    expect(EMAIL_LANES.transactional.domain).toBe("mail.westara.io");
    expect(EMAIL_LANES.marketing.domain).toBe("news.westara.io");
    expect(EMAIL_LANES.marketing.provider).toBe("resend");
    expect(EMAIL_LANES.transactional.provider).toBe("resend");
    expect(EMAIL_LANES.transactional.fromExample).toContain(
      "notifications@mail.westara.io",
    );
    expect(EMAIL_LANES.transactional.fromExample).not.toMatch(/no-?reply/i);
  });
});

describe("emailFromHost", () => {
  it("reads the host from angle-addr and bare forms", () => {
    expect(emailFromHost("Westara <noreply@mail.westara.io>")).toBe(
      "mail.westara.io",
    );
    expect(emailFromHost("noreply@westara.io")).toBe("westara.io");
  });

  it("returns null when unset or missing @", () => {
    expect(emailFromHost(undefined)).toBeNull();
    expect(emailFromHost("not-an-email")).toBeNull();
  });
});

describe("emailFromLocalPart + isNoreplyFromAddress", () => {
  it("reads the local-part from angle-addr and bare forms", () => {
    expect(emailFromLocalPart("Westara <notifications@mail.westara.io>")).toBe(
      "notifications",
    );
    expect(emailFromLocalPart("noreply@westara.io")).toBe("noreply");
  });

  it("flags no-reply variants and accepts notifications@", () => {
    expect(isNoreplyFromAddress("Westara <noreply@mail.westara.io>")).toBe(
      true,
    );
    expect(isNoreplyFromAddress("no-reply@westara.io")).toBe(true);
    expect(
      isNoreplyFromAddress("Westara <notifications@mail.westara.io>"),
    ).toBe(false);
    expect(isNoreplyFromAddress("support@westara.io")).toBe(false);
    expect(isNoreplyFromAddress("")).toBe(false);
  });
});

describe("isTransactionalFromAddress", () => {
  it("accepts live apex and target mail.westara.io", () => {
    expect(isTransactionalFromAddress("Westara <noreply@westara.io>")).toBe(
      true,
    );
    expect(
      isTransactionalFromAddress("Westara <noreply@mail.westara.io>"),
    ).toBe(true);
    expect(isLegacyApexTransactionalFrom("noreply@westara.io")).toBe(true);
    expect(isTargetMailTransactionalFrom("noreply@mail.westara.io")).toBe(true);
  });

  it("rejects bounce, marketing, and sandbox", () => {
    expect(
      isTransactionalFromAddress("Westara <noreply@send.westara.io>"),
    ).toBe(false);
    expect(isTransactionalBounceFrom("noreply@send.westara.io")).toBe(true);
    expect(isTransactionalFromAddress("Westara <hello@news.westara.io>")).toBe(
      false,
    );
    expect(isMarketingFromAddress("hello@news.westara.io")).toBe(true);
    expect(isTransactionalFromAddress("Westara <onboarding@resend.dev>")).toBe(
      false,
    );
    expect(isTransactionalFromAddress("")).toBe(false);
  });
});

describe("isValidBrevoApiKey", () => {
  it("accepts xkeysib- prefixed keys", () => {
    expect(isValidBrevoApiKey("xkeysib-abc")).toBe(true);
  });

  it("rejects missing or other prefixes", () => {
    expect(isValidBrevoApiKey(undefined)).toBe(false);
    expect(isValidBrevoApiKey("")).toBe(false);
    expect(isValidBrevoApiKey("re_live_abc")).toBe(false);
  });
});
