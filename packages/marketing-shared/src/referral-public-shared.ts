/**
 * Phase 1 referral ("Westara empfehlen"): share link.
 * Reward sentences ship for every locale. Callers pass `rewardsOn`.
 * The default is off, so prepared share and the landing stay silent.
 * The code is Crockford base32 without 0/O/1/I/L/U. It carries no name,
 * email, or account id. Callers pass random bytes; this module does not
 * read the device, the network, or the environment.
 */

export const REFERRAL_CODE_ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ";
export const REFERRAL_CODE_LENGTH = 8;

const REFERRAL_CODE_RE = /^[23456789ABCDEFGHJKMNPQRSTVWXYZ]{6,8}$/;
const REFERRAL_LOCALES = [
  "da",
  "de",
  "el",
  "en",
  "es",
  "fr",
  "it",
  "nl",
  "pl",
  "pt",
  "ru",
] as const;

export type ReferralLocale = (typeof REFERRAL_LOCALES)[number];

const ACCEPT_LIMIT =
  Math.floor(256 / REFERRAL_CODE_ALPHABET.length) *
  REFERRAL_CODE_ALPHABET.length;

export function normalizeReferralCode(
  value: string | null | undefined,
): string | null {
  const normalized = value?.trim().toUpperCase() ?? "";
  if (!REFERRAL_CODE_RE.test(normalized)) return null;
  return normalized;
}

/** Map CSPRNG bytes to a code. Returns null when the buffer is too short. */
export function referralCodeFromBytes(bytes: Uint8Array): string | null {
  let out = "";
  for (const byte of bytes) {
    if (byte >= ACCEPT_LIMIT) continue;
    out += REFERRAL_CODE_ALPHABET[byte % REFERRAL_CODE_ALPHABET.length] ?? "";
    if (out.length === REFERRAL_CODE_LENGTH) return out;
  }
  return null;
}

/** Drop a campaign `ref` when it is itself a referral code. */
export function campaignRefWithoutReferralCode(
  ref: string | null | undefined,
): string | null {
  if (!ref) return null;
  if (normalizeReferralCode(ref)) return null;
  return ref;
}

export function referralShareUrl(
  marketingOrigin: string,
  code: string,
): string {
  const origin = marketingOrigin.replace(/\/$/, "");
  const normalized = normalizeReferralCode(code);
  if (!origin || !normalized) return origin;
  return `${origin}/einladung?ref=${encodeURIComponent(normalized.toLowerCase())}`;
}

export function referralMailtoUrl(subject: string, body: string): string {
  return `mailto:?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
}

export function referralWhatsAppUrl(text: string): string {
  return `https://wa.me/?text=${encodeURIComponent(text)}`;
}

const SHARE_SUBJECT: Record<ReferralLocale, string> = {
  da: "Westara",
  de: "Westara",
  el: "Westara",
  en: "Westara",
  es: "Westara",
  fr: "Westara",
  it: "Westara",
  nl: "Westara",
  pl: "Westara",
  pt: "Westara",
  ru: "Westara",
};

/** Friend-to-friend suggestion. The sender edits it before it leaves their app. */
const SHARE_TEXT: Record<ReferralLocale, string> = {
  da: "Jeg bruger Westara til at holde styr på vores husholdningsøkonomi. Kig forbi, hvis du har lyst: {link}",
  de: "Ich nutze Westara, um unsere Haushaltsfinanzen im Blick zu behalten. Schau es dir gern an: {link}",
  el: "Χρησιμοποιώ το Westara για να έχω εικόνα των οικονομικών του νοικοκυριού μας. Ρίξε μια ματιά αν θέλεις: {link}",
  en: "I use Westara to keep track of our household finances. Have a look if you like: {link}",
  es: "Uso Westara para llevar las finanzas de nuestro hogar. Échale un vistazo si quieres: {link}",
  fr: "J'utilise Westara pour suivre les finances de notre foyer. Jette un œil si tu veux : {link}",
  it: "Uso Westara per tenere d'occhio le finanze di casa. Dacci un'occhiata se ti va: {link}",
  nl: "Ik gebruik Westara om onze huishoudfinanciën in de gaten te houden. Kijk gerust eens: {link}",
  pl: "Korzystam z Westary, żeby ogarniać finanse naszego gospodarstwa. Zajrzyj, jeśli chcesz: {link}",
  pt: "Uso o Westara para acompanhar as finanças da nossa casa. Dá uma olhada se quiseres: {link}",
  ru: "Я пользуюсь Westara, чтобы держать финансы нашего дома в порядке. Загляни, если хочешь: {link}",
};

/**
 * Appended after `SHARE_TEXT` only when the caller passes `rewardsOn`.
 * Friend-to-friend register (DE du). No `{link}` placeholder.
 */
export const SHARE_TEXT_REWARD_LINE: Record<ReferralLocale, string> = {
  da: "Hvis du tilmelder dig via mit link og betaler dit første abonnement, får vi begge én måned krediteret.",
  de: "Wenn du dich über meinen Link anmeldest und dein erstes Abo bezahlst, bekommen wir beide einen Monat gutgeschrieben.",
  el: "Αν εγγραφείς με τον σύνδεσμό μου και πληρώσεις την πρώτη συνδρομή, παίρνουμε και οι δύο έναν μήνα πίστωση.",
  en: "If you sign up through my link and pay for your first subscription, we both get one month credited.",
  es: "Si te registras con mi enlace y pagas tu primera suscripción, los dos recibimos un mes de crédito.",
  fr: "Si tu t'inscris via mon lien et que tu paies ton premier abonnement, on reçoit tous les deux un mois de crédit.",
  it: "Se ti iscrivi con il mio link e paghi il tuo primo abbonamento, riceviamo entrambi un mese di credito.",
  nl: "Als je je via mijn link aanmeldt en je eerste abonnement betaalt, krijgen we allebei een maand tegoed.",
  pl: "Jeśli zarejestrujesz się przez mój link i opłacisz pierwszą subskrypcję, oboje dostaniemy miesiąc środków na koncie.",
  pt: "Se te registares pelo meu link e pagares a primeira subscrição, recebemos os dois um mês de crédito.",
  ru: "Если ты зарегистрируешься по моей ссылке и оплатишь первую подписку, мы оба получим зачёт на один месяц.",
};

export function referralLocale(
  locale: string | null | undefined,
): ReferralLocale {
  const base = locale?.trim().toLowerCase().split("-")[0] ?? "";
  if ((REFERRAL_LOCALES as readonly string[]).includes(base)) {
    return base as ReferralLocale;
  }
  return "en";
}

export function referralShareMessage(
  locale: string | null | undefined,
  link: string,
  rewardsOn = false,
): { subject: string; text: string } {
  const lang = referralLocale(locale);
  const text = SHARE_TEXT[lang].replace("{link}", link);
  return {
    subject: SHARE_SUBJECT[lang],
    text: rewardsOn ? `${text} ${SHARE_TEXT_REWARD_LINE[lang]}` : text,
  };
}

export type ReferralLandingCopy = {
  documentTitle: string;
  kicker: string;
  headline: string;
  sub: string;
  trust: string;
  transparency: string;
  cta: string;
  invalidNote: string;
};

const LANDING: Record<ReferralLocale, ReferralLandingCopy> = {
  de: {
    documentTitle: "Du wurdest zu Westara eingeladen · Westara Software",
    kicker: "Westara Software",
    headline: "Du wurdest zu Westara eingeladen.",
    sub: "34 Tage Solo testen, ohne Karte, danach Kostenlos",
    trust: "Hinter deinem Login",
    transparency:
      "Mit dem Einladungscode erfährt die Person, die dich eingeladen hat, nur, dass sich jemand über ihren Link angemeldet hat, nicht wer. Du kannst das Feld leeren.",
    cta: "Kostenlos starten",
    invalidNote:
      "Der Code ist nicht erkennbar. Du kannst dich trotzdem anmelden.",
  },
  en: {
    documentTitle: "You were invited to Westara · Westara Software",
    kicker: "Westara Software",
    headline: "You were invited to Westara.",
    sub: "Try Solo for 34 days, no card, then Free",
    trust: "Behind your sign-in",
    transparency:
      "With the invitation code, the person who invited you only learns that someone signed up through their link, not who. You can clear the field.",
    cta: "Start free",
    invalidNote: "This code is not recognised. You can still sign up.",
  },
  da: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Du er inviteret til Westara.",
    sub: "Prøv Solo i 34 dage, uden kort, derefter Gratis",
    trust: "Bag dit login",
    transparency:
      "Med invitationskoden erfarer den person, der inviterede dig, kun at nogen tilmeldte sig via linket, ikke hvem. Du kan tømme feltet.",
    cta: "Start gratis",
    invalidNote: "Koden genkendes ikke. Du kan stadig tilmelde dig.",
  },
  el: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Σας προσκάλεσαν στο Westara.",
    sub: "Δοκιμάστε το Solo για 34 ημέρες, χωρίς κάρτα, και μετά Δωρεάν",
    trust: "Πίσω από τη σύνδεσή σας",
    transparency:
      "Με τον κωδικό πρόσκλησης, το πρόσωπο που σας προσκάλεσε μαθαίνει μόνο ότι κάποιος εγγράφηκε μέσω του συνδέσμου του, όχι ποιος. Μπορείτε να αδειάσετε το πεδίο.",
    cta: "Έναρξη δωρεάν",
    invalidNote:
      "Ο κωδικός δεν αναγνωρίζεται. Μπορείτε παρ' όλα αυτά να εγγραφείτε.",
  },
  es: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Le han invitado a Westara.",
    sub: "Pruebe Solo 34 días, sin tarjeta, y después Gratis",
    trust: "Tras su acceso",
    transparency:
      "Con el código de invitación, la persona que le invitó solo sabe que alguien se registró a través de su enlace, no quién. Puede dejar el campo vacío.",
    cta: "Empezar gratis",
    invalidNote: "El código no se reconoce. Puede registrarse igualmente.",
  },
  fr: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Vous avez été invité sur Westara.",
    sub: "Essayez Solo pendant 34 jours, sans carte, puis Gratuit",
    trust: "Derrière votre connexion",
    transparency:
      "Avec le code d'invitation, la personne qui vous a invité sait seulement que quelqu'un s'est inscrit via son lien, pas qui. Vous pouvez vider le champ.",
    cta: "Commencer gratuitement",
    invalidNote:
      "Le code n'est pas reconnu. Vous pouvez tout de même vous inscrire.",
  },
  it: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "È stato invitato a Westara.",
    sub: "Provi Solo per 34 giorni, senza carta, poi Gratis",
    trust: "Dietro il suo accesso",
    transparency:
      "Con il codice di invito, la persona che La ha invitata sa solo che qualcuno si è registrato tramite il suo link, non chi. Può svuotare il campo.",
    cta: "Inizia gratis",
    invalidNote: "Il codice non è riconosciuto. Può comunque registrarsi.",
  },
  nl: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "U bent uitgenodigd voor Westara.",
    sub: "Probeer Solo 34 dagen, zonder kaart, daarna Gratis",
    trust: "Achter uw inlog",
    transparency:
      "Met de uitnodigingscode verneemt de persoon die u uitnodigde alleen dat iemand zich via de link heeft aangemeld, niet wie. U kunt het veld leegmaken.",
    cta: "Gratis starten",
    invalidNote: "De code wordt niet herkend. U kunt zich toch aanmelden.",
  },
  pl: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Zaproszono Państwa do Westara.",
    sub: "Wypróbujcie Solo przez 34 dni, bez karty, potem Bezpłatnie",
    trust: "Za Państwa logowaniem",
    transparency:
      "Przy kodzie zaproszenia osoba zapraszająca dowiaduje się tylko, że ktoś zarejestrował się przez jej link, a nie kto. Mogą Państwo wyczyścić pole.",
    cta: "Zacznij bezpłatnie",
    invalidNote:
      "Kod nie został rozpoznany. Mogą się Państwo mimo to zarejestrować.",
  },
  pt: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Foi convidado para o Westara.",
    sub: "Experimente o Solo durante 34 dias, sem cartão, depois Grátis",
    trust: "Por trás do seu início de sessão",
    transparency:
      "Com o código de convite, a pessoa que o convidou só fica a saber que alguém se registou através do link, não quem. Pode limpar o campo.",
    cta: "Começar grátis",
    invalidNote: "O código não é reconhecido. Pode na mesma criar a conta.",
  },
  ru: {
    documentTitle: "Westara Software",
    kicker: "Westara Software",
    headline: "Вас пригласили в Westara.",
    sub: "Попробуйте Solo 34 дня, без карты, затем Бесплатно",
    trust: "За вашим входом",
    transparency:
      "По коду приглашения пригласивший узнает только, что кто-то зарегистрировался по его ссылке, но не кто именно. Вы можете очистить поле.",
    cta: "Начать бесплатно",
    invalidNote: "Код не распознан. Вы всё равно можете зарегистрироваться.",
  },
};

/**
 * Invitee landing when rewards are on. `{termsUrl}` stays until the caller
 * substitutes a safe href.
 */
export const TRANSPARENCY_REWARDS: Record<ReferralLocale, string> = {
  da: "Med invitationskoden får den person, der inviterede dig, et tilgodehavende, når din første betaling har stået i 14 dage. Har personen kun inviteret én, kan vedkommende udlede din betaling af tilgodehavendet. Med koden gælder [Deltagelsesbetingelserne]({termsUrl}). Du kan tømme feltet.",
  de: "Mit dem Einladungscode erhält die Person, die dich eingeladen hat, eine Gutschrift, sobald deine erste Zahlung 14 Tage besteht. Hat sie nur eine Person eingeladen, kann sie daraus auf deine Zahlung schließen. Mit dem Code gelten die [Teilnahmebedingungen]({termsUrl}). Du kannst das Feld leeren.",
  el: "Με τον κωδικό πρόσκλησης, το πρόσωπο που σας προσκάλεσε λαμβάνει πίστωση όταν η πρώτη σας πληρωμή ισχύει για 14 ημέρες. Αν έχει προσκαλέσει μόνο ένα πρόσωπο, μπορεί να συμπεράνει την πληρωμή σας από αυτή την πίστωση. Με τον κωδικό ισχύουν οι [Όροι συμμετοχής]({termsUrl}). Μπορείτε να αδειάσετε το πεδίο.",
  en: "With the invitation code, the person who invited you receives a credit once your first payment has stood for 14 days. If they invited only one person, they may infer your payment from that credit. By using the code, the [Terms of participation]({termsUrl}) apply. You can clear the field.",
  es: "Con el código de invitación, la persona que le invitó recibe un crédito cuando su primer pago lleve 14 días firme. Si solo invitó a una persona, puede deducir su pago de ese crédito. Al usar el código se aplican las [Condiciones de participación]({termsUrl}). Puede dejar el campo vacío.",
  fr: "Avec le code d'invitation, la personne qui vous a invité reçoit un crédit dès que votre premier paiement est acquis depuis 14 jours. Si elle n'a invité qu'une seule personne, elle peut en déduire votre paiement. En utilisant le code, les [Conditions de participation]({termsUrl}) s'appliquent. Vous pouvez vider le champ.",
  it: "Con il codice di invito, la persona che La ha invitata riceve un credito quando il Suo primo pagamento è consolidato da 14 giorni. Se ha invitato una sola persona, può dedurre il Suo pagamento da quel credito. Usando il codice si applicano le [Condizioni di partecipazione]({termsUrl}). Può svuotare il campo.",
  nl: "Met de uitnodigingscode krijgt de persoon die u uitnodigde een tegoed zodra uw eerste betaling 14 dagen vaststaat. Heeft die persoon maar één iemand uitgenodigd, dan kan die uit het tegoed afleiden dat u hebt betaald. Met de code gelden de [Deelnamevoorwaarden]({termsUrl}). U kunt het veld leegmaken.",
  pl: "Przy kodzie zaproszenia osoba, która Państwa zaprosiła, otrzymuje środki na koncie, gdy Państwa pierwsza płatność utrzyma się przez 14 dni. Jeśli zaprosiła tylko jedną osobę, może z tych środków wywnioskować Państwa płatność. Z kodem obowiązują [Warunki udziału]({termsUrl}). Mogą Państwo wyczyścić pole.",
  pt: "Com o código de convite, a pessoa que o convidou recebe um crédito quando o seu primeiro pagamento se mantiver por 14 dias. Se tiver convidado apenas uma pessoa, pode deduzir o seu pagamento a partir desse crédito. Ao usar o código aplicam-se as [Condições de participação]({termsUrl}). Pode limpar o campo.",
  ru: "По коду приглашения пригласивший вас получает зачёт, когда ваш первый платёж продержится 14 дней. Если он пригласил только одного человека, он может сделать вывод о вашем платеже по этому зачёту. С кодом действуют [Условия участия]({termsUrl}). Вы можете очистить поле.",
};

export function transparencyRewards(locale: string | null | undefined): string {
  return TRANSPARENCY_REWARDS[referralLocale(locale)];
}

/** http(s) only. Anything else, including an empty value, becomes "#". */
export function referralSafeHref(value: string | null | undefined): string {
  const trimmed = value?.trim() ?? "";
  if (trimmed === "#") return "#";
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return "#";
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return "#";
  return url.href;
}

/** Marketing pages. Unset is on. Explicit false, 0, or no is off. */
export function referralRewardsPublicOn(
  raw: string | null | undefined,
): boolean {
  const value = raw?.trim().toLowerCase();
  return value !== "false" && value !== "0" && value !== "no";
}

export type ReferralSharerCopy = {
  documentTitle: string;
  kicker: string;
  headline: string;
  sub: string;
  youTitle: string;
  youBody: string;
  friendTitle: string;
  friendBody: string;
  stepsTitle: string;
  steps: readonly string[];
  example: string;
  cta: string;
  signUp: string;
  faq: readonly { question: string; answer: string }[];
};

const SHARER_ON: Record<"en" | "de", ReferralSharerCopy> = {
  en: {
    documentTitle: "Recommend Westara",
    kicker: "Recommend",
    headline: "One month for you. One month for them.",
    sub: "Share your link. When someone you invite pays within 90 days, you each get one month on the next invoice.",
    youTitle: "You get",
    youBody:
      "1 month of your plan, 14 days after their first payment. Up to 12 months in a calendar year.",
    friendTitle: "They get",
    friendBody: "1 month of their own plan, 14 days after that first payment.",
    stepsTitle: "How it works",
    steps: [
      "Share your link.",
      "They sign up with the code still in the field and pay within 90 days.",
      "You both get one month on the next invoice. No cash.",
    ],
    example: "Three friends who pay is three months. The year stops at 12.",
    cta: "Get my link",
    signUp: "Create an account",
    faq: [
      {
        question: "Who do I see?",
        answer: "A count. Not a name. They do not see who invited them.",
      },
      {
        question: "What if they open another link?",
        answer:
          "Nothing is stored in the browser. The code counts only if it is still in the field at signup.",
      },
    ],
  },
  de: {
    documentTitle: "Westara empfehlen",
    kicker: "Empfehlen",
    headline: "Ein Monat für dich. Ein Monat für die andere Person.",
    sub: "Teile deinen Link. Zahlt jemand innerhalb von 90 Tagen, bekommt ihr beide einen Monat auf die nächste Rechnung.",
    youTitle: "Du bekommst",
    youBody:
      "1 Monat deines Tarifs, 14 Tage nach der ersten Zahlung. Bis zu 12 Monate im Kalenderjahr.",
    friendTitle: "Die andere Person bekommt",
    friendBody:
      "1 Monat des eigenen Tarifs, 14 Tage nach dieser ersten Zahlung.",
    stepsTitle: "So funktioniert es",
    steps: [
      "Teile deinen Link.",
      "Die Person meldet sich an, der Code steht noch im Feld, und sie zahlt innerhalb von 90 Tagen.",
      "Ihr bekommt beide einen Monat auf die nächste Rechnung. Kein Bargeld.",
    ],
    example: "Drei zahlende Personen sind drei Monate. Das Jahr endet bei 12.",
    cta: "Meinen Link holen",
    signUp: "Konto anlegen",
    faq: [
      {
        question: "Wen sehe ich?",
        answer:
          "Eine Anzahl. Keinen Namen. Die Person sieht nicht, wer eingeladen hat.",
      },
      {
        question: "Was ist, wenn sie einen anderen Link öffnet?",
        answer:
          "Im Browser wird nichts gespeichert. Der Code zählt nur, wenn er bei der Anmeldung noch im Feld steht.",
      },
    ],
  },
};

const SHARER_OFF: Record<"en" | "de", ReferralSharerCopy> = {
  en: {
    ...SHARER_ON.en,
    headline: "Share Westara with someone you trust.",
    sub: "They set up accounts, a budget, and cash in one place. You see how many sign up, not who.",
    youTitle: "You see",
    youBody: "How many people sign up from your link.",
    friendTitle: "They get",
    friendBody: "A place for accounts, a budget, and cash.",
    steps: ["Share your link.", "They sign up.", "You see the count."],
    example: "",
    faq: SHARER_ON.en.faq,
  },
  de: {
    ...SHARER_ON.de,
    headline: "Teile Westara mit jemandem, dem du vertraust.",
    sub: "Die Person richtet Konten, Budget und Geld an einem Ort ein. Du siehst, wie viele sich anmelden, nicht wer.",
    youTitle: "Du siehst",
    youBody: "Wie viele sich über deinen Link anmelden.",
    friendTitle: "Die andere Person bekommt",
    friendBody: "Einen Ort für Konten, Budget und Geld.",
    steps: [
      "Teile deinen Link.",
      "Die Person meldet sich an.",
      "Du siehst die Anzahl.",
    ],
    example: "",
    faq: SHARER_ON.de.faq,
  },
};

export function referralSharerCopy(
  locale: string | null | undefined,
  options?: { rewardsOn?: boolean },
): ReferralSharerCopy {
  const lang = referralLocale(locale) === "de" ? "de" : "en";
  return options?.rewardsOn ? SHARER_ON[lang] : SHARER_OFF[lang];
}

export function referralLandingCopy(
  locale: string | null | undefined,
  options?: { rewardsOn?: boolean; termsUrl?: string | null },
): ReferralLandingCopy {
  const copy = LANDING[referralLocale(locale)];
  if (!options?.rewardsOn) return copy;
  const href = referralSafeHref(options.termsUrl);
  return {
    ...copy,
    transparency: transparencyRewards(locale).split("{termsUrl}").join(href),
  };
}

/** NextAuth stores `token|hash` in the existing CSRF cookie. */
export function referralCsrfTokenFromCookie(
  raw: string | null | undefined,
): string | null {
  if (!raw) return null;
  let decoded = raw;
  try {
    decoded = decodeURIComponent(raw);
  } catch {
    decoded = raw;
  }
  const token = decoded.split("|")[0]?.trim() ?? "";
  if (token.length < 8) return null;
  return token;
}

export function referralAttributionAllowed(input: {
  referrerHouseholdId: string;
  referredHouseholdId: string;
  referrerEmails: readonly string[];
  referredEmail: string | null | undefined;
}): boolean {
  if (!input.referrerHouseholdId || !input.referredHouseholdId) return false;
  if (input.referrerHouseholdId === input.referredHouseholdId) return false;
  const referred = input.referredEmail?.trim().toLowerCase() ?? "";
  if (!referred) return true;
  return !input.referrerEmails.some(
    (email) => email.trim().toLowerCase() === referred,
  );
}
