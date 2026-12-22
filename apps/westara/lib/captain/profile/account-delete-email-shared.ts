/**
 * Pure copy + HTML/text for account / household deletion receipts.
 * EN/DE only — other captain locales fall back to EN.
 */

import {
  buildWestaraEmailCtaButtonHtml,
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailAttr,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";
import { productLoginUrl, productSignUpUrl } from "@captain/marketing-shared";

export const ACCOUNT_DELETE_EMAIL_LOCALES = ["en", "de"] as const;

export type AccountDeleteEmailLocale =
  (typeof ACCOUNT_DELETE_EMAIL_LOCALES)[number];

export const ACCOUNT_DELETE_EMAIL_KINDS = [
  "self_account",
  "ops_account",
  "self_household",
  "ops_household",
  "member_household",
] as const;

export type AccountDeleteEmailKind =
  (typeof ACCOUNT_DELETE_EMAIL_KINDS)[number];

export type AccountDeleteEmailCopy = {
  subject: string;
  preview: string;
  greeting: string;
  intro: string;
  happenedTitle: string;
  happened: readonly string[];
  removedTitle: string;
  removed: string;
  keptTitle: string | null;
  kept: string | null;
  canTitle: string;
  can: readonly string[];
  cannotTitle: string;
  cannot: readonly string[];
  returnLine: string | null;
  ctaLabel: string;
  securityLine: string;
  signOff: string;
};

export function resolveAccountDeleteEmailLocale(
  raw?: string | null,
): AccountDeleteEmailLocale {
  return raw === "de" ? "de" : "en";
}

export function isAccountDeleteEmailKind(
  value: string | null | undefined,
): value is AccountDeleteEmailKind {
  return (
    value != null &&
    (ACCOUNT_DELETE_EMAIL_KINDS as readonly string[]).includes(value)
  );
}

export function formatAccountDeleteWhen(
  at: Date,
  locale: AccountDeleteEmailLocale,
): string {
  const tag = locale === "de" ? "de-DE" : "en-GB";
  return new Intl.DateTimeFormat(tag, {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Europe/Berlin",
  }).format(at);
}

export function accountDeleteLoginRemains(
  kind: AccountDeleteEmailKind,
): boolean {
  return (
    kind === "self_household" ||
    kind === "ops_household" ||
    kind === "member_household"
  );
}

export function accountDeleteCtaUrl(input: {
  kind: AccountDeleteEmailKind;
  productOrigin: string;
  marketingOrigin: string;
  registrationEnabled: boolean;
}): string {
  if (accountDeleteLoginRemains(input.kind)) {
    return productLoginUrl(input.productOrigin);
  }
  if (input.registrationEnabled) {
    return productSignUpUrl(input.productOrigin);
  }
  const marketing = input.marketingOrigin.trim().replace(/\/$/, "");
  return marketing || input.productOrigin;
}

function householdLabel(householdName?: string | null): string | null {
  const name = householdName?.replace(/\s+/g, " ").trim();
  return name || null;
}

function ctaLabelFor(
  locale: AccountDeleteEmailLocale,
  kind: AccountDeleteEmailKind,
  registrationEnabled: boolean,
): string {
  const loginRemains = accountDeleteLoginRemains(kind);
  if (locale === "de") {
    if (loginRemains) return "Bei Westara anmelden";
    return registrationEnabled ? "Neues Konto eröffnen" : "Westara ansehen";
  }
  if (loginRemains) return "Sign in to Westara";
  return registrationEnabled ? "Start a new account" : "Visit Westara";
}

export function buildAccountDeleteEmailCopy(input: {
  kind: AccountDeleteEmailKind;
  locale: AccountDeleteEmailLocale;
  email: string;
  whenLabel: string;
  householdName?: string | null;
  registrationEnabled: boolean;
}): AccountDeleteEmailCopy {
  const { kind, locale, email, whenLabel, registrationEnabled } = input;
  const household = householdLabel(input.householdName);
  const ctaLabel = ctaLabelFor(locale, kind, registrationEnabled);

  if (locale === "de") {
    return buildDeCopy({
      kind,
      email,
      whenLabel,
      household,
      ctaLabel,
      registrationEnabled,
    });
  }
  return buildEnCopy({
    kind,
    email,
    whenLabel,
    household,
    ctaLabel,
    registrationEnabled,
  });
}

function buildEnCopy(input: {
  kind: AccountDeleteEmailKind;
  email: string;
  whenLabel: string;
  household: string | null;
  ctaLabel: string;
  registrationEnabled: boolean;
}): AccountDeleteEmailCopy {
  const { kind, email, whenLabel, household, ctaLabel, registrationEnabled } =
    input;
  const named = household ? `The household ${household}` : "The household";

  if (kind === "member_household") {
    return {
      subject: "A Westara household you shared was closed",
      preview: "That household is gone. Your own login still works",
      greeting: "Hello,",
      intro: household
        ? `${named} on Westara was closed on ${whenLabel}. Your own login still works.`
        : `A Westara household you shared was closed on ${whenLabel}. Your own login still works.`,
      happenedTitle: "What happened",
      happened: [
        "You no longer have that shared household",
        "People who shared it no longer have that household",
      ],
      removedTitle: "Removed for you",
      removed:
        "Access to that household only. Your own login, Activity, Budget, and accounts stay.",
      keptTitle: null,
      kept: null,
      canTitle: "What you can do",
      can: [
        "Sign in with the same email",
        "Write to support@westara.io if you have a question",
      ],
      cannotTitle: "What you cannot do",
      cannot: [
        "Open that household",
        "Keep household sharing from that household",
      ],
      returnLine: "Your own Westara account is unchanged.",
      ctaLabel,
      securityLine:
        "If you did not expect this, reply to this email immediately.",
      signOff: "— Westara",
    };
  }

  if (kind === "ops_household" || kind === "self_household") {
    const requested = kind === "self_household";
    const intro = requested
      ? household
        ? `This confirms that you closed the household ${household} on Westara on ${whenLabel}. Your login still works.`
        : `This confirms that you closed a Westara household you owned on ${whenLabel}. Your login still works.`
      : household
        ? `${named} on Westara was closed by Westara on ${whenLabel}. Your login still works.`
        : `A Westara household you owned was closed by Westara on ${whenLabel}. Your login still works.`;
    return {
      subject: "Your Westara household was closed",
      preview: "That household is gone. Your login still works",
      greeting: "Hello,",
      intro,
      happenedTitle: "What happened",
      happened: [
        "Shared household billing for that household was cancelled. You will not be charged again for it",
        "People who shared the household no longer have that household",
      ],
      removedTitle: "What ended",
      removed:
        "Household sharing and billing for that household. Your own login, Activity, Budget, and accounts stay.",
      keptTitle: "Still kept, only where the law requires it",
      kept: "Invoices and payment records (typically 6–10 years).",
      canTitle: "What you can do",
      can: [
        "Sign in with the same email",
        "Write to support@westara.io if you have a question about this household or an invoice",
      ],
      cannotTitle: "What you cannot do",
      cannot: [
        "Open that household",
        "Keep household sharing or that household's paid subscription",
      ],
      returnLine: "You can keep using Westara with the same login.",
      ctaLabel,
      securityLine: requested
        ? "If you did not close this household, reply to this email immediately."
        : "If you did not expect this, reply to this email immediately.",
      signOff: "— Westara",
    };
  }

  const requested = kind === "self_account";
  return {
    subject: "Your Westara account has been deleted",
    preview:
      "Your login and household are closed. The subscription will not renew",
    greeting: "Hello,",
    intro: requested
      ? `This confirms that the Westara account for ${email} was permanently deleted on ${whenLabel}.`
      : `Your Westara account for ${email} was closed by Westara on ${whenLabel}.`,
    happenedTitle: "What happened",
    happened: [
      "Your login no longer works",
      "Any household you owned was closed. People who shared it no longer have that household",
      "Your Solo or Family subscription was cancelled. You will not be charged again for it",
    ],
    removedTitle: "Removed",
    removed:
      "Holdings, Activity, Budget, Actuals, Accounts (connected and manual), bank connections, Radar, and AI chats. This cannot be undone.",
    keptTitle: "Still kept, only where the law requires it",
    kept: "Invoices and payment records (typically 6–10 years). We do not keep a copy of your wealth picture to restore later.",
    canTitle: "What you can do",
    can: registrationEnabled
      ? [
          "Start a new Westara account anytime. It will be empty",
          "Write to us at support@westara.io if you have a question about this deletion or an invoice",
        ]
      : [
          "Write to us at support@westara.io if you have a question about this deletion or an invoice",
          "Visit westara.io if you want to come back",
        ],
    cannotTitle: "What you cannot do",
    cannot: [
      "Sign in to the old account",
      "Recover the deleted household or numbers",
      "Keep Open Banking, Radar, or household sharing from that account",
    ],
    returnLine: registrationEnabled
      ? "If you simply needed a cleaner start, you can open a new account when you are ready. Family wealth still belongs in one place."
      : "Westara is still here when the household picture should live in one place again. Write to support@westara.io if you would like to return.",
    ctaLabel,
    securityLine: requested
      ? "If you did not delete this account, reply to this email immediately."
      : "If you did not expect this, reply to this email immediately.",
    signOff: "— Westara",
  };
}

function buildDeCopy(input: {
  kind: AccountDeleteEmailKind;
  email: string;
  whenLabel: string;
  household: string | null;
  ctaLabel: string;
  registrationEnabled: boolean;
}): AccountDeleteEmailCopy {
  const { kind, email, whenLabel, household, ctaLabel, registrationEnabled } =
    input;
  const named = household ? `Der Haushalt ${household}` : "Der Haushalt";

  if (kind === "member_household") {
    return {
      subject: "Ein Westara-Haushalt, den du geteilt hast, wurde aufgelöst",
      preview:
        "Dieser Haushalt ist weg. Deine eigene Anmeldung funktioniert weiter",
      greeting: "Guten Tag,",
      intro: household
        ? `${named} auf Westara wurde am ${whenLabel} aufgelöst. Deine eigene Anmeldung funktioniert weiterhin.`
        : `Ein Westara-Haushalt, den du geteilt hast, wurde am ${whenLabel} aufgelöst. Deine eigene Anmeldung funktioniert weiterhin.`,
      happenedTitle: "Was geschehen ist",
      happened: [
        "Du hast diesen gemeinsamen Haushalt nicht mehr",
        "Mitnutzende haben diesen Haushalt nicht mehr",
      ],
      removedTitle: "Für dich entfernt",
      removed:
        "Nur der Zugang zu diesem Haushalt. Deine eigene Anmeldung, deine Depotumsätze, dein Budget und deine Konten bleiben.",
      keptTitle: null,
      kept: null,
      canTitle: "Was du tun kannst",
      can: [
        "Sich mit derselben E-Mail anmelden",
        "Bei Fragen an support@westara.io schreiben",
      ],
      cannotTitle: "Was du nicht tun kannst",
      cannot: [
        "Diesen Haushalt öffnen",
        "Die Haushaltsfreigabe aus diesem Haushalt behalten",
      ],
      returnLine: "Dein eigenes Westara-Konto bleibt unverändert.",
      ctaLabel,
      securityLine:
        "Falls du das nicht erwartet hast, antworte bitte sofort auf diese E-Mail.",
      signOff: "— Westara",
    };
  }

  if (kind === "ops_household" || kind === "self_household") {
    const requested = kind === "self_household";
    const intro = requested
      ? household
        ? `Hiermit bestätigen wir, dass du den Haushalt ${household} auf Westara am ${whenLabel} aufgelöst hast. Deine Anmeldung funktioniert weiterhin.`
        : `Hiermit bestätigen wir, dass du einen Westara-Haushalt, der dir gehörte, am ${whenLabel} aufgelöst hast. Deine Anmeldung funktioniert weiterhin.`
      : household
        ? `${named} auf Westara wurde am ${whenLabel} von Westara aufgelöst. Deine Anmeldung funktioniert weiterhin.`
        : `Ein Westara-Haushalt, der dir gehörte, wurde am ${whenLabel} von Westara aufgelöst. Deine Anmeldung funktioniert weiterhin.`;
    return {
      subject: "Dein Westara-Haushalt wurde aufgelöst",
      preview: "Dieser Haushalt ist weg. Deine Anmeldung funktioniert weiter",
      greeting: "Guten Tag,",
      intro,
      happenedTitle: "Was geschehen ist",
      happened: [
        "Die gemeinsame Haushaltsabrechnung für diesen Haushalt wurde gekündigt. Dafür entstehen keine weiteren Abbuchungen",
        "Mitnutzende haben diesen Haushalt nicht mehr",
      ],
      removedTitle: "Was endet",
      removed:
        "Die gemeinsame Haushaltsfreigabe und die Abrechnung für diesen Haushalt. Deine eigene Anmeldung, deine Depotumsätze, dein Budget und deine Konten bleiben.",
      keptTitle: "Weiterhin gespeichert, nur soweit gesetzlich nötig",
      kept: "Rechnungen und Zahlungsbelege (in der Regel 6–10 Jahre).",
      canTitle: "Was du tun kannst",
      can: [
        "Sich mit derselben E-Mail anmelden",
        "Bei Fragen zu diesem Haushalt oder zu einer Rechnung an support@westara.io schreiben",
      ],
      cannotTitle: "Was du nicht tun kannst",
      cannot: [
        "Diesen Haushalt öffnen",
        "Die Haushaltsfreigabe oder den Tarif dieses Haushalts behalten",
      ],
      returnLine: "Du kannst Westara mit derselben Anmeldung weiter nutzen.",
      ctaLabel,
      securityLine: requested
        ? "Falls du diesen Haushalt nicht selbst aufgelöst hast, antworte bitte sofort auf diese E-Mail."
        : "Falls du das nicht erwartet hast, antworte bitte sofort auf diese E-Mail.",
      signOff: "— Westara",
    };
  }

  const requested = kind === "self_account";
  return {
    subject: "Dein Westara-Konto wurde gelöscht",
    preview:
      "Anmeldung und Haushalt sind geschlossen. Der Tarif verlängert sich nicht",
    greeting: "Guten Tag,",
    intro: requested
      ? `Hiermit bestätigen wir, dass das Westara-Konto ${email} am ${whenLabel} dauerhaft gelöscht wurde.`
      : `Dein Westara-Konto ${email} wurde am ${whenLabel} von Westara geschlossen.`,
    happenedTitle: "Was geschehen ist",
    happened: [
      "Die Anmeldung funktioniert nicht mehr",
      "Jeder Haushalt, der dir gehörte, wurde aufgelöst. Mitnutzende haben diesen Haushalt nicht mehr",
      "Dein Solo- oder Family-Tarif wurde gekündigt. Dafür entstehen keine weiteren Abbuchungen",
    ],
    removedTitle: "Gelöscht",
    removed:
      "Bestände, Depotumsätze, Budget, Ist, Konten (verbunden und manuell), Bankverbindungen, Radar und KI-Verläufe. Das lässt sich nicht rückgängig machen.",
    keptTitle: "Weiterhin gespeichert, nur soweit gesetzlich nötig",
    kept: "Rechnungen und Zahlungsbelege (in der Regel 6–10 Jahre). Wir behalten kein Vermögensbild, um es später wiederherzustellen.",
    canTitle: "Was du tun kannst",
    can: registrationEnabled
      ? [
          "Jederzeit ein neues Westara-Konto eröffnen. Es ist leer",
          "Bei Fragen zu dieser Löschung oder zu einer Rechnung an support@westara.io schreiben",
        ]
      : [
          "Bei Fragen zu dieser Löschung oder zu einer Rechnung an support@westara.io schreiben",
          "westara.io besuchen, wenn du zurückkehren möchtest",
        ],
    cannotTitle: "Was du nicht tun kannst",
    cannot: [
      "Sich im alten Konto anmelden",
      "Den gelöschten Haushalt oder die Zahlen wiederherstellen",
      "Open Banking, Radar oder die Haushaltsfreigabe aus diesem Konto behalten",
    ],
    returnLine: registrationEnabled
      ? "Wenn du nur einen sauberen Neustart wolltest, kannst du ein neues Konto eröffnen, sobald du soweit bist. Familienvermögen gehört weiterhin an einen Ort."
      : "Westara bleibt erreichbar. Schreib an support@westara.io, wenn du zurückkehren möchtest.",
    ctaLabel,
    securityLine: requested
      ? "Falls du dieses Konto nicht selbst gelöscht hast, antworte bitte sofort auf diese E-Mail."
      : "Falls du das nicht erwartet hast, antworte bitte sofort auf diese E-Mail.",
    signOff: "— Westara",
  };
}

function bulletsHtml(items: readonly string[]): string {
  const lis = items
    .map(
      (item) =>
        `<li style="margin:0 0 8px 0;padding:0;">${escapeEmailHtml(item)}</li>`,
    )
    .join("");
  return `<ul style="margin:0 0 8px 0;padding:0 0 0 1.15rem;color:${WESTARA_EMAIL_LAYOUT.ink};">${lis}</ul>`;
}

function headingHtml(title: string): string {
  return `<p style="${WESTARA_EMAIL_STYLE.section}">${escapeEmailHtml(title)}</p>`;
}

export function buildAccountDeleteEmailHtml(input: {
  copy: AccountDeleteEmailCopy;
  ctaUrl: string;
  assetOrigin: string;
  legalFooterHtml?: string;
}): string {
  const { copy } = input;
  const cta = buildWestaraEmailCtaButtonHtml(input.ctaUrl, copy.ctaLabel);
  const ctaFallback = `<p style="${WESTARA_EMAIL_STYLE.whisper}"><a href="${escapeEmailAttr(input.ctaUrl)}" target="_blank" style="color:${WESTARA_EMAIL_LAYOUT.navy};text-decoration:underline;word-break:break-all;">${escapeEmailHtml(input.ctaUrl)}</a></p>`;
  const kept =
    copy.keptTitle && copy.kept
      ? `${headingHtml(copy.keptTitle)}${buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.kept))}`
      : "";
  const returnLine = copy.returnLine
    ? buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.returnLine))
    : "";

  return buildWestaraEmailDocumentHtml({
    assetOrigin: input.assetOrigin,
    align: "left",
    preheader: copy.preview,
    legalFooterHtml: input.legalFooterHtml,
    bodyHtml: `${buildWestaraEmailHeadlineHtml(copy.subject)}${buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.intro))}${headingHtml(copy.happenedTitle)}${bulletsHtml(copy.happened)}${headingHtml(copy.removedTitle)}${buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.removed))}${kept}${headingHtml(copy.canTitle)}${bulletsHtml(copy.can)}${headingHtml(copy.cannotTitle)}${bulletsHtml(copy.cannot)}${returnLine}${cta}${ctaFallback}<p style="${WESTARA_EMAIL_STYLE.whisper}">${escapeEmailHtml(copy.securityLine)}</p>`,
  });
}

export function buildAccountDeleteEmailText(input: {
  copy: AccountDeleteEmailCopy;
  ctaUrl: string;
  legalFooterText?: string;
}): string {
  const { copy } = input;
  const lines = [
    copy.greeting,
    "",
    copy.intro,
    "",
    copy.happenedTitle,
    ...copy.happened.map((item) => `• ${item}`),
    "",
    copy.removedTitle,
    copy.removed,
  ];
  if (copy.keptTitle && copy.kept) {
    lines.push("", copy.keptTitle, copy.kept);
  }
  lines.push(
    "",
    copy.canTitle,
    ...copy.can.map((item) => `• ${item}`),
    "",
    copy.cannotTitle,
    ...copy.cannot.map((item) => `• ${item}`),
  );
  if (copy.returnLine) {
    lines.push("", copy.returnLine);
  }
  lines.push(
    "",
    `${copy.ctaLabel}: ${input.ctaUrl}`,
    "",
    copy.securityLine,
    copy.signOff,
  );
  const footer = input.legalFooterText?.trim();
  if (footer) lines.push("", footer);
  return lines.join("\n");
}

export function buildAccountDeleteEmail(input: {
  kind: AccountDeleteEmailKind;
  locale: AccountDeleteEmailLocale;
  email: string;
  deletedAt: Date;
  householdName?: string | null;
  ctaUrl: string;
  assetOrigin: string;
  registrationEnabled: boolean;
  legalFooterHtml?: string;
  legalFooterText?: string;
}): { subject: string; html: string; text: string } {
  const copy = buildAccountDeleteEmailCopy({
    kind: input.kind,
    locale: input.locale,
    email: input.email,
    whenLabel: formatAccountDeleteWhen(input.deletedAt, input.locale),
    householdName: input.householdName,
    registrationEnabled: input.registrationEnabled,
  });
  return {
    subject: copy.subject,
    html: buildAccountDeleteEmailHtml({
      copy,
      ctaUrl: input.ctaUrl,
      assetOrigin: input.assetOrigin,
      legalFooterHtml: input.legalFooterHtml,
    }),
    text: buildAccountDeleteEmailText({
      copy,
      ctaUrl: input.ctaUrl,
      legalFooterText: input.legalFooterText,
    }),
  };
}
