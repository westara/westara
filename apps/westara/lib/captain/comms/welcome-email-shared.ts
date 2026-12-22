/**
 * E0 welcome mail — first letter after the address is confirmed.
 * Pure builder: {subject, html, text}. Sending lives in `welcome-email.ts`.
 * All 11 app locales are written out (formal ES/IT/FR/NL/PT/EL/RU).
 */

import {
  buildWestaraEmailCtaButtonHtml,
  buildWestaraEmailDocumentHtml,
  buildWestaraEmailHeadlineHtml,
  buildWestaraEmailParagraphHtml,
  escapeEmailHtml,
  WESTARA_EMAIL_LAYOUT,
  WESTARA_EMAIL_STYLE,
} from "@captain/brand-shared";
import { DEFAULT_MARKETING_LEGAL_OPERATOR } from "@captain/marketing-shared";

import { FUNNEL_TRIAL_DAYS } from "@/lib/analytics/funnel-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

type WelcomeStep = { title: string; text: string };

type WelcomeCopy = {
  subject: string;
  preheader: string;
  headline: string;
  /** Greeting with a name. `{name}` is replaced. */
  greetingNamed: string;
  greetingAnonymous: string;
  intro: string;
  steps: readonly [WelcomeStep, WelcomeStep, WelcomeStep];
  ctaLabel: string;
  trialLabel: string;
  /** `{days}` is replaced with the trial length. */
  trialText: string;
  signOffBrand: string;
  reason: string;
  privacy: string;
};

const WELCOME_COPY: Record<AppRequestLocale, WelcomeCopy> = {
  de: {
    subject: "Willkommen bei Westara – so siehst du, wo du stehst",
    preheader: "Dein Vermögen auf einen Blick, in drei Schritten.",
    headline: "Willkommen bei Westara",
    greetingNamed: "Hallo {name},",
    greetingAnonymous: "Hallo,",
    intro:
      "schön, dass du da bist. Wohlstand beginnt mit dem Wissen, wo du stehst. In drei Schritten siehst du es:",
    steps: [
      {
        title: "Erstes Konto anlegen.",
        text: "Girokonto, Depot oder Sparkonto, mit Stand von heute.",
      },
      {
        title: "Umsätze importieren.",
        text: "Als CSV- oder CAMT-Datei aus deinem Online-Banking.",
      },
      {
        title: "Alles auf einen Blick.",
        text: "Konten, Depot und weitere Werte ergeben dein Vermögen, Monat für Monat.",
      },
    ],
    ctaLabel: "Erstes Konto anlegen",
    trialLabel: "Deine Testphase:",
    trialText:
      "{days} Tage Solo, keine Zahlungsdaten. Danach geht es automatisch mit Kostenlos weiter. Du musst nichts kündigen.",
    signOffBrand: "Westara",
    reason:
      "Du bekommst diese E-Mail, weil du dich bei Westara registriert hast.",
    privacy: "Verschlüsselt · Gespeichert in Frankfurt (EU)",
  },
  en: {
    subject: "Welcome to Westara – see where you stand",
    preheader: "Your wealth at a glance, in three steps.",
    headline: "Welcome to Westara",
    greetingNamed: "Hi {name},",
    greetingAnonymous: "Hi,",
    intro:
      "glad you're here. Wealth starts with knowing where you stand. In three steps you'll see it:",
    steps: [
      {
        title: "Add your first account.",
        text: "Checking, brokerage or savings, with today's balance.",
      },
      {
        title: "Import transactions.",
        text: "As a CSV or CAMT file from your online banking.",
      },
      {
        title: "See it all at a glance.",
        text: "Accounts, brokerage and other assets add up to your net worth, month by month.",
      },
    ],
    ctaLabel: "Add your first account",
    trialLabel: "Your trial:",
    trialText:
      "{days} days of Solo, no payment details. After that you continue automatically on Free. There is nothing to cancel.",
    signOffBrand: "Westara",
    reason: "You're receiving this email because you signed up for Westara.",
    privacy: "Encrypted · Stored in Frankfurt (EU)",
  },
  fr: {
    subject: "Bienvenue sur Westara – voyez où vous en êtes",
    preheader: "Votre patrimoine en un coup d’œil, en trois étapes.",
    headline: "Bienvenue sur Westara",
    greetingNamed: "Bonjour {name},",
    greetingAnonymous: "Bonjour,",
    intro:
      "nous sommes ravis de vous accueillir. La richesse commence par savoir où l’on en est. En trois étapes, vous le verrez :",
    steps: [
      {
        title: "Ajoutez votre premier compte.",
        text: "Compte courant, compte-titres ou épargne, avec le solde du jour.",
      },
      {
        title: "Importez vos opérations.",
        text: "Sous forme de fichier CSV ou CAMT depuis votre banque en ligne.",
      },
      {
        title: "Tout en un coup d’œil.",
        text: "Comptes, titres et autres actifs forment votre patrimoine, mois après mois.",
      },
    ],
    ctaLabel: "Ajouter mon premier compte",
    trialLabel: "Votre période d’essai :",
    trialText:
      "{days} jours de Solo, sans données de paiement. Ensuite, vous passez automatiquement à l’offre Gratuite. Rien à résilier.",
    signOffBrand: "Westara",
    reason:
      "Vous recevez cet e-mail parce que vous vous êtes inscrit(e) sur Westara.",
    privacy: "Chiffré · Hébergé à Francfort (UE)",
  },
  es: {
    subject: "Bienvenido a Westara: vea dónde se encuentra",
    preheader: "Su patrimonio de un vistazo, en tres pasos.",
    headline: "Bienvenido a Westara",
    greetingNamed: "Hola, {name}:",
    greetingAnonymous: "Hola:",
    intro:
      "nos alegra tenerle aquí. La prosperidad empieza por saber dónde se encuentra. En tres pasos lo verá:",
    steps: [
      {
        title: "Añada su primera cuenta.",
        text: "Cuenta corriente, de valores o de ahorro, con el saldo de hoy.",
      },
      {
        title: "Importe sus movimientos.",
        text: "Como archivo CSV o CAMT desde su banca online.",
      },
      {
        title: "Todo de un vistazo.",
        text: "Cuentas, valores y otros activos forman su patrimonio, mes a mes.",
      },
    ],
    ctaLabel: "Añadir mi primera cuenta",
    trialLabel: "Su periodo de prueba:",
    trialText:
      "{days} días de Solo, sin datos de pago. Después continúa automáticamente con el plan Gratis. No tiene que cancelar nada.",
    signOffBrand: "Westara",
    reason: "Recibe este correo porque se ha registrado en Westara.",
    privacy: "Cifrado · Almacenado en Fráncfort (UE)",
  },
  it: {
    subject: "Benvenuto in Westara: veda a che punto è",
    preheader: "Il Suo patrimonio a colpo d’occhio, in tre passaggi.",
    headline: "Benvenuto in Westara",
    greetingNamed: "Gentile {name},",
    greetingAnonymous: "Gentile utente,",
    intro:
      "siamo lieti di darLe il benvenuto. Il benessere inizia sapendo a che punto si è. In tre passaggi lo vedrà:",
    steps: [
      {
        title: "Aggiunga il Suo primo conto.",
        text: "Conto corrente, deposito titoli o conto di risparmio, con il saldo di oggi.",
      },
      {
        title: "Importi i movimenti.",
        text: "Come file CSV o CAMT dal Suo home banking.",
      },
      {
        title: "Tutto a colpo d’occhio.",
        text: "Conti, titoli e altri beni formano il Suo patrimonio, mese dopo mese.",
      },
    ],
    ctaLabel: "Aggiungi il primo conto",
    trialLabel: "Il Suo periodo di prova:",
    trialText:
      "{days} giorni di Solo, senza dati di pagamento. Poi prosegue automaticamente con il piano Gratuito. Non deve disdire nulla.",
    signOffBrand: "Westara",
    reason: "Riceve questa e-mail perché si è registrato/a su Westara.",
    privacy: "Crittografato · Conservato a Francoforte (UE)",
  },
  nl: {
    subject: "Welkom bij Westara – zie waar u staat",
    preheader: "Uw vermogen in één oogopslag, in drie stappen.",
    headline: "Welkom bij Westara",
    greetingNamed: "Hallo {name},",
    greetingAnonymous: "Hallo,",
    intro:
      "fijn dat u er bent. Welvaart begint met weten waar u staat. In drie stappen ziet u het:",
    steps: [
      {
        title: "Voeg uw eerste rekening toe.",
        text: "Betaalrekening, beleggingsrekening of spaarrekening, met het saldo van vandaag.",
      },
      {
        title: "Importeer transacties.",
        text: "Als CSV- of CAMT-bestand uit uw internetbankieren.",
      },
      {
        title: "Alles in één oogopslag.",
        text: "Rekeningen, beleggingen en andere bezittingen vormen uw vermogen, maand na maand.",
      },
    ],
    ctaLabel: "Eerste rekening toevoegen",
    trialLabel: "Uw proefperiode:",
    trialText:
      "{days} dagen Solo, zonder betaalgegevens. Daarna gaat u automatisch verder met Gratis. U hoeft niets op te zeggen.",
    signOffBrand: "Westara",
    reason: "U ontvangt deze e-mail omdat u zich bij Westara heeft aangemeld.",
    privacy: "Versleuteld · Opgeslagen in Frankfurt (EU)",
  },
  pt: {
    subject: "Bem-vindo à Westara – veja onde está",
    preheader: "O seu património num relance, em três passos.",
    headline: "Bem-vindo à Westara",
    greetingNamed: "Olá, {name},",
    greetingAnonymous: "Olá,",
    intro:
      "é um prazer tê-lo connosco. A prosperidade começa por saber onde está. Em três passos verá:",
    steps: [
      {
        title: "Adicione a sua primeira conta.",
        text: "Conta à ordem, de títulos ou poupança, com o saldo de hoje.",
      },
      {
        title: "Importe movimentos.",
        text: "Como ficheiro CSV ou CAMT do seu homebanking.",
      },
      {
        title: "Tudo num relance.",
        text: "Contas, títulos e outros ativos formam o seu património, mês a mês.",
      },
    ],
    ctaLabel: "Adicionar a primeira conta",
    trialLabel: "O seu período experimental:",
    trialText:
      "{days} dias de Solo, sem dados de pagamento. Depois continua automaticamente no plano Gratuito. Não precisa de cancelar nada.",
    signOffBrand: "Westara",
    reason: "Recebe este e-mail porque se registou na Westara.",
    privacy: "Encriptado · Guardado em Frankfurt (UE)",
  },
  pl: {
    subject: "Witamy w Westara – zobacz, gdzie jesteś",
    preheader: "Twój majątek w jednym miejscu, w trzech krokach.",
    headline: "Witamy w Westara",
    greetingNamed: "Cześć {name},",
    greetingAnonymous: "Cześć,",
    intro:
      "cieszymy się, że jesteś z nami. Dobrobyt zaczyna się od wiedzy, gdzie jesteś. W trzech krokach to zobaczysz:",
    steps: [
      {
        title: "Dodaj pierwsze konto.",
        text: "Konto osobiste, maklerskie lub oszczędnościowe, z dzisiejszym saldem.",
      },
      {
        title: "Zaimportuj transakcje.",
        text: "Jako plik CSV lub CAMT z bankowości internetowej.",
      },
      {
        title: "Wszystko w jednym miejscu.",
        text: "Konta, inwestycje i inne aktywa tworzą Twój majątek, miesiąc po miesiącu.",
      },
    ],
    ctaLabel: "Dodaj pierwsze konto",
    trialLabel: "Twój okres próbny:",
    trialText:
      "{days} dni planu Solo, bez danych płatniczych. Potem automatycznie przechodzisz na plan Darmowy. Nie musisz niczego wypowiadać.",
    signOffBrand: "Westara",
    reason:
      "Otrzymujesz tę wiadomość, ponieważ zarejestrowałeś(-aś) się w Westara.",
    privacy: "Zaszyfrowane · Przechowywane we Frankfurcie (UE)",
  },
  da: {
    subject: "Velkommen til Westara – se, hvor du står",
    preheader: "Din formue på ét blik, i tre trin.",
    headline: "Velkommen til Westara",
    greetingNamed: "Hej {name},",
    greetingAnonymous: "Hej,",
    intro:
      "dejligt, at du er her. Velstand begynder med at vide, hvor du står. I tre trin ser du det:",
    steps: [
      {
        title: "Opret din første konto.",
        text: "Lønkonto, depot eller opsparing, med saldoen i dag.",
      },
      {
        title: "Importér posteringer.",
        text: "Som CSV- eller CAMT-fil fra din netbank.",
      },
      {
        title: "Alt på ét blik.",
        text: "Konti, depot og andre værdier udgør din formue, måned for måned.",
      },
    ],
    ctaLabel: "Opret første konto",
    trialLabel: "Din prøveperiode:",
    trialText:
      "{days} dage med Solo, uden betalingsoplysninger. Derefter fortsætter du automatisk på Gratis. Du skal ikke opsige noget.",
    signOffBrand: "Westara",
    reason: "Du modtager denne e-mail, fordi du har oprettet dig hos Westara.",
    privacy: "Krypteret · Gemt i Frankfurt (EU)",
  },
  el: {
    subject: "Καλώς ήρθατε στη Westara – δείτε πού βρίσκεστε",
    preheader: "Η περιουσία σας με μια ματιά, σε τρία βήματα.",
    headline: "Καλώς ήρθατε στη Westara",
    greetingNamed: "Γεια σας, {name},",
    greetingAnonymous: "Γεια σας,",
    intro:
      "χαιρόμαστε που είστε εδώ. Η ευημερία ξεκινά από το να ξέρετε πού βρίσκεστε. Σε τρία βήματα θα το δείτε:",
    steps: [
      {
        title: "Προσθέστε τον πρώτο σας λογαριασμό.",
        text: "Τρεχούμενο, επενδυτικό ή αποταμιευτικό, με το σημερινό υπόλοιπο.",
      },
      {
        title: "Εισαγάγετε κινήσεις.",
        text: "Ως αρχείο CSV ή CAMT από το e-banking σας.",
      },
      {
        title: "Όλα με μια ματιά.",
        text: "Λογαριασμοί, επενδύσεις και άλλα στοιχεία σχηματίζουν την περιουσία σας, μήνα με μήνα.",
      },
    ],
    ctaLabel: "Προσθήκη πρώτου λογαριασμού",
    trialLabel: "Η δοκιμαστική σας περίοδος:",
    trialText:
      "{days} ημέρες Solo, χωρίς στοιχεία πληρωμής. Μετά συνεχίζετε αυτόματα με το Δωρεάν. Δεν χρειάζεται να ακυρώσετε τίποτα.",
    signOffBrand: "Westara",
    reason: "Λαμβάνετε αυτό το email επειδή εγγραφήκατε στη Westara.",
    privacy: "Κρυπτογραφημένο · Αποθηκευμένο στη Φρανκφούρτη (ΕΕ)",
  },
  ru: {
    subject: "Добро пожаловать в Westara – узнайте, где вы сейчас",
    preheader: "Ваше состояние с первого взгляда, за три шага.",
    headline: "Добро пожаловать в Westara",
    greetingNamed: "Здравствуйте, {name}!",
    greetingAnonymous: "Здравствуйте!",
    intro:
      "Рады видеть вас. Благосостояние начинается с понимания, где вы сейчас. За три шага вы это увидите:",
    steps: [
      {
        title: "Добавьте первый счёт.",
        text: "Текущий, брокерский или сберегательный, с сегодняшним остатком.",
      },
      {
        title: "Импортируйте операции.",
        text: "Файлом CSV или CAMT из интернет-банка.",
      },
      {
        title: "Всё с первого взгляда.",
        text: "Счета, инвестиции и другие активы складываются в ваше состояние, месяц за месяцем.",
      },
    ],
    ctaLabel: "Добавить первый счёт",
    trialLabel: "Ваш пробный период:",
    trialText:
      "{days} дней тарифа Solo без платёжных данных. Затем вы автоматически перейдёте на Бесплатный тариф. Ничего отменять не нужно.",
    signOffBrand: "Westara",
    reason: "Вы получили это письмо, потому что зарегистрировались в Westara.",
    privacy: "Зашифровано · Хранится во Франкфурте (ЕС)",
  },
};

/** "<first name> & <first name>" of the operator partners (legal identity SSOT). */
export function welcomeE0SignOffNames(): string {
  return DEFAULT_MARKETING_LEGAL_OPERATOR.partners
    .map((partner) => partner.trim().split(/\s+/)[0] ?? "")
    .filter(Boolean)
    .join(" & ");
}

export function welcomeE0Copy(locale: AppRequestLocale): WelcomeCopy {
  return WELCOME_COPY[locale] ?? WELCOME_COPY.en;
}

export function welcomeE0AccountsUrl(appOrigin: string): string {
  return `${appOrigin.replace(/\/$/, "")}/accounts`;
}

function fill(template: string, key: string, value: string): string {
  return template.replace(`{${key}}`, value);
}

/**
 * Russian cardinal for "day": 1 день, 2 дня, 5 дней, 11 дней, 34 дня.
 * The copy template stays `{days} дней` so locale parity still sees `{days}`.
 */
function russianTrialDays(days: number): string {
  const n = Math.abs(Math.trunc(days));
  const mod10 = n % 10;
  const mod100 = n % 100;
  let word = "дней";
  if (mod10 === 1 && mod100 !== 11) word = "день";
  else if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) {
    word = "дня";
  }
  return `${n} ${word}`;
}

function trialLine(
  template: string,
  locale: AppRequestLocale,
  days: number,
): string {
  if (locale === "ru") {
    return template.replace("{days} дней", russianTrialDays(days));
  }
  return fill(template, "days", String(days));
}

const FONT = WESTARA_EMAIL_LAYOUT.fontFamily;

function stepsTableHtml(steps: WelcomeCopy["steps"]): string {
  const rows = steps
    .map((step, index) => {
      const number = `<td valign="top" style="padding:0 12px 12px 0;width:20px;font-family:${FONT};font-size:15px;line-height:1.65;font-weight:600;color:${WESTARA_EMAIL_LAYOUT.navy};">${index + 1}</td>`;
      const body = `<td valign="top" style="padding:0 0 12px 0;font-family:${FONT};font-size:15px;line-height:1.65;color:${WESTARA_EMAIL_LAYOUT.ink};"><b>${escapeEmailHtml(step.title)}</b> ${escapeEmailHtml(step.text)}</td>`;
      return `<tr>${number}${body}</tr>`;
    })
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 8px 0;">${rows}</table>`;
}

function trialBoxHtml(label: string, text: string): string {
  return `<div style="margin:8px 0 8px 0;padding:14px 16px;background:#F8F5EE;border-radius:8px;font-family:${FONT};font-size:14px;line-height:1.55;color:${WESTARA_EMAIL_LAYOUT.ink};"><b style="color:${WESTARA_EMAIL_LAYOUT.navy};">${escapeEmailHtml(label)}</b> ${escapeEmailHtml(text)}</div>`;
}

export function buildWelcomeE0Email(input: {
  /** Public product origin: serves `/brand/*` and hosts the CTA target. */
  appOrigin: string;
  locale: AppRequestLocale;
  name?: string | null;
  /** Add the Solo trial line. */
  trial: boolean;
  trialDays?: number;
  legalFooterHtml?: string;
  legalFooterText?: string;
}): { subject: string; html: string; text: string } {
  const copy = welcomeE0Copy(input.locale);
  const name = input.name?.trim() ?? "";
  const greeting = name
    ? fill(copy.greetingNamed, "name", name)
    : copy.greetingAnonymous;
  const accountsUrl = welcomeE0AccountsUrl(input.appOrigin);
  const trialText = trialLine(
    copy.trialText,
    input.locale,
    input.trialDays ?? FUNNEL_TRIAL_DAYS,
  );

  const trialHtml = input.trial ? trialBoxHtml(copy.trialLabel, trialText) : "";
  const bodyHtml = [
    buildWestaraEmailHeadlineHtml(copy.headline),
    buildWestaraEmailParagraphHtml(escapeEmailHtml(greeting)),
    buildWestaraEmailParagraphHtml(escapeEmailHtml(copy.intro)),
    stepsTableHtml(copy.steps),
    trialHtml,
    buildWestaraEmailCtaButtonHtml(accountsUrl, copy.ctaLabel),
    `<p style="${WESTARA_EMAIL_STYLE.body}margin-top:24px;">${escapeEmailHtml(welcomeE0SignOffNames())}<br /><span style="color:${WESTARA_EMAIL_LAYOUT.muted};">${escapeEmailHtml(copy.signOffBrand)}</span></p>`,
    buildWestaraEmailParagraphHtml(
      `${escapeEmailHtml(copy.reason)}<br />${escapeEmailHtml(copy.privacy)}`,
      "whisper",
    ),
  ].join("");

  const text = [
    greeting,
    "",
    copy.intro,
    "",
    ...copy.steps.map((step, i) => `${i + 1}. ${step.title} ${step.text}`),
    "",
    `${copy.ctaLabel}: ${accountsUrl}`,
    ...(input.trial ? ["", `${copy.trialLabel} ${trialText}`] : []),
    "",
    welcomeE0SignOffNames(),
    copy.signOffBrand,
    "",
    copy.reason,
    copy.privacy,
    ...(input.legalFooterText?.trim()
      ? ["", input.legalFooterText.trim()]
      : []),
  ].join("\n");

  return {
    subject: copy.subject,
    html: buildWestaraEmailDocumentHtml({
      assetOrigin: input.appOrigin,
      bodyHtml,
      legalFooterHtml: input.legalFooterHtml,
      align: "left",
      preheader: copy.preheader,
      lang: input.locale,
    }),
    text,
  };
}
