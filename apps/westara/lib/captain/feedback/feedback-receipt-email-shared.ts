/**
 * Pure receipt email for in-app feedback (Vitest + send path).
 * Service mail only — no list-unsubscribe and no product-notes promotion.
 *
 * LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
 * Follow-up lines below are the new strings. DE / EN / RU are the signed
 * source; the other eight locales are translated from EN.
 */

import {
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailHtml,
  WESTARA_BRAND,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";

import { type CaptainLocale, normalizeCaptainLocale } from "@/lib/i18n/config";

export type FeedbackReceiptLocale = CaptainLocale;

export type FeedbackReceiptCopy = {
  subject: string;
  headline: string;
  intro: string;
  body: string;
  quotedLabel: string;
};

type ReceiptShell = Omit<FeedbackReceiptCopy, "body">;

type ReplyFollowUp = {
  /** Shown when the sender asked for a reply. */
  on: string;
  /** Shown when the switch stayed off. */
  off: string;
};

const EN_SHELL: ReceiptShell = {
  subject: "We received your feedback",
  headline: "Thank you for writing",
  intro: "Thank you for writing to us.",
  quotedLabel: "Your note",
};

const DE_SHELL: ReceiptShell = {
  subject: "Wir haben dein Feedback erhalten",
  headline: "Danke für deine Nachricht",
  intro: "Danke, dass du uns geschrieben hast.",
  quotedLabel: "Deine Notiz",
};

const RU_SHELL: ReceiptShell = {
  subject: "Мы получили ваш отзыв",
  headline: "Спасибо, что написали",
  intro: "Спасибо, что написали нам.",
  quotedLabel: "Ваша заметка",
};

/**
 * LEGAL-REVIEW-PENDING — Legal is reviewing reply-wish storage.
 * Sheet label quoted inside the off line must match `feedback.replyRequested`.
 */
const REPLY_FOLLOW_UP: Record<FeedbackReceiptLocale, ReplyFollowUp> = {
  // LEGAL-REVIEW-PENDING — English source.
  en: {
    on: "We'll get back to you within 2 working days.",
    off: "Thanks! We don't plan to reply. If you do need an answer, just send feedback again with 'I'd like a reply' switched on.",
  },
  // LEGAL-REVIEW-PENDING — German (du), signed source.
  de: {
    on: "Wir melden uns innerhalb von 2 Werktagen.",
    off: "Danke! Eine Antwort ist nicht geplant. Wenn du doch eine brauchst, schick uns einfach noch einmal Feedback mit der Option ‚Ich möchte eine Antwort‘.",
  },
  // LEGAL-REVIEW-PENDING — Russian (вы), signed source.
  ru: {
    on: "Мы ответим в течение 2 рабочих дней.",
    off: "Спасибо! Ответ не планируется. Если он всё же нужен, отправьте отзыв ещё раз с включённой опцией «Хочу получить ответ».",
  },
  // LEGAL-REVIEW-PENDING — Spanish, translated from the English block.
  es: {
    on: "Le responderemos en un plazo de 2 días laborables.",
    off: "¡Gracias! No tenemos previsto responder. Si aun así necesita una respuesta, envíe de nuevo su opinión con la opción «Me gustaría una respuesta» activada.",
  },
  // LEGAL-REVIEW-PENDING — French, translated from the English block.
  fr: {
    on: "Nous vous répondrons sous 2 jours ouvrés.",
    off: "Merci ! Nous ne prévoyons pas de répondre. Si vous avez tout de même besoin d’une réponse, renvoyez un avis avec l’option « Je souhaiterais une réponse » activée.",
  },
  // LEGAL-REVIEW-PENDING — Italian, translated from the English block.
  it: {
    on: "Le risponderemo entro 2 giorni lavorativi.",
    off: "Grazie! Non è prevista una risposta. Se le serve comunque, invii di nuovo un feedback con l’opzione «Vorrei una risposta» attiva.",
  },
  // LEGAL-REVIEW-PENDING — Portuguese, translated from the English block.
  pt: {
    on: "Responderemos no prazo de 2 dias úteis.",
    off: "Agradecemos! Não está prevista uma resposta. Se ainda assim precisar de uma, envie o comentário outra vez com a opção «Gostaria de uma resposta» ligada.",
  },
  // LEGAL-REVIEW-PENDING — Dutch, translated from the English block.
  nl: {
    on: "We nemen binnen 2 werkdagen contact met u op.",
    off: "Bedankt! We zijn niet van plan te antwoorden. Hebt u toch een antwoord nodig, stuur dan opnieuw feedback met de optie „Ik wil graag een antwoord“ aan.",
  },
  // LEGAL-REVIEW-PENDING — Danish, translated from the English block.
  da: {
    on: "Vi vender tilbage inden for 2 hverdage.",
    off: "Tak! Vi planlægger ikke et svar. Hvis du alligevel har brug for et, så send feedback igen med „Jeg vil gerne have et svar“ slået til.",
  },
  // LEGAL-REVIEW-PENDING — Polish, translated from the English block.
  pl: {
    on: "Odpowiemy w ciągu 2 dni roboczych.",
    off: "Dzięki! Nie planujemy odpowiedzi. Jeśli jednak jej potrzebujesz, wyślij opinię ponownie z włączoną opcją „Chcę otrzymać odpowiedź”.",
  },
  // LEGAL-REVIEW-PENDING — Greek, translated from the English block.
  el: {
    on: "Θα σας απαντήσουμε εντός 2 εργάσιμων ημερών.",
    off: "Ευχαριστούμε! Δεν προβλέπεται απάντηση. Αν παρ’ όλα αυτά τη χρειάζεστε, στείλτε ξανά τα σχόλιά σας με ενεργή την επιλογή «Θα ήθελα μια απάντηση».",
  },
};

export function resolveFeedbackReceiptLocale(
  raw?: string | null,
): FeedbackReceiptLocale {
  return normalizeCaptainLocale(raw) ?? "en";
}

function receiptShell(locale: FeedbackReceiptLocale): ReceiptShell {
  if (locale === "de") return DE_SHELL;
  if (locale === "ru") return RU_SHELL;
  return EN_SHELL;
}

export function buildFeedbackReceiptCopy(
  locale: FeedbackReceiptLocale,
  options?: { replyRequested?: boolean },
): FeedbackReceiptCopy {
  const replyRequested = options?.replyRequested === true;
  const followUp = REPLY_FOLLOW_UP[locale] ?? REPLY_FOLLOW_UP.en;
  return {
    ...receiptShell(locale),
    body: replyRequested ? followUp.on : followUp.off,
  };
}

export function feedbackReceiptBodyPreview(body: string, max = 400): string {
  const trimmed = body.replace(/\s+/g, " ").trim();
  if (trimmed.length <= max) return trimmed;
  return `${trimmed.slice(0, max - 1).trimEnd()}…`;
}

export function buildFeedbackReceiptEmailHtml(input: {
  assetOrigin: string;
  locale: FeedbackReceiptLocale;
  bodyPreview: string;
  legalFooterHtml?: string;
  /** Default off — no reply is planned. */
  replyRequested?: boolean;
}): string {
  const copy = buildFeedbackReceiptCopy(input.locale, {
    replyRequested: input.replyRequested,
  });
  const preview = escapeEmailHtml(input.bodyPreview);
  return buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "center",
    preheader: copy.intro,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `${buildWestaraEmailHeadlineHtml(copy.headline)}${buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.body))}<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(copy.quotedLabel)}</p><blockquote style="margin:0;padding:14px 16px;border-left:3px solid ${WESTARA_BRAND.goldCta};background:${WESTARA_EMAIL_LAYOUT.canvas};color:${WESTARA_EMAIL_LAYOUT.ink};font-family:${WESTARA_EMAIL_LAYOUT.fontFamily};font-size:14px;line-height:1.55;text-align:left;">${preview}</blockquote>`,
  });
}
