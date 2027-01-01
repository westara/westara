/**
 * Transactional email brand lockup — pure HTML builders (no React / Resend).
 *
 * Layout: one left-aligned 560 px letter on a tinted canvas, small crane +
 * wordmark top-left, serif headline, one CTA (gold in dark mode), hairline
 * footer with the company line on every mail, preheader, dark-mode CSS.
 * Colours come from `email-palette-shared.ts`; there is no hex in this file.
 */

import { westaraBrandAbsoluteUrl } from "./assets-shared";
import { westaraEmailColors } from "./email-palette-shared";
import {
  WESTARA_BRAND_WORDMARK,
  WESTARA_LOCKUP_SURFACES,
} from "./lockup-shared";

const { light: LIGHT, dark: DARK } = westaraEmailColors();
const FONT =
  "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";
/** Mail cannot load the website's Source Serif 4; Georgia is the closest installed face. */
const HEADLINE_FONT = "Georgia,'Times New Roman',Times,serif";

/** Inline tokens shared by every transactional template (light mode). */
export const WESTARA_EMAIL_LAYOUT = {
  fontFamily: FONT,
  canvas: LIGHT.canvas,
  card: LIGHT.page,
  panel: LIGHT.panel,
  headline: LIGHT.headline,
  ink: LIGHT.ink,
  muted: LIGHT.muted,
  whisper: LIGHT.muted,
  link: LIGHT.link,
  hairline: LIGHT.hairline,
  accent: LIGHT.accent,
  cta: LIGHT.cta,
  ctaText: LIGHT.ctaText,
  /** Single content column (ADVICE: shell 600, content 560). */
  cardMaxWidthPx: 560,
  cardRadiusPx: 14,
  /** Small mark top-left (36 px). */
  lockupMarkPx: 36,
  lockupWordmarkPx: 16,
} as const;

/** Dark tokens — applied only through `prefers-color-scheme` / Outlook hooks. */
export const WESTARA_EMAIL_DARK = DARK;

export type WestaraEmailAlign = "center" | "left";

/** Complete `style` values for inner copy (parent td owns text-align). */
export const WESTARA_EMAIL_STYLE = {
  headline: `margin:0 0 16px 0;font-family:${HEADLINE_FONT};font-size:28px;line-height:1.2;font-weight:400;letter-spacing:-0.01em;color:${LIGHT.headline};`,
  body: `margin:0 0 16px 0;font-family:${FONT};font-size:15px;line-height:1.6;color:${WESTARA_EMAIL_LAYOUT.ink};`,
  section: `margin:24px 0 8px 0;font-family:${FONT};font-size:12px;line-height:1.4;font-weight:600;letter-spacing:0.06em;text-transform:uppercase;color:${LIGHT.headline};`,
  /** Quote or box inside the letter. Pair with `class="wst-panel"`. */
  panel: `padding:14px 16px;background:${LIGHT.panel};border-radius:8px;font-family:${FONT};font-size:14px;line-height:1.55;color:${LIGHT.ink};text-align:left;`,
  /** One-time code. Pair with `class="wst-panel"`. */
  code: `margin:0 0 8px 0;padding:14px 16px;background:${LIGHT.panel};border-radius:8px;font-family:${FONT};font-size:28px;line-height:1.2;font-weight:600;letter-spacing:0.08em;color:${LIGHT.ink};text-align:center;`,
  whisper: `margin:16px 0 0 0;font-family:${FONT};font-size:14px;line-height:1.55;color:${WESTARA_EMAIL_LAYOUT.whisper};`,
} as const;

/** Escape text for HTML body content (not attributes). */
export function escapeEmailHtml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escape values placed inside double-quoted HTML attributes. */
export function escapeEmailAttr(value: string): string {
  return escapeEmailHtml(value);
}

/**
 * Normalize product origin for brand asset URLs.
 * Rejects empty / non-http(s) so relative `/brand/...` never lands in mail.
 */
export function assertEmailAssetOrigin(origin: string): string {
  const trimmed = origin.trim().replace(/\/$/, "");
  if (!trimmed) {
    throw new Error("Email assetOrigin is required");
  }
  let url: URL;
  try {
    url = new URL(trimmed.includes("://") ? trimmed : `https://${trimmed}`);
  } catch {
    throw new Error(`Invalid email assetOrigin: ${origin}`);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error(`Email assetOrigin must be http(s): ${origin}`);
  }
  return url.origin;
}

function hiddenPreheaderHtml(text: string): string {
  const safe = escapeEmailHtml(text.trim());
  if (!safe) return "";
  return `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;mso-hide:all;">${safe}</div>`;
}

/**
 * Crane + wordmark on one row.
 * `assetOrigin` = product origin that serves `/brand/*` (usually NEXTAUTH_URL).
 * The wordmark is real text so the brand survives when images are blocked.
 */
export function buildWestaraEmailBrandHeaderHtml(
  assetOrigin: string,
  align: WestaraEmailAlign = "center",
): string {
  const origin = assertEmailAssetOrigin(assetOrigin);
  const markUrl = escapeEmailAttr(
    westaraBrandAbsoluteUrl(
      origin,
      WESTARA_LOCKUP_SURFACES.transactionalEmail.path,
    ),
  );
  const name = escapeEmailHtml(WESTARA_BRAND_WORDMARK.name);
  const markPx = WESTARA_EMAIL_LAYOUT.lockupMarkPx;
  const wordPx = WESTARA_EMAIL_LAYOUT.lockupWordmarkPx;
  const tableAlign = align === "left" ? "left" : "center";
  const margin = align === "left" ? "0 0 20px 0" : "0 auto 20px auto";
  return `
<table role="presentation" cellpadding="0" cellspacing="0" border="0" align="${tableAlign}" style="margin:${margin};">
  <tr>
    <td valign="middle" style="padding:0;font-size:0;line-height:0;">
      <img src="${markUrl}" width="${markPx}" height="${markPx}" alt="" style="display:block;border:0;outline:none;" />
    </td>
    <td valign="middle" style="padding:0 0 0 12px;font-family:${FONT};font-size:${wordPx}px;line-height:1.1;mso-line-height-rule:exactly;font-weight:600;letter-spacing:-0.02em;color:${LIGHT.headline};" class="wst-word">
      ${name}
    </td>
  </tr>
</table>`.trim();
}

/**
 * The one action of a mail: the palette's CTA by day, gold by night.
 * Full-width wrapper + inner shrink-wrap so `td align="center"` still has a
 * tap target when the parent card is left-aligned (iOS Mail ignores
 * `margin:auto` on a shrink-wrapped table). `target="_blank"` opens the
 * href in Safari instead of the Mail webview.
 */
export function buildWestaraEmailCtaButtonHtml(
  href: string,
  label: string,
): string {
  const safeHref = escapeEmailAttr(href);
  const safeLabel = escapeEmailHtml(label);
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:8px 0 24px 0;">
  <tr>
    <td align="left">
      <table role="presentation" cellpadding="0" cellspacing="0" border="0">
        <tr>
          <td align="center" bgcolor="${LIGHT.cta}" class="wst-cta" style="background:${LIGHT.cta};border:1px solid ${LIGHT.cta};border-radius:999px;">
            <a href="${safeHref}" target="_blank" class="wst-cta-a" style="display:inline-block;padding:14px 28px;background:${LIGHT.cta};color:${LIGHT.ctaText};font-family:${FONT};font-size:15px;font-weight:600;letter-spacing:0.01em;line-height:1.2;text-decoration:none;border-radius:999px;">${safeLabel}</a>
          </td>
        </tr>
      </table>
    </td>
  </tr>
</table>`;
}

/** Escaped headline for invite / auth / simple CTA mail. */
export function buildWestaraEmailHeadlineHtml(text: string): string {
  const safe = escapeEmailHtml(text.trim());
  if (!safe) return "";
  return `<p class="wst-h" style="${WESTARA_EMAIL_STYLE.headline}">${safe}</p>`;
}

/** Trusted inner HTML in a body or whisper paragraph. */
export function buildWestaraEmailParagraphHtml(
  html: string,
  kind: "body" | "whisper" | "section" = "body",
): string {
  const cls = kind === "whisper" ? ' class="wst-muted"' : "";
  return `<p${cls} style="${WESTARA_EMAIL_STYLE[kind]}">${html}</p>`;
}

/**
 * A six-digit code in two groups. The gap is spacing, not a character, so
 * copying it and the phone's code suggestion both get plain digits.
 */
export function buildWestaraEmailCodeHtml(code: string): string {
  const half = Math.ceil(code.length / 2);
  const head = escapeEmailHtml(code.slice(0, half));
  const tail = escapeEmailHtml(code.slice(half));
  return `<p class="wst-panel" style="${WESTARA_EMAIL_STYLE.code}">${head}<span style="padding-left:10px;">${tail}</span></p>`;
}

/** What someone wrote, quoted back to them. Escapes both parts. */
export function buildWestaraEmailQuoteHtml(
  label: string,
  quotedText: string,
): string {
  return `${buildWestaraEmailParagraphHtml(escapeEmailHtml(label), "section")}<blockquote class="wst-panel" style="margin:0;${WESTARA_EMAIL_STYLE.panel}border-left:3px solid ${LIGHT.accent};border-radius:0 8px 8px 0;">${escapeEmailHtml(quotedText)}</blockquote>`;
}

/** `<style>` for clients that honour `prefers-color-scheme` (+ Outlook.com `[data-ogsc]`). */
export function buildWestaraEmailDarkModeCss(): string {
  const d = DARK;
  const rules = (scope: string) =>
    [
      `${scope} .wst-canvas{background:${d.canvas} !important;}`,
      `${scope} .wst-page{background:${d.page} !important;}`,
      `${scope} .wst-body,${scope} .wst-body p,${scope} .wst-body td,${scope} .wst-body li,${scope} .wst-body div{color:${d.ink} !important;}`,
      `${scope} .wst-body .wst-h,${scope} .wst-word{color:${d.headline} !important;}`,
      `${scope} .wst-body p.wst-muted{color:${d.muted} !important;}`,
      `${scope} .wst-body a{color:${d.link} !important;}`,
      `${scope} .wst-body .wst-panel{background:${d.panel} !important;color:${d.ink} !important;}`,
      `${scope} .wst-body .wst-row{border-color:${d.hairline} !important;}`,
      `${scope} .wst-cta{background:${d.cta} !important;border-color:${d.cta} !important;}`,
      `${scope} .wst-body a.wst-cta-a{background:${d.cta} !important;color:${d.ctaText} !important;}`,
      `${scope} .wst-foot,${scope} .wst-foot div,${scope} .wst-foot p,${scope} .wst-foot a{color:${d.muted} !important;border-color:${d.hairline} !important;}`,
    ].join("");
  return `:root{color-scheme:light dark;supported-color-schemes:light dark;}@media (prefers-color-scheme: dark){${rules("")}}${rules("[data-ogsc]")}`;
}

/**
 * Hairline + legal footer. The company line comes from the operator identity
 * (`buildLegalEmailFooterHtml` in marketing-shared → WESTARA_EMAIL_COMPANY_LINE).
 */
function legalFooterBlockHtml(legalFooterHtml: string | undefined): string {
  const footer = legalFooterHtml?.trim() ?? "";
  if (!footer) return "";
  return `
<tr>
  <td class="wst-foot" align="left" style="padding:8px 32px 32px 32px;font-family:${FONT};font-size:12px;line-height:1.6;color:${WESTARA_EMAIL_LAYOUT.muted};">
    <div style="border-top:1px solid ${WESTARA_EMAIL_LAYOUT.hairline};padding-top:16px;text-align:left;">${footer}</div>
  </td>
</tr>`;
}

/**
 * The one shared transactional layout: full HTML document with color-scheme
 * meta + dark-mode CSS, hidden preheader, 560 px single column,
 * small mark top-left, body, hairline footer with the company line.
 * Body may contain trusted copy-pack HTML; escape user fragments first.
 * `align` is kept for call-site compatibility; the column is always left-aligned.
 */
export function buildWestaraEmailDocumentHtml(parts: {
  assetOrigin: string;
  bodyHtml: string;
  legalFooterHtml?: string;
  align?: WestaraEmailAlign;
  preheader?: string;
  /** `<html lang>`; defaults to "de". */
  lang?: string;
}): string {
  const header = buildWestaraEmailBrandHeaderHtml(parts.assetOrigin, "left");
  const canvas = WESTARA_EMAIL_LAYOUT.canvas;
  const max = WESTARA_EMAIL_LAYOUT.cardMaxWidthPx;
  const preheader = parts.preheader?.trim()
    ? hiddenPreheaderHtml(parts.preheader)
    : "";
  const footer = legalFooterBlockHtml(parts.legalFooterHtml);
  const lang = escapeEmailAttr(parts.lang?.trim() || "de");

  return `<!DOCTYPE html>
<html lang="${lang}" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width,initial-scale=1" />
<meta name="color-scheme" content="light dark" />
<meta name="supported-color-schemes" content="light dark" />
<style>${buildWestaraEmailDarkModeCss()}</style>
</head>
<body class="wst-canvas" bgcolor="${canvas}" style="margin:0;padding:0;background:${canvas};">
${preheader}<table role="presentation" class="wst-canvas" bgcolor="${canvas}" cellpadding="0" cellspacing="0" border="0" width="100%" style="margin:0;padding:0;background:${canvas};">
  <tr>
    <td align="center" style="padding:40px 20px;">
      <table role="presentation" class="wst-page" bgcolor="${WESTARA_EMAIL_LAYOUT.card}" cellpadding="0" cellspacing="0" border="0" width="${max}" style="width:100%;max-width:${max}px;background:${WESTARA_EMAIL_LAYOUT.card};border-radius:${WESTARA_EMAIL_LAYOUT.cardRadiusPx}px;border-collapse:separate;">
        <tr>
          <td align="left" style="padding:32px 32px 24px 32px;font-family:${FONT};">
            ${header}
          </td>
        </tr>
        <tr>
          <td class="wst-body" align="left" style="padding:0 32px 32px 32px;font-family:${FONT};font-size:15px;line-height:1.6;color:${WESTARA_EMAIL_LAYOUT.ink};text-align:left;">
            ${parts.bodyHtml}
          </td>
        </tr>${footer}
      </table>
    </td>
  </tr>
</table>
</body>
</html>`;
}

/**
 * Full branded email body shell around intro / CTA / footer lines.
 * Intro/expires may contain trusted HTML from copy packs (not user input).
 * User-controlled fragments must be escaped before passing introHtml.
 */
export function buildWestaraBrandedEmailHtml(parts: {
  assetOrigin: string;
  introHtml: string;
  ctaHtml: string;
  expiresHtml: string;
  /** Quiet company identity + Imprint/Privacy — already escaped HTML. */
  legalFooterHtml?: string;
  /** Plain-text headline (escaped). */
  headline?: string;
  /** Plain-text greeting, escaped here. Omitted when there is no real name. */
  greeting?: string;
  /** Trusted whisper under the expiry line (ignore-if-not-you). */
  ignoreHtml?: string;
  /** Inbox preview snippet (escaped). */
  preheader?: string;
  align?: WestaraEmailAlign;
  lang?: string;
}): string {
  const headline = parts.headline
    ? buildWestaraEmailHeadlineHtml(parts.headline)
    : "";
  const greeting = parts.greeting?.trim()
    ? buildWestaraEmailParagraphHtml(
        escapeEmailHtml(parts.greeting.trim()),
        "body",
      )
    : "";
  const intro = buildWestaraEmailParagraphHtml(parts.introHtml, "body");
  const expires = buildWestaraEmailParagraphHtml(parts.expiresHtml, "whisper");
  const ignore = parts.ignoreHtml?.trim()
    ? buildWestaraEmailParagraphHtml(parts.ignoreHtml, "whisper")
    : "";
  return buildWestaraEmailDocumentHtml({
    assetOrigin: parts.assetOrigin,
    bodyHtml: `${headline}${greeting}${intro}${parts.ctaHtml}${expires}${ignore}`,
    legalFooterHtml: parts.legalFooterHtml,
    align: parts.align ?? "center",
    preheader: parts.preheader,
    lang: parts.lang,
  });
}
