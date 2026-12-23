/**
 * Pure copy for auth transactional emails (verify, magic link, existing-account
 * sign-up notice). Matches marketing catalog locales so inbox language follows
 * the funnel cookie.
 */

import {
  buildWestaraBrandedEmailHtml,
  buildWestaraEmailCtaButtonHtml,
  escapeEmailHtml,
} from "@captain/brand-shared";

import type { EmailLinkPurpose } from "@/lib/auth/email-link-handoff-shared";
import { notesVerifyParagraph } from "@/lib/captain/comms/email-notes-checkbox-shared";
import { givenDisplayName } from "@/lib/captain/profile/placeholder-name-shared";
import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type AuthVerifyEmailCopy = {
  subject: string;
  headline: string;
  /** `{email}` is filled at send time. */
  introHtml: string;
  ctaLabel: string;
  expiresHtml: string;
  ignoreHtml: string;
};

export type AuthMagicLinkEmailCopy = {
  subject: string;
  headline: string;
  /** `{email}` is filled at send time. */
  introHtml: string;
  ctaLabel: string;
  expiresHtml: string;
  ignoreHtml: string;
};

export type AuthExistingAccountEmailCopy = {
  subject: string;
  headline: string;
  introHtml: string;
  ctaLabel: string;
  expiresHtml: string;
};

const VERIFY: Record<AppRequestLocale, AuthVerifyEmailCopy> = {
  en: {
    subject: "Verify your Westara email",
    headline: "Confirm your email",
    introHtml: "Confirm {email} to finish setting up your account.",
    ctaLabel: "Verify email",
    expiresHtml: "This link expires in 24 hours.",
    ignoreHtml:
      "If you did not create a Westara account, you can ignore this email.",
  },
  de: {
    subject: "Westara-E-Mail bestätigen",
    headline: "E-Mail bestätigen",
    introHtml: "Bestätige {email}, um die Einrichtung abzuschließen.",
    ctaLabel: "E-Mail bestätigen",
    expiresHtml: "Dieser Link ist 24 Stunden gültig.",
    ignoreHtml:
      "Du hast kein Westara-Konto angelegt? Dann ignoriere diese E-Mail.",
  },
  es: {
    subject: "Confirme su correo de Westara",
    headline: "Confirme su correo",
    introHtml: "Confirme {email} para terminar de configurar la cuenta.",
    ctaLabel: "Confirmar correo",
    expiresHtml: "Este enlace caduca en 24 horas.",
    ignoreHtml:
      "Si usted no ha creado una cuenta de Westara, puede ignorar este correo.",
  },
  fr: {
    subject: "Confirmez votre e-mail Westara",
    headline: "Confirmez votre e-mail",
    introHtml: "Confirmez {email} pour terminer la création de votre compte.",
    ctaLabel: "Confirmer l’e-mail",
    expiresHtml: "Ce lien est valable 24 heures.",
    ignoreHtml:
      "Si vous n’avez pas créé de compte Westara, ignorez cet e-mail.",
  },
  it: {
    subject: "Confermi l’e-mail Westara",
    headline: "Confermi l’e-mail",
    introHtml:
      "Confermi {email} per completare la configurazione dell’account.",
    ctaLabel: "Conferma e-mail",
    expiresHtml: "Questo link scade tra 24 ore.",
    ignoreHtml:
      "Se non ha creato un account Westara, può ignorare questa e-mail.",
  },
  pt: {
    subject: "Confirme o seu e-mail Westara",
    headline: "Confirme o seu e-mail",
    introHtml: "Confirme {email} para terminar a configuração da conta.",
    ctaLabel: "Confirmar e-mail",
    expiresHtml: "Esta ligação expira em 24 horas.",
    ignoreHtml: "Se não criou uma conta Westara, pode ignorar este e-mail.",
  },
  nl: {
    subject: "Bevestig uw e-mailadres voor Westara",
    headline: "Bevestig uw e-mailadres",
    introHtml: "Bevestig {email} om uw account gereed te maken.",
    ctaLabel: "E-mail bevestigen",
    expiresHtml: "Deze link is 24 uur geldig.",
    ignoreHtml:
      "Heeft u geen Westara-account aangemaakt? Negeer dan deze e-mail.",
  },
  da: {
    subject: "Bekræft din e-mail til Westara",
    headline: "Bekræft din e-mail",
    introHtml: "Bekræft {email}, så din konto er klar.",
    ctaLabel: "Bekræft e-mail",
    expiresHtml: "Dette link er gyldigt i 24 timer.",
    ignoreHtml: "Har du ikke oprettet en Westara-konto? Så ignorér denne mail.",
  },
  pl: {
    subject: "Potwierdź adres e-mail w Westara",
    headline: "Potwierdź adres e-mail",
    introHtml: "Potwierdź {email}, aby konto było gotowe.",
    ctaLabel: "Potwierdź e-mail",
    expiresHtml: "Ten link jest ważny 24 godziny.",
    ignoreHtml: "Nie zakładałeś konta Westara? Zignoruj tę wiadomość.",
  },
  el: {
    subject: "Επιβεβαιώστε το e-mail σας για τη Westara",
    headline: "Επιβεβαιώστε το e-mail σας",
    introHtml:
      "Επιβεβαιώστε το {email} για να ολοκληρώσετε τη ρύθμιση του λογαριασμού.",
    ctaLabel: "Επιβεβαίωση e-mail",
    expiresHtml: "Αυτός ο σύνδεσμος ισχύει 24 ώρες.",
    ignoreHtml:
      "Αν δεν δημιουργήσατε λογαριασμό στη Westara, αγνοήστε αυτό το e-mail.",
  },
  ru: {
    subject: "Подтвердите почту в Westara",
    headline: "Подтвердите почту",
    introHtml: "Подтвердите {email}, чтобы закончить настройку аккаунта.",
    ctaLabel: "Подтвердить почту",
    expiresHtml: "Ссылка действует 24 часа.",
    ignoreHtml:
      "Если вы не создавали аккаунт Westara, проигнорируйте это письмо.",
  },
};

/**
 * Sign-in link mail. The lifetime sentence is 24 hours because EmailProvider
 * in config.ts does not set maxAge, so NextAuth keeps 24 * 60 * 60 seconds.
 */
const MAGIC: Record<
  AppRequestLocale,
  AuthMagicLinkEmailCopy & { setPasswordHtml: string }
> = {
  en: {
    subject: "Your Westara sign-in link",
    headline: "Your sign-in link",
    introHtml: "This link signs {email} in.",
    setPasswordHtml: "Afterwards you can set a new password.",
    ctaLabel: "Sign in now",
    expiresHtml: "This link is valid for 24 hours and works only once.",
    ignoreHtml: "If you did not request this, you can ignore this email.",
  },
  de: {
    subject: "Dein Anmeldelink für Westara",
    headline: "Dein Anmeldelink",
    introHtml: "Dieser Link meldet {email} an.",
    setPasswordHtml: "Danach kannst du ein neues Passwort festlegen.",
    ctaLabel: "Jetzt anmelden",
    expiresHtml: "Dieser Link ist 24 Stunden gültig und nur einmal nutzbar.",
    ignoreHtml: "Du hast das nicht angefordert? Dann ignoriere diese E-Mail.",
  },
  es: {
    subject: "Su enlace de acceso a Westara",
    headline: "Su enlace de acceso",
    introHtml: "Este enlace inicia la sesión de {email}.",
    setPasswordHtml: "Después puede definir una contraseña nueva.",
    ctaLabel: "Entrar ahora",
    expiresHtml: "Este enlace es válido 24 horas y solo funciona una vez.",
    ignoreHtml: "Si usted no lo ha pedido, ignore este correo.",
  },
  fr: {
    subject: "Votre lien de connexion Westara",
    headline: "Votre lien de connexion",
    introHtml: "Ce lien connecte {email}.",
    setPasswordHtml: "Vous pourrez ensuite définir un nouveau mot de passe.",
    ctaLabel: "Se connecter maintenant",
    expiresHtml:
      "Ce lien est valable 24 heures et ne fonctionne qu’une seule fois.",
    ignoreHtml: "Vous n’avez pas demandé cet e-mail ? Ignorez-le.",
  },
  it: {
    subject: "Il Suo link di accesso a Westara",
    headline: "Il Suo link di accesso",
    introHtml: "Questo link fa entrare {email}.",
    setPasswordHtml: "Poi può impostare una nuova password.",
    ctaLabel: "Accedi ora",
    expiresHtml: "Questo link è valido 24 ore e funziona una sola volta.",
    ignoreHtml: "Se non l’ha richiesto Lei, ignori questa e-mail.",
  },
  pt: {
    subject: "A sua ligação de acesso à Westara",
    headline: "A sua ligação de acesso",
    introHtml: "Esta ligação inicia a sessão de {email}.",
    setPasswordHtml: "Depois pode definir uma palavra-passe nova.",
    ctaLabel: "Entrar agora",
    expiresHtml: "Esta ligação é válida 24 horas e funciona uma só vez.",
    ignoreHtml: "Se não pediu isto, ignore este e-mail.",
  },
  nl: {
    subject: "Uw aanmeldlink voor Westara",
    headline: "Uw aanmeldlink",
    introHtml: "Deze link meldt {email} aan.",
    setPasswordHtml: "Daarna kunt u een nieuw wachtwoord instellen.",
    ctaLabel: "Nu aanmelden",
    expiresHtml: "Deze link is 24 uur geldig en werkt één keer.",
    ignoreHtml: "Heeft u dit niet aangevraagd? Negeer dan deze e-mail.",
  },
  da: {
    subject: "Dit loginlink til Westara",
    headline: "Dit loginlink",
    introHtml: "Dette link logger {email} ind.",
    setPasswordHtml: "Bagefter kan du vælge en ny adgangskode.",
    ctaLabel: "Log ind nu",
    expiresHtml: "Dette link er gyldigt i 24 timer og virker kun én gang.",
    ignoreHtml: "Har du ikke bedt om dette? Så ignorér mailen.",
  },
  pl: {
    subject: "Twój link do logowania w Westara",
    headline: "Twój link do logowania",
    introHtml: "Ten link loguje {email}.",
    setPasswordHtml: "Potem możesz ustawić nowe hasło.",
    ctaLabel: "Zaloguj się teraz",
    expiresHtml: "Ten link jest ważny 24 godziny i działa tylko raz.",
    ignoreHtml: "Nie prosiłeś o tę wiadomość? Zignoruj ją.",
  },
  el: {
    subject: "Ο σύνδεσμος σύνδεσής σας για τη Westara",
    headline: "Ο σύνδεσμος σύνδεσής σας",
    introHtml: "Αυτός ο σύνδεσμος συνδέει τον λογαριασμό {email}.",
    setPasswordHtml: "Μετά μπορείτε να ορίσετε νέο κωδικό.",
    ctaLabel: "Σύνδεση τώρα",
    expiresHtml:
      "Αυτός ο σύνδεσμος ισχύει 24 ώρες και λειτουργεί μόνο μία φορά.",
    ignoreHtml: "Δεν το ζητήσατε; Αγνοήστε αυτό το e-mail.",
  },
  ru: {
    subject: "Ваша ссылка для входа в Westara",
    headline: "Ваша ссылка для входа",
    introHtml: "Эта ссылка выполняет вход для {email}.",
    setPasswordHtml: "После этого вы можете задать новый пароль.",
    ctaLabel: "Войти сейчас",
    expiresHtml: "Ссылка действует 24 часа и срабатывает только один раз.",
    ignoreHtml: "Если вы этого не запрашивали, проигнорируйте письмо.",
  },
};

/**
 * First letter to an address without an account. The account opens when the
 * button on the next page is pressed, not when the letter is requested.
 */
const OPEN_ACCOUNT: Record<
  AppRequestLocale,
  Omit<AuthMagicLinkEmailCopy, "expiresHtml">
> = {
  en: {
    subject: "Confirm your email and get started",
    headline: "One click and you’re in",
    introHtml:
      "Confirm {email} to open your Westara account. No password needed.",
    ctaLabel: "Open my account",
    ignoreHtml:
      "If you did not request this, you can ignore this email. No account will be created.",
  },
  de: {
    subject: "Bestätige deine E-Mail und leg los",
    headline: "Ein Klick, und du bist drin",
    introHtml:
      "Bestätige {email}, dann ist dein Westara-Konto offen. Ein Passwort brauchst du nicht.",
    ctaLabel: "Konto öffnen",
    ignoreHtml:
      "Du hast das nicht angefordert? Dann ignoriere diese E-Mail. Es wird kein Konto angelegt.",
  },
  es: {
    subject: "Confirme su correo y empiece",
    headline: "Un clic y ya está dentro",
    introHtml:
      "Confirme {email} para abrir su cuenta de Westara. No necesita contraseña.",
    ctaLabel: "Abrir mi cuenta",
    ignoreHtml:
      "Si usted no lo ha pedido, ignore este correo. No se creará ninguna cuenta.",
  },
  fr: {
    subject: "Confirmez votre e-mail et commencez",
    headline: "Un clic et vous y êtes",
    introHtml:
      "Confirmez {email} pour ouvrir votre compte Westara. Aucun mot de passe n’est nécessaire.",
    ctaLabel: "Ouvrir mon compte",
    ignoreHtml:
      "Vous n’avez pas demandé cet e-mail ? Ignorez-le. Aucun compte ne sera créé.",
  },
  it: {
    subject: "Confermi la Sua e-mail e inizi",
    headline: "Un clic ed è dentro",
    introHtml:
      "Confermi {email} per aprire il Suo account Westara. Non serve una password.",
    ctaLabel: "Apri il mio account",
    ignoreHtml:
      "Se non l’ha richiesto Lei, ignori questa e-mail. Non verrà creato alcun account.",
  },
  pt: {
    subject: "Confirme o seu e-mail e comece",
    headline: "Um clique e já está",
    introHtml:
      "Confirme {email} para abrir a sua conta Westara. Não precisa de palavra-passe.",
    ctaLabel: "Abrir a minha conta",
    ignoreHtml:
      "Se não pediu isto, ignore este e-mail. Não será criada nenhuma conta.",
  },
  nl: {
    subject: "Bevestig uw e-mail en begin",
    headline: "Eén klik en u bent binnen",
    introHtml:
      "Bevestig {email} om uw Westara-account te openen. Een wachtwoord is niet nodig.",
    ctaLabel: "Mijn account openen",
    ignoreHtml:
      "Heeft u dit niet aangevraagd? Negeer dan deze e-mail. Er wordt geen account aangemaakt.",
  },
  da: {
    subject: "Bekræft din e-mail, og kom i gang",
    headline: "Ét klik, og du er inde",
    introHtml:
      "Bekræft {email} for at åbne din Westara-konto. Du behøver ingen adgangskode.",
    ctaLabel: "Åbn min konto",
    ignoreHtml:
      "Har du ikke bedt om dette? Så ignorér mailen. Der bliver ikke oprettet en konto.",
  },
  pl: {
    subject: "Potwierdź e-mail i zaczynaj",
    headline: "Jedno kliknięcie i gotowe",
    introHtml:
      "Potwierdź {email}, aby otworzyć konto Westara. Hasło nie jest potrzebne.",
    ctaLabel: "Otwórz konto",
    ignoreHtml:
      "To nie Ty? Zignoruj tę wiadomość. Konto nie zostanie założone.",
  },
  el: {
    subject: "Επιβεβαιώστε το e-mail σας και ξεκινήστε",
    headline: "Ένα κλικ και μπήκατε",
    introHtml:
      "Επιβεβαιώστε το {email} για να ανοίξετε τον λογαριασμό σας στη Westara. Δεν χρειάζεται κωδικός.",
    ctaLabel: "Άνοιγμα λογαριασμού",
    ignoreHtml:
      "Δεν το ζητήσατε; Αγνοήστε αυτό το e-mail. Δεν θα δημιουργηθεί λογαριασμός.",
  },
  ru: {
    subject: "Подтвердите почту и начните",
    headline: "Один клик, и вы внутри",
    introHtml:
      "Подтвердите {email}, чтобы открыть аккаунт Westara. Пароль не нужен.",
    ctaLabel: "Открыть аккаунт",
    ignoreHtml:
      "Если вы этого не запрашивали, проигнорируйте письмо. Аккаунт не будет создан.",
  },
};

const EXISTING: Record<AppRequestLocale, AuthExistingAccountEmailCopy> = {
  en: {
    subject: "You already have a Westara account",
    headline: "You already have an account",
    introHtml:
      "Someone tried to create a Westara account with this email. If that was you, sign in instead. If you forgot your password, use the email link on the sign-in page.",
    ctaLabel: "Sign in",
    expiresHtml: "If this was not you, you can ignore this message.",
  },
  de: {
    subject: "Du hast bereits ein Westara-Konto",
    headline: "Konto bereits vorhanden",
    introHtml:
      "Jemand hat versucht, mit dieser E-Mail ein Westara-Konto zu erstellen. Wenn du das warst, melde dich einfach an. Falls du das Passwort nicht mehr weißt, nutze den E-Mail-Link auf der Anmeldeseite.",
    ctaLabel: "Anmelden",
    expiresHtml:
      "Wenn du das nicht warst, kannst du diese Nachricht ignorieren.",
  },
  es: {
    subject: "Ya tiene una cuenta en Westara",
    headline: "Ya tiene una cuenta",
    introHtml:
      "Alguien intentó crear una cuenta de Westara con este correo. Si fue usted, inicie sesión. Si no recuerda la contraseña, use el enlace por correo en la página de inicio de sesión.",
    ctaLabel: "Iniciar sesión",
    expiresHtml: "Si no fue usted, puede ignorar este mensaje.",
  },
  fr: {
    subject: "Vous avez déjà un compte Westara",
    headline: "Vous avez déjà un compte",
    introHtml:
      "Quelqu’un a essayé de créer un compte Westara avec cet e-mail. Si c’était vous, connectez-vous. Si vous avez oublié votre mot de passe, utilisez le lien e-mail sur la page de connexion.",
    ctaLabel: "Se connecter",
    expiresHtml: "Si ce n’était pas vous, vous pouvez ignorer ce message.",
  },
  it: {
    subject: "Ha già un account Westara",
    headline: "Ha già un account",
    introHtml:
      "Qualcuno ha provato a creare un account Westara con questa e-mail. Se è stato lei, acceda. Se non ricorda la password, usi il link e-mail nella pagina di accesso.",
    ctaLabel: "Accedi",
    expiresHtml: "Se non è stato lei, può ignorare questo messaggio.",
  },
  pt: {
    subject: "Já tem uma conta Westara",
    headline: "Já tem uma conta",
    introHtml:
      "Alguém tentou criar uma conta Westara com este e-mail. Se foi você, inicie sessão. Se esqueceu a palavra-passe, use a ligação de e-mail na página de início de sessão.",
    ctaLabel: "Iniciar sessão",
    expiresHtml: "Se não foi você, pode ignorar esta mensagem.",
  },
  nl: {
    subject: "U heeft al een Westara-account",
    headline: "U heeft al een account",
    introHtml:
      "Iemand probeerde met dit e-mailadres een Westara-account aan te maken. Als u dat was, log dan in. Bent u uw wachtwoord vergeten, gebruik dan de e-maillink op de inlogpagina.",
    ctaLabel: "Inloggen",
    expiresHtml: "Als u dit niet was, kunt u dit bericht negeren.",
  },
  da: {
    subject: "Du har allerede en Westara-konto",
    headline: "Du har allerede en konto",
    introHtml:
      "Nogen forsøgte at oprette en Westara-konto med denne e-mail. Hvis det var dig, så log ind. Har du glemt adgangskoden, så brug e-maillinket på login-siden.",
    ctaLabel: "Log ind",
    expiresHtml: "Hvis det ikke var dig, kan du ignorere denne besked.",
  },
  pl: {
    subject: "Masz już konto w Westara",
    headline: "Masz już konto",
    introHtml:
      "Ktoś próbował utworzyć konto Westara z tym adresem e-mail. Jeśli to byłeś Ty, zaloguj się. Jeśli nie pamiętasz hasła, użyj linku e-mail na stronie logowania.",
    ctaLabel: "Zaloguj się",
    expiresHtml: "Jeśli to nie Ty, możesz zignorować tę wiadomość.",
  },
  el: {
    subject: "Έχετε ήδη λογαριασμό στη Westara",
    headline: "Έχετε ήδη λογαριασμό",
    introHtml:
      "Κάποιος προσπάθησε να δημιουργήσει λογαριασμό Westara με αυτό το e-mail. Αν ήσασταν εσείς, συνδεθείτε. Αν ξεχάσατε τον κωδικό, χρησιμοποιήστε τον σύνδεσμο e-mail στη σελίδα σύνδεσης.",
    ctaLabel: "Σύνδεση",
    expiresHtml: "Αν δεν ήσασταν εσείς, αγνοήστε αυτό το μήνυμα.",
  },
  ru: {
    subject: "У вас уже есть аккаунт Westara",
    headline: "Аккаунт уже есть",
    introHtml:
      "Кто-то попытался создать аккаунт Westara с этой почтой. Если это были вы — войдите. Если пароль забыт, используйте ссылку из письма на странице входа.",
    ctaLabel: "Войти",
    expiresHtml: "Если это были не вы, просто проигнорируйте это письмо.",
  },
};

const GREETING: Record<AppRequestLocale, string> = {
  en: "Hi {name},",
  de: "Hallo {name},",
  es: "Hola {name},",
  fr: "Bonjour {name},",
  it: "Buongiorno {name},",
  pt: "Olá {name},",
  nl: "Hallo {name},",
  da: "Hej {name},",
  pl: "Cześć {name},",
  el: "Γεια σας {name},",
  ru: "Здравствуйте, {name}!",
};

/**
 * Name for a mail greeting. Profile display name, then the auth name.
 * Email-derived labels stay out. A mailbox local-part is not a person's name.
 */
export function captainMailGreetingName(input: {
  displayName?: string | null;
  name?: string | null;
}): string | null {
  return (
    givenDisplayName(input.displayName) || givenDisplayName(input.name) || null
  );
}

/** Plain-text greeting. Empty when the name is blank. */
export function authEmailGreeting(locale: string, name: string): string {
  const safe = name.trim();
  if (!safe) return "";
  const template =
    locale in GREETING ? GREETING[locale as AppRequestLocale] : GREETING.en;
  return template.replaceAll("{name}", safe);
}

/** Fill `{email}` in a copy template. HTML mode escapes the address. */
export function applyAuthMailAddress(
  template: string,
  email: string | null | undefined,
  mode: "html" | "text",
): string {
  const raw = email?.trim() ?? "";
  if (!raw || !template.includes("{email}")) return template;
  const value = mode === "html" ? escapeEmailHtml(raw) : raw;
  return template.replaceAll("{email}", value);
}

export function authVerifyEmailCopy(
  locale: AppRequestLocale,
): AuthVerifyEmailCopy {
  return VERIFY[locale] ?? VERIFY.en;
}

/**
 * Account verification mail. The subject stays the service subject.
 * The notes paragraph is included only when the captain ticked the box.
 * It is not part of the intro: the sentence refers to the button above it,
 * so callers render `notesParagraph` under the CTA.
 */
export function composeAuthVerifyEmailCopy(
  locale: AppRequestLocale,
  options: { includeNotesParagraph: boolean; email?: string },
): AuthVerifyEmailCopy & { introText: string; notesParagraph: string } {
  const base = authVerifyEmailCopy(locale);
  const introHtml = applyAuthMailAddress(base.introHtml, options.email, "html");
  const introText = applyAuthMailAddress(base.introHtml, options.email, "text");
  if (!options.includeNotesParagraph) {
    return { ...base, introHtml, introText, notesParagraph: "" };
  }
  return {
    ...base,
    subject: base.subject,
    introHtml,
    introText,
    notesParagraph: notesVerifyParagraph(locale),
  };
}

/** One link, three letters: open an account, sign in, or set a new password. */
export function authMagicLinkEmailCopy(
  locale: AppRequestLocale,
  purpose: EmailLinkPurpose = "sign-in",
): AuthMagicLinkEmailCopy {
  const { setPasswordHtml, ...signIn } = MAGIC[locale] ?? MAGIC.en;
  if (purpose === "sign-up") {
    return {
      ...(OPEN_ACCOUNT[locale] ?? OPEN_ACCOUNT.en),
      expiresHtml: signIn.expiresHtml,
    };
  }
  if (purpose === "set-password") {
    return { ...signIn, introHtml: `${signIn.introHtml} ${setPasswordHtml}` };
  }
  return signIn;
}

export function authExistingAccountEmailCopy(
  locale: AppRequestLocale,
): AuthExistingAccountEmailCopy {
  return EXISTING[locale] ?? EXISTING.en;
}

/** Champagne gold CTA — shared brand lockup. */
export function buildAuthCtaButtonHtml(href: string, label: string): string {
  return buildWestaraEmailCtaButtonHtml(href, label);
}

/** Plain-text alternative for HTML-only auth mail (iCloud / Outlook). */
export function buildAuthEmailText(parts: {
  intro: string;
  verifyUrl: string;
  ctaLabel: string;
  expires: string;
  legalFooterText?: string;
  greeting?: string;
  ignore?: string;
}): string {
  const lines: string[] = [];
  const greeting = parts.greeting?.trim();
  if (greeting) lines.push(greeting, "");
  lines.push(
    parts.intro,
    "",
    `${parts.ctaLabel}: ${parts.verifyUrl}`,
    parts.expires,
  );
  const ignore = parts.ignore?.trim();
  if (ignore) lines.push("", ignore);
  const footer = parts.legalFooterText?.trim();
  if (footer) lines.push("", footer);
  return lines.join("\n");
}

/**
 * Branded email body. `assetOrigin` is required (product origin for mark URL).
 */
export function buildAuthEmailHtml(parts: {
  introHtml: string;
  ctaHtml: string;
  expiresHtml: string;
  /** Product origin for mark URL (e.g. NEXTAUTH_URL). */
  assetOrigin: string;
  legalFooterHtml?: string;
  headline?: string;
  /** Plain greeting. Rendered only when non-empty. */
  greeting?: string;
  /** Trusted ignore-if-not-you line, its own paragraph under the expiry. */
  ignoreHtml?: string;
}): string {
  const preheader = parts.introHtml
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return buildWestaraBrandedEmailHtml({
    assetOrigin: parts.assetOrigin,
    introHtml: parts.introHtml,
    ctaHtml: parts.ctaHtml,
    expiresHtml: parts.expiresHtml,
    legalFooterHtml: parts.legalFooterHtml,
    headline: parts.headline,
    greeting: parts.greeting,
    ignoreHtml: parts.ignoreHtml,
    preheader,
    align: "left",
  });
}
