import { describe, expect, it } from "vitest";

import { buildFeedbackStaffAlertEmail } from "@/lib/ops/feedback-staff-alert-email-shared";
import {
  feedbackAlertConfirmCallbackPath,
  feedbackAlertPrefView,
  feedbackAlertTopicParameter,
  feedbackAlertWhatsappState,
  maskWhatsAppE164,
  normalizeWhatsAppE164,
  planFeedbackAlertPrefUpdate,
  type StoredFeedbackAlertPref,
} from "@/lib/ops/feedback-staff-alerts-shared";
import {
  buildWhatsAppCloudRequest,
  readWhatsAppCloudConfig,
  sanitizeWhatsAppTemplateParam,
} from "@/lib/ops/whatsapp-cloud-shared";

const NOW = Date.parse("2026-09-24T12:00:00.000Z");
const FEEDBACK_ID = "11111111-2222-4333-8444-555555555555";

const EMPTY: StoredFeedbackAlertPref = {
  emailEnabled: false,
  whatsappE164: null,
  whatsappPendingE164: null,
  whatsappConfirmExpiresAt: null,
};

describe("feedback alert phone numbers", () => {
  it("normalizes country codes and masks the middle", () => {
    expect(normalizeWhatsAppE164("0049 151 2345 6789")).toBe("+4915123456789");
    expect(normalizeWhatsAppE164("491512345678")).toBeNull();
    expect(normalizeWhatsAppE164("+4915123456789")).toBe("+4915123456789");
    expect(maskWhatsAppE164("+4915123456789")).toBe("+49 ···· 6789");
  });
});

describe("planFeedbackAlertPrefUpdate", () => {
  it("turns WhatsApp off without touching a later confirmation", () => {
    const next = planFeedbackAlertPrefUpdate(
      {
        ...EMPTY,
        emailEnabled: false,
        whatsappE164: "+4915123456789",
      },
      {
        emailEnabled: true,
        whatsappEnabled: false,
        whatsappE164: "+4915123456789",
        resendConfirmation: false,
      },
      NOW,
    );
    expect(next.emailEnabled).toBe(true);
    expect(next.whatsappE164).toBeNull();
    expect(next.issueConfirmToken).toBe(false);
  });

  it("keeps a confirmed number and does not send again", () => {
    const next = planFeedbackAlertPrefUpdate(
      { ...EMPTY, whatsappE164: "+4915123456789" },
      {
        emailEnabled: false,
        whatsappEnabled: true,
        whatsappE164: "+4915123456789",
        resendConfirmation: true,
      },
      NOW,
    );
    expect(next.issueConfirmToken).toBe(false);
    expect(next.whatsappE164).toBe("+4915123456789");
    expect(next.whatsappPendingE164).toBeNull();
  });

  it("stops the old number while a new one waits", () => {
    const next = planFeedbackAlertPrefUpdate(
      { ...EMPTY, whatsappE164: "+4915111111111" },
      {
        emailEnabled: false,
        whatsappEnabled: true,
        whatsappE164: "+4915222222222",
        resendConfirmation: false,
      },
      NOW,
    );
    expect(next.whatsappE164).toBeNull();
    expect(next.whatsappPendingE164).toBe("+4915222222222");
    expect(next.issueConfirmToken).toBe(true);
  });

  it("does not resend while the same confirmation is still live", () => {
    const expires = new Date(NOW + 60_000).toISOString();
    const next = planFeedbackAlertPrefUpdate(
      {
        ...EMPTY,
        whatsappPendingE164: "+4915123456789",
        whatsappConfirmExpiresAt: expires,
      },
      {
        emailEnabled: true,
        whatsappEnabled: true,
        whatsappE164: "+4915123456789",
        resendConfirmation: false,
      },
      NOW,
    );
    expect(next.issueConfirmToken).toBe(false);
    expect(next.whatsappConfirmExpiresAt).toBe(expires);
    expect(next.whatsappE164).toBeNull();
  });
});

describe("feedback alert view", () => {
  it("marks an unused confirmation as expired", () => {
    const state = feedbackAlertWhatsappState(
      {
        ...EMPTY,
        whatsappPendingE164: "+4915123456789",
        whatsappConfirmExpiresAt: new Date(NOW - 1000).toISOString(),
      },
      NOW,
    );
    expect(state).toBe("expired");
    const view = feedbackAlertPrefView({
      loginEmail: "ops@westara.io",
      emailAvailable: true,
      whatsappAvailable: false,
      pref: {
        ...EMPTY,
        whatsappPendingE164: "+4915123456789",
        whatsappConfirmExpiresAt: new Date(NOW - 1000).toISOString(),
      },
      nowMs: NOW,
    });
    expect(view.whatsappE164).toBe("+4915123456789");
    expect(view.whatsappState).toBe("expired");
  });

  it("drops a confirm token that is not url-safe", () => {
    expect(feedbackAlertConfirmCallbackPath("not a token")).toBe(
      "/ops/feedback",
    );
    expect(feedbackAlertConfirmCallbackPath("abc_def-12345678")).toBe(
      "/ops/feedback?wa=abc_def-12345678",
    );
  });
});

describe("feedback staff alert email", () => {
  it("includes a short preview and the ops link, and escapes the body", () => {
    const mail = buildFeedbackStaffAlertEmail({
      assetOrigin: "https://app.westara.io",
      topic: "budget",
      sentiment: "🙁",
      body: "Forecast <script>alert(1)</script> looks wrong",
      pageUrl: "/budget",
      hasScreenshot: true,
      feedbackId: FEEDBACK_ID,
    });
    expect(mail?.subject).toBe("New feedback · Budget & household · 🙁");
    expect(mail?.subject.startsWith("Priority")).toBe(false);
    expect(mail?.text).not.toContain("reply was requested");
    expect(mail?.html).toContain("Open in ops");
    expect(mail?.html).toContain(
      `https://app.westara.io/ops/feedback?id=${FEEDBACK_ID}`,
    );
    expect(mail?.html).toContain("&lt;script&gt;");
    expect(mail?.html).not.toContain("<script>");
    expect(mail?.text).toContain("Includes a screenshot.");
    expect(mail?.html).not.toContain("captain@");
  });

  it("prefixes the subject and body when a reply was requested", () => {
    const on = buildFeedbackStaffAlertEmail({
      assetOrigin: "https://app.westara.io",
      topic: "bug",
      sentiment: "🙁",
      body: "The chart is blank",
      pageUrl: "/bridge",
      hasScreenshot: false,
      feedbackId: FEEDBACK_ID,
      replyRequested: true,
    });
    const off = buildFeedbackStaffAlertEmail({
      assetOrigin: "https://app.westara.io",
      topic: "bug",
      sentiment: "🙁",
      body: "The chart is blank",
      pageUrl: "/bridge",
      hasScreenshot: false,
      feedbackId: FEEDBACK_ID,
      replyRequested: false,
    });
    expect(on?.subject).toBe("Priority · New feedback · Bug · 🙁");
    expect(on?.text).toContain("Priority — a reply was requested.");
    expect(on?.html).toContain("Priority — a reply was requested.");
    expect(off?.subject).toBe("New feedback · Bug · 🙁");
    expect(off?.text).not.toContain("reply was requested");
    expect(off?.html).not.toContain("reply was requested");
  });
});

describe("feedback alert topic parameter", () => {
  it("prefixes WhatsApp only when a reply was requested", () => {
    expect(feedbackAlertTopicParameter("budget", true)).toBe(
      "Priority · Budget & household",
    );
    expect(feedbackAlertTopicParameter("budget", false)).toBe(
      "Budget & household",
    );
  });
});

describe("WhatsApp Cloud request", () => {
  const config = readWhatsAppCloudConfig({
    WHATSAPP_ACCESS_TOKEN: "EAAB-test-token",
    WHATSAPP_PHONE_NUMBER_ID: "1234567890",
    WHATSAPP_ALERT_TEMPLATE: "westara_ops_alert",
    WHATSAPP_CONFIRM_TEMPLATE: "westara_ops_alert_confirm",
  });

  it("reads a complete config and ignores a half-set one", () => {
    expect(config?.alertTemplate).toBe("westara_ops_alert");
    expect(config?.graphVersion).toBe("v23.0");
    expect(
      readWhatsAppCloudConfig({
        WHATSAPP_ACCESS_TOKEN: "token",
        WHATSAPP_PHONE_NUMBER_ID: "1234567890",
      }),
    ).toBeNull();
  });

  it("sends topic, sentiment, and a link suffix only", () => {
    expect(config).not.toBeNull();
    if (!config) return;
    const request = buildWhatsAppCloudRequest(config, {
      toDigits: "4915123456789",
      templateName: config.alertTemplate,
      languageCode: config.alertTemplateLang,
      bodyParameters: ["Budget & household\nline", "🙁"],
      urlButtonSuffix: FEEDBACK_ID,
    });
    expect(request?.url).toBe(
      "https://graph.facebook.com/v23.0/1234567890/messages",
    );
    expect(JSON.stringify(request?.body)).not.toContain("EAAB-test-token");
    expect(JSON.stringify(request?.body)).not.toContain("captain@");
    expect(JSON.stringify(request?.body)).not.toContain("\n");
    const template = request?.body.template as {
      components: { type: string; parameters: { text: string }[] }[];
    };
    expect(template.components[0]?.parameters[0]?.text).toBe(
      "Budget & household line",
    );
    expect(template.components[1]?.parameters[0]?.text).toBe(FEEDBACK_ID);
    expect(sanitizeWhatsAppTemplateParam("a     b")).toBe("a    b");
  });
});
