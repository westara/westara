/**
 * Confirmation and ops-reply mail for the public contact form.
 * German uses du, matching the marketing contact page.
 */

import {
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_BRAND,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import {
  type ContactLocale,
  type ContactPlan,
  type ContactTopic,
  type ContactWhere,
  contactMessagePreview,
} from "@/lib/captain/contact/contact-inquiry-shared";

export type ContactMail = {
  subject: string;
  html: string;
  text: string;
};

type ConfirmationCopy = {
  subject: string;
  headline: string;
  body: string;
  quotedLabel: string;
};

function confirmationCopy(locale: ContactLocale): ConfirmationCopy {
  if (locale === "de") {
    return {
      subject: "Wir haben deine Nachricht erhalten",
      headline: "Danke, dass du geschrieben hast",
      body: "Wir lesen jede Nachricht und antworten an diese Adresse. Die erste Antwort kommt innerhalb von 24 Stunden.",
      quotedLabel: "Deine Nachricht",
    };
  }
  if (locale === "ru") {
    return {
      subject: "Мы получили ваше сообщение",
      headline: "Спасибо, что написали",
      body: "Мы читаем каждое сообщение и отвечаем на этот адрес. Первый ответ — в течение 24 часов.",
      quotedLabel: "Ваше сообщение",
    };
  }
  return {
    subject: "We received your message",
    headline: "Thank you for writing",
    body: "We read every message and reply to this address. The first reply is within 24 hours.",
    quotedLabel: "Your message",
  };
}

function quoteHtml(label: string, preview: string): string {
  return `<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(label)}</p><blockquote style="margin:0;padding:14px 16px;border-left:3px solid ${WESTARA_BRAND.goldCta};background:${WESTARA_EMAIL_LAYOUT.canvas};color:${WESTARA_EMAIL_LAYOUT.ink};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.55;text-align:left;">${escapeEmailHtml(preview)}</blockquote>`;
}

export function buildContactConfirmationEmail(input: {
  assetOrigin: string;
  locale: ContactLocale;
  message: string;
  legalFooterHtml?: string;
}): ContactMail {
  const copy = confirmationCopy(input.locale);
  const preview = contactMessagePreview(input.message, 400);
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "center",
    preheader: copy.body,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `${buildWestaraEmailHeadlineHtml(copy.headline)}${buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.body))}${quoteHtml(copy.quotedLabel, preview)}`,
  });
  const text = [
    copy.headline,
    "",
    copy.body,
    "",
    copy.quotedLabel,
    preview,
  ].join("\n");
  return { subject: copy.subject, html, text };
}

function replyFrame(
  locale: ContactLocale,
  name: string,
): {
  subject: string;
  hello: string;
  quotedLabel: string;
  signoff: string;
} {
  const who = name.trim();
  if (locale === "de") {
    return {
      subject: "Re: deine Nachricht an Westara",
      hello: who ? `Hallo ${who},` : "Hallo,",
      quotedLabel: "Deine Nachricht",
      signoff: "Westara Support",
    };
  }
  if (locale === "ru") {
    return {
      subject: "Re: ваше сообщение в Westara",
      hello: who ? `Здравствуйте, ${who}!` : "Здравствуйте!",
      quotedLabel: "Ваше сообщение",
      signoff: "Westara Support",
    };
  }
  return {
    subject: "Re: your message to Westara",
    hello: who ? `Hello ${who},` : "Hello,",
    quotedLabel: "Your message",
    signoff: "Westara Support",
  };
}

export function buildContactReplyEmail(input: {
  assetOrigin: string;
  locale: ContactLocale;
  name: string;
  reply: string;
  original: string;
  legalFooterHtml?: string;
}): ContactMail {
  const frame = replyFrame(input.locale, input.name);
  const reply = input.reply.replace(/\s+$/g, "").trim();
  const original = contactMessagePreview(input.original, 800);
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: reply.slice(0, 140),
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `${buildWestaraEmailParagraphHtml(escapeEmailHtml(frame.hello))}${buildWestaraEmailParagraphHtml(escapeEmailHtml(reply))}${quoteHtml(frame.quotedLabel, original)}<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(frame.signoff)}</p>`,
  });
  const text = [
    frame.hello,
    "",
    reply,
    "",
    frame.quotedLabel,
    original,
    "",
    frame.signoff,
  ].join("\n");
  return { subject: frame.subject, html, text };
}

const TOPIC_LABEL: Record<ContactTopic, string> = {
  question: "Question",
  bug: "Bug",
  billing: "Billing",
  privacy: "Privacy",
};

const WHERE_LABEL: Record<ContactWhere, string> = {
  signup: "Sign-up",
  import: "Import",
  bank: "Bank connect",
  overview: "Morning overview",
};

const PLAN_LABEL: Record<ContactPlan, string> = {
  free: "Free",
  solo: "Solo",
  family: "Family",
  unknown: "Not sure",
};

export function buildContactStaffAlertEmail(input: {
  assetOrigin: string;
  inquiryId: string;
  name: string;
  email: string;
  topic: ContactTopic;
  where: ContactWhere | null;
  plan: ContactPlan | null;
  locale: ContactLocale;
  message: string;
  hasScreenshot: boolean;
  legalFooterHtml?: string;
}): ContactMail | null {
  const opsUrl = `${input.assetOrigin.replace(/\/$/, "")}/ops/contact?id=${encodeURIComponent(input.inquiryId)}`;
  if (!opsUrl.startsWith("http")) return null;
  const topic = TOPIC_LABEL[input.topic];
  const preview = contactMessagePreview(input.message, 400);
  const subject = `Website contact · ${topic}`;
  const lines = [
    subject,
    "",
    `${input.name} <${input.email}>`,
    `Topic: ${topic}`,
    ...(input.where ? [`Where: ${WHERE_LABEL[input.where]}`] : []),
    ...(input.plan ? [`Plan: ${PLAN_LABEL[input.plan]}`] : []),
    `Locale: ${input.locale}`,
    "",
    preview,
    ...(input.hasScreenshot ? ["", "Includes a screenshot."] : []),
    "",
    `Open in ops: ${opsUrl}`,
  ];
  const html = buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: `${topic} · ${input.email}`,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `
<p style="${WESTARA_EMAIL_STYLE.headline}">${escapeEmailHtml(subject)}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(input.name)} · <a href="mailto:${escapeEmailAttr(input.email)}" style="color:${WESTARA_EMAIL_LAYOUT.navy};">${escapeEmailHtml(input.email)}</a></p>
<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(
      [
        `Topic: ${topic}`,
        input.where ? `Where: ${WHERE_LABEL[input.where]}` : null,
        input.plan ? `Plan: ${PLAN_LABEL[input.plan]}` : null,
        `Locale: ${input.locale}`,
      ]
        .filter(Boolean)
        .join(" · "),
    )}</p>
<p style="${WESTARA_EMAIL_STYLE.body}">${escapeEmailHtml(preview)}</p>
${input.hasScreenshot ? `<p style="${WESTARA_EMAIL_STYLE.whisper}">Includes a screenshot. Open ops to view it.</p>` : ""}
<p style="${WESTARA_EMAIL_STYLE.body}"><a href="${escapeEmailAttr(opsUrl)}" style="color:${WESTARA_EMAIL_LAYOUT.navy};font-weight:600;">Open in ops</a></p>`,
  });
  return { subject, html, text: lines.join("\n") };
}
