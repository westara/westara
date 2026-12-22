import { describe, expect, it } from "vitest";

import {
  WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
  WESTARA_TRANSACTIONAL_FROM_TARGET,
  WESTARA_TRANSACTIONAL_REPLY_TO,
  WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
} from "@/lib/auth/email-provider-shared";
import { UPTIMEROBOT_DASHBOARD_URL } from "@/lib/ops/uptime-robot-shared";

import {
  buildMailPostureChecks,
  buildMailPostureReport,
  buildMailPostureTips,
  classifyEmailFrom,
  formatMailClientEndpointAltLine,
  formatMailClientEndpointLine,
  formatMailFromKindLabel,
  isPlausibleReplyTo,
  mailCheckStatus,
  pickMailNextAction,
  summarizeMailPosture,
  WESTARA_MAIL_CLIENT_ENDPOINTS,
  WESTARA_MAIL_CLIENT_SETUP_HINT,
  WESTARA_MAIL_CLIENT_USERNAME_HINT,
  WESTARA_MAIL_DEEP_LINKS,
  WESTARA_MAIL_LANES,
} from "./mail-posture-shared";

describe("mail-posture-shared", () => {
  it("classifies From hosts", () => {
    expect(classifyEmailFrom(WESTARA_TRANSACTIONAL_FROM_EXAMPLE)).toBe("apex");
    expect(classifyEmailFrom(WESTARA_TRANSACTIONAL_FROM_TARGET)).toBe(
      "mail_westara",
    );
    expect(classifyEmailFrom(WESTARA_TRANSACTIONAL_SEND_HOST_FROM)).toBe(
      "send_westara",
    );
    expect(classifyEmailFrom("Westara <noreply@westara.io>")).toBe("apex");
    expect(classifyEmailFrom("Westara <hello@news.westara.io>")).toBe("other");
    expect(classifyEmailFrom("onboarding@resend.dev")).toBe("sandbox");
    expect(classifyEmailFrom("")).toBe("unset");
    expect(classifyEmailFrom("alerts@mail.example")).toBe("other");
  });

  it("validates reply-to", () => {
    expect(isPlausibleReplyTo(WESTARA_TRANSACTIONAL_REPLY_TO)).toBe(true);
    expect(isPlausibleReplyTo("nope")).toBe(false);
  });

  it("passes production env", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: undefined,
      brevoApiKeySet: false,
    });
    expect(report.status).toBe("ok");
    expect(report.env.resendApiKeySet).toBe(true);
    expect(report.env.brevoApiKeySet).toBe(false);
    expect(report.env.fromKind).toBe("apex");
    expect(report.env.replyTo).toBe(WESTARA_TRANSACTIONAL_REPLY_TO);
    expect(report.env.replyToSource).toBe("default");
    expect(report.checks.every((c) => c.pass)).toBe(true);
    expect(JSON.stringify(report)).not.toMatch(/re_/);
    expect(JSON.stringify(report)).not.toMatch(/xkeysib/);
  });

  it("passes for the target mail.westara.io From", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_TARGET,
      emailReplyTo: undefined,
      brevoApiKeySet: true,
    });
    expect(report.status).toBe("ok");
    expect(report.env.fromKind).toBe("mail_westara");
    expect(
      report.checks.find((c) => c.id === "email_from_send_host")?.pass,
    ).toBe(true);
  });

  it("keeps overall ok when Brevo is unset", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: undefined,
      brevoApiKeySet: false,
    });
    expect(report.status).toBe("ok");
    const brevo = report.checks.find((c) => c.id === "brevo_api_key");
    expect(brevo?.pass).toBe(true);
    expect(brevo && mailCheckStatus(brevo, report.env.fromKind)).toBe("ok");
  });

  it("ranks missing Resend key as next action", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: false,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: undefined,
    });
    const tips = buildMailPostureTips({
      checks: report.checks,
      fromKind: report.env.fromKind,
    });
    expect(pickMailNextAction(tips)?.id).toBe("resend-key-missing");
  });

  it("does not promote unset Brevo to Next", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: undefined,
      brevoApiKeySet: false,
    });
    const tips = buildMailPostureTips({
      checks: report.checks,
      fromKind: report.env.fromKind,
    });
    expect(tips.some((t) => t.id === "brevo-unused")).toBe(false);
    expect(pickMailNextAction(tips)).toBeNull();
  });

  it("flags a set Brevo key as unused and not the next action", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: undefined,
      brevoApiKeySet: true,
    });
    expect(report.status).toBe("ok");
    const tips = buildMailPostureTips({
      checks: report.checks,
      fromKind: report.env.fromKind,
    });
    expect(tips.some((t) => t.id === "brevo-unused")).toBe(true);
    expect(pickMailNextAction(tips)).toBeNull();
  });

  it("errors when the API key is missing", () => {
    const checks = buildMailPostureChecks({
      resendApiKeySet: false,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: null,
    });
    const summary = summarizeMailPosture(checks, "apex");
    expect(summary.status).toBe("error");
    expect(summary.detail).toMatch(/RESEND_API_KEY/);
  });

  it("errors when From uses the bounce host", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
      emailReplyTo: "support@westara.io",
    });
    expect(report.status).toBe("error");
    expect(report.env.fromKind).toBe("send_westara");
    expect(
      report.checks.find((c) => c.id === "email_from_send_host")?.pass,
    ).toBe(false);
  });

  it("maps sandbox From to a warn check, bounce host to error", () => {
    const sandbox = buildMailPostureChecks({
      resendApiKeySet: true,
      emailFrom: "onboarding@resend.dev",
      emailReplyTo: null,
    });
    const fromCheck = sandbox.find((c) => c.id === "email_from_send_host");
    expect(fromCheck && mailCheckStatus(fromCheck, "sandbox")).toBe("warn");

    const bounce = buildMailPostureChecks({
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_SEND_HOST_FROM,
      emailReplyTo: null,
    });
    const bounceCheck = bounce.find((c) => c.id === "email_from_send_host");
    expect(bounceCheck && mailCheckStatus(bounceCheck, "send_westara")).toBe(
      "error",
    );
  });

  it("warns on sandbox / unset From", () => {
    const sandbox = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: "Westara <onboarding@resend.dev>",
      emailReplyTo: null,
    });
    expect(sandbox.status).toBe("warn");

    const unset = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: "",
      emailReplyTo: null,
    });
    expect(unset.status).toBe("warn");
    expect(unset.env.fromKind).toBe("unset");
  });

  it("warns when EMAIL_FROM uses a no-reply local-part", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: "Westara <noreply@mail.westara.io>",
      emailReplyTo: undefined,
      brevoApiKeySet: true,
    });
    expect(report.status).toBe("warn");
    expect(report.env.fromKind).toBe("mail_westara");
    expect(report.checks.find((c) => c.id === "email_from_noreply")?.pass).toBe(
      false,
    );
    expect(report.detail).toMatch(/no-reply/i);
  });

  it("names the three lanes", () => {
    expect(WESTARA_MAIL_LANES.map((lane) => lane.id)).toEqual([
      "human",
      "transactional",
      "marketing",
    ]);
    expect(formatMailFromKindLabel("mail_westara")).toBe(
      "Transactional · mail.westara.io",
    );
    expect(formatMailFromKindLabel("apex")).toBe("Legacy apex");
  });

  it("keeps the dashboard deep links", () => {
    const hrefs = WESTARA_MAIL_DEEP_LINKS.map((l) => l.id);
    expect(hrefs).toEqual([
      "resend",
      "cloudflare-dns",
      "zoho-admin",
      "uptimerobot",
    ]);
    expect(
      WESTARA_MAIL_DEEP_LINKS.find((l) => l.id === "uptimerobot")?.href,
    ).toBe(UPTIMEROBOT_DASHBOARD_URL);
    expect(WESTARA_MAIL_DEEP_LINKS.some((l) => l.id === "brevo")).toBe(false);
  });

  it("documents Zoho EU org IMAP/SMTP, not personal hosts", () => {
    const report = buildMailPostureReport({
      generatedAt: "2026-08-13T12:00:00.000Z",
      resendApiKeySet: true,
      emailFrom: WESTARA_TRANSACTIONAL_FROM_EXAMPLE,
      emailReplyTo: undefined,
    });
    expect(WESTARA_MAIL_CLIENT_ENDPOINTS.map((e) => e.host)).toEqual([
      "imappro.zoho.eu",
      "smtppro.zoho.eu",
    ]);
    expect(report.clientEndpoints).toEqual(WESTARA_MAIL_CLIENT_ENDPOINTS);
    expect(report.clientUsernameHint).toBe(WESTARA_MAIL_CLIENT_USERNAME_HINT);
    const imap = WESTARA_MAIL_CLIENT_ENDPOINTS.find((e) => e.id === "imap");
    const smtp = WESTARA_MAIL_CLIENT_ENDPOINTS.find((e) => e.id === "smtp");
    expect(imap).toBeDefined();
    expect(smtp).toBeDefined();
    if (!imap || !smtp) return;
    expect(imap).toMatchObject({ port: 993, security: "SSL" });
    expect(smtp).toMatchObject({
      port: 465,
      security: "SSL",
      alt: { port: 587, security: "STARTTLS" },
    });
    expect(formatMailClientEndpointLine(imap)).toBe("imappro.zoho.eu:993 SSL");
    expect(formatMailClientEndpointAltLine(smtp)).toBe(
      "smtppro.zoho.eu:587 STARTTLS",
    );
    expect(WESTARA_MAIL_CLIENT_SETUP_HINT.toLowerCase()).toContain(
      "app password",
    );
  });
});
