/**
 * Pure copy for notes DOI mail + public confirm / unsubscribe pages.
 * Inbox language follows the funnel cookie / stored consent locale.
 */

import type { AppRequestLocale } from "@/lib/i18n/app-request-locale-shared";

export type EmailNotesConfirmMailCopy = {
  subject: string;
  headline: string;
  introHtml: string;
  ctaLabel: string;
  expiresHtml: string;
};

export type EmailNotesResultCopy = {
  pageTitleConfirm: string;
  pageTitleUnsub: string;
  promptTitle: string;
  promptBody: string;
  promptCta: string;
  confirmTitle: string;
  confirmBody: string;
  alreadyTitle: string;
  alreadyBody: string;
  unsubTitle: string;
  unsubBody: string;
  unsubPromptTitle: string;
  unsubPromptBody: string;
  unsubPromptCta: string;
  invalidTitle: string;
  invalidBody: string;
  signIn: string;
};

const CONFIRM_MAIL: Record<AppRequestLocale, EmailNotesConfirmMailCopy> = {
  en: {
    subject: "Confirm notes from Westara",
    headline: "Confirm this address",
    introHtml:
      "You asked for occasional notes on family wealth, the product, and education. Confirm this address to receive them. If this was not you, ignore this email.",
    ctaLabel: "Confirm notes",
    expiresHtml: "This link expires in 7 days.",
  },
  de: {
    subject: "Notizen von Westara bestätigen",
    headline: "Adresse bestätigen",
    introHtml:
      "Sie möchten gelegentliche Notizen zu Vermögen, Produkt und Bildung. Bestätigen Sie diese Adresse, um sie zu erhalten. Falls das nicht Sie waren, ignorieren Sie diese E-Mail.",
    ctaLabel: "Notizen bestätigen",
    expiresHtml: "Dieser Link ist 7 Tage gültig.",
  },
  es: {
    subject: "Confirme las novedades de Westara",
    headline: "Confirme esta dirección",
    introHtml:
      "Pidió novedades ocasionales sobre patrimonio familiar, el producto y la educación. Confirme esta dirección para recibirlas. Si no fue usted, ignore este correo.",
    ctaLabel: "Confirmar novedades",
    expiresHtml: "Este enlace caduca en 7 días.",
  },
  fr: {
    subject: "Confirmez votre inscription aux e-mails Westara",
    headline: "Confirmez cette adresse",
    introHtml:
      "Vous avez demandé à recevoir, de temps à autre, des e-mails sur le patrimoine familial, le produit et l’éducation. Confirmez cette adresse pour les recevoir. Si ce n’était pas vous, ignorez cet e-mail.",
    ctaLabel: "Confirmer l’inscription",
    expiresHtml: "Ce lien est valable 7 jours.",
  },
  it: {
    subject: "Confermi le novità di Westara",
    headline: "Confermi questo indirizzo",
    introHtml:
      "Ha chiesto novità occasionali su patrimonio familiare, prodotto e formazione. Confermi questo indirizzo per riceverle. Se non è stata lei, ignori questa e-mail.",
    ctaLabel: "Conferma novità",
    expiresHtml: "Questo link scade tra 7 giorni.",
  },
  pt: {
    subject: "Confirme as mensagens da Westara",
    headline: "Confirme este endereço",
    introHtml:
      "Pediu mensagens de vez em quando sobre património familiar, o produto e contexto. Confirme este endereço para as receber. Se não foi você, ignore este e-mail.",
    ctaLabel: "Confirmar mensagens",
    expiresHtml: "Esta ligação é válida 7 dias.",
  },
  nl: {
    subject: "Bevestig berichten van Westara",
    headline: "Bevestig dit adres",
    introHtml:
      "U vroeg om af en toe berichten over gezinsvermogen, het product en achtergrond. Bevestig dit adres om ze te ontvangen. Was u dit niet, negeer deze e-mail.",
    ctaLabel: "Berichten bevestigen",
    expiresHtml: "Deze link is 7 dagen geldig.",
  },
  da: {
    subject: "Bekræft beskeder fra Westara",
    headline: "Bekræft denne adresse",
    introHtml:
      "Du bad om af og til at få beskeder om husstandsformue, produktet og baggrund. Bekræft denne adresse for at modtage dem. Hvis det ikke var dig, så ignorér denne mail.",
    ctaLabel: "Bekræft beskeder",
    expiresHtml: "Dette link er gyldigt i 7 dage.",
  },
  pl: {
    subject: "Potwierdź wiadomości Westara",
    headline: "Potwierdź ten adres",
    introHtml:
      "Poprosiłeś o okazjonalne wiadomości o majątku domowym, produkcie i tle. Potwierdź ten adres, aby je otrzymywać. Jeśli to nie Ty, zignoruj tę wiadomość.",
    ctaLabel: "Potwierdź wiadomości",
    expiresHtml: "Ten link jest ważny 7 dni.",
  },
  el: {
    subject: "Επιβεβαιώστε τα μηνύματα Westara",
    headline: "Επιβεβαιώστε αυτή τη διεύθυνση",
    introHtml:
      "Ζητήσατε περιστασιακά μηνύματα για οικογενειακή περιουσία, το προϊόν και το πλαίσιό του. Επιβεβαιώστε αυτή τη διεύθυνση για να τα λαμβάνετε. Αν δεν ήσασταν εσείς, αγνοήστε αυτό το e-mail.",
    ctaLabel: "Επιβεβαίωση μηνυμάτων",
    expiresHtml: "Αυτός ο σύνδεσμος ισχύει 7 ημέρες.",
  },
  ru: {
    subject: "Подтвердите письма Westara",
    headline: "Подтвердите этот адрес",
    introHtml:
      "Вы попросили иногда получать письма о семейном капитале, продукте и обучении. Подтвердите этот адрес, чтобы их получать. Если это были не вы, проигнорируйте письмо.",
    ctaLabel: "Подтвердить письма",
    expiresHtml: "Ссылка действует 7 дней.",
  },
};

const RESULT: Record<AppRequestLocale, EmailNotesResultCopy> = {
  en: {
    pageTitleConfirm: "Confirm notes",
    pageTitleUnsub: "Unsubscribe notes",
    promptTitle: "Confirm notes from Westara",
    promptBody:
      "You asked for occasional notes. Confirm this address to receive them",
    promptCta: "Confirm notes",
    confirmTitle: "Notes confirmed",
    confirmBody:
      "We will send occasional notes to this address. You can turn them off anytime in Profile",
    alreadyTitle: "Already confirmed",
    alreadyBody:
      "This address is already set to receive notes. Change that anytime in Profile",
    unsubPromptTitle: "Turn off notes?",
    unsubPromptBody:
      "You will stop getting notes from Westara. This does not delete your account",
    unsubPromptCta: "Turn off notes",
    unsubTitle: "Notes turned off",
    unsubBody:
      "You will not get notes from Westara. Turn them back on in Profile if you change your mind",
    invalidTitle: "This link is no longer valid",
    invalidBody:
      "The link expired or was already used. You can manage notes in Profile after you sign in",
    signIn: "Sign in",
  },
  de: {
    pageTitleConfirm: "Notizen bestätigen",
    pageTitleUnsub: "Notizen abmelden",
    promptTitle: "Notizen von Westara bestätigen",
    promptBody:
      "Sie möchten gelegentliche Notizen. Bestätigen Sie diese Adresse, um sie zu erhalten",
    promptCta: "Notizen bestätigen",
    confirmTitle: "Notizen bestätigt",
    confirmBody:
      "Wir senden gelegentliche Notizen an diese Adresse. Im Profil jederzeit abstellbar",
    alreadyTitle: "Bereits bestätigt",
    alreadyBody:
      "Diese Adresse erhält bereits Notizen. Im Profil jederzeit änderbar",
    unsubPromptTitle: "Notizen abbestellen?",
    unsubPromptBody:
      "Du erhältst dann keine Notizen mehr von Westara. Dein Konto bleibt",
    unsubPromptCta: "Notizen abbestellen",
    unsubTitle: "Notizen aus",
    unsubBody:
      "Du erhältst keine Notizen von Westara. Im Profil wieder einschaltbar",
    invalidTitle: "Dieser Link gilt nicht mehr",
    invalidBody:
      "Der Link ist abgelaufen oder wurde schon genutzt. Du kannst Notizen nach der Anmeldung im Profil verwalten",
    signIn: "Anmelden",
  },
  es: {
    pageTitleConfirm: "Confirmar novedades",
    pageTitleUnsub: "Cancelar novedades",
    promptTitle: "Confirme las novedades de Westara",
    promptBody:
      "Pidió novedades ocasionales. Confirme esta dirección para recibirlas",
    promptCta: "Confirmar novedades",
    confirmTitle: "Novedades confirmadas",
    confirmBody:
      "Enviaremos novedades ocasionales a esta dirección. Puede desactivarlas cuando quiera en Perfil",
    alreadyTitle: "Ya confirmado",
    alreadyBody:
      "Esta dirección ya recibe novedades. Cámbielo cuando quiera en Perfil",
    unsubPromptTitle: "¿Desactivar las novedades?",
    unsubPromptBody:
      "Dejará de recibir novedades de Westara. Su cuenta no se elimina",
    unsubPromptCta: "Desactivar novedades",
    unsubTitle: "Novedades desactivadas",
    unsubBody:
      "No recibirá novedades de Westara. Puede volver a activarlas en Perfil",
    invalidTitle: "Este enlace ya no es válido",
    invalidBody:
      "El enlace caducó o ya se usó. Gestione las novedades en Perfil tras iniciar sesión",
    signIn: "Iniciar sesión",
  },
  fr: {
    pageTitleConfirm: "Confirmer l’inscription",
    pageTitleUnsub: "Se désinscrire",
    promptTitle: "Confirmez les e-mails Westara",
    promptBody:
      "Vous avez demandé à recevoir, de temps à autre, des e-mails. Confirmez cette adresse pour les recevoir",
    promptCta: "Confirmer l’inscription",
    confirmTitle: "Inscription confirmée",
    confirmBody:
      "Nous enverrons de temps à autre des e-mails à cette adresse. Vous pouvez les désactiver à tout moment dans le profil",
    alreadyTitle: "Déjà confirmé",
    alreadyBody:
      "Cette adresse reçoit déjà ces e-mails. Modifiez cela à tout moment dans le profil",
    unsubPromptTitle: "Se désinscrire ?",
    unsubPromptBody:
      "Vous ne recevrez plus les e-mails Westara. Votre compte reste",
    unsubPromptCta: "Se désinscrire",
    unsubTitle: "Inscription annulée",
    unsubBody:
      "Vous ne recevrez plus d’e-mails Westara. Réactivez-les dans le profil si vous changez d’avis",
    invalidTitle: "Ce lien n’est plus valable",
    invalidBody:
      "Le lien a expiré ou a déjà été utilisé. Gérez ces e-mails dans le profil après connexion",
    signIn: "Se connecter",
  },
  it: {
    pageTitleConfirm: "Conferma novità",
    pageTitleUnsub: "Disiscrizione novità",
    promptTitle: "Confermi le novità di Westara",
    promptBody:
      "Ha chiesto novità occasionali. Confermi questo indirizzo per riceverle",
    promptCta: "Conferma novità",
    confirmTitle: "Novità confermate",
    confirmBody:
      "Invieremo novità occasionali a questo indirizzo. Può disattivarle in qualsiasi momento nel Profilo",
    alreadyTitle: "Già confermate",
    alreadyBody:
      "Questo indirizzo riceve già le novità. Può modificarlo in qualsiasi momento nel Profilo",
    unsubPromptTitle: "Disattivare le novità?",
    unsubPromptBody: "Non riceverà più novità da Westara. L'account resta",
    unsubPromptCta: "Disattiva novità",
    unsubTitle: "Novità disattivate",
    unsubBody:
      "Non riceverà più novità da Westara. Può riattivarle nel Profilo",
    invalidTitle: "Questo link non è più valido",
    invalidBody:
      "Il link è scaduto o è già stato usato. Gestisca le novità nel Profilo dopo l’accesso",
    signIn: "Accedi",
  },
  pt: {
    pageTitleConfirm: "Confirmar mensagens",
    pageTitleUnsub: "Cancelar mensagens",
    promptTitle: "Confirme as mensagens da Westara",
    promptBody:
      "Pediu mensagens de vez em quando. Confirme este endereço para as receber",
    promptCta: "Confirmar mensagens",
    confirmTitle: "Mensagens confirmadas",
    confirmBody:
      "Enviaremos mensagens de vez em quando para este endereço. Pode desligá-las a qualquer momento no Perfil",
    alreadyTitle: "Já confirmado",
    alreadyBody:
      "Este endereço já recebe mensagens. Altere isso a qualquer momento no Perfil",
    unsubPromptTitle: "Desligar as mensagens?",
    unsubPromptBody: "Deixa de receber mensagens da Westara. A conta mantém-se",
    unsubPromptCta: "Desligar mensagens",
    unsubTitle: "Mensagens desligadas",
    unsubBody:
      "Não receberá mensagens da Westara. Pode voltar a ligá-las no Perfil",
    invalidTitle: "Esta ligação já não é válida",
    invalidBody:
      "A ligação expirou ou já foi usada. Faça a gestão das mensagens no Perfil depois de iniciar sessão",
    signIn: "Iniciar sessão",
  },
  nl: {
    pageTitleConfirm: "Berichten bevestigen",
    pageTitleUnsub: "Berichten afmelden",
    promptTitle: "Bevestig berichten van Westara",
    promptBody:
      "U vroeg om af en toe berichten. Bevestig dit adres om ze te ontvangen",
    promptCta: "Berichten bevestigen",
    confirmTitle: "Berichten bevestigd",
    confirmBody:
      "We sturen af en toe berichten naar dit adres. U kunt ze altijd uitzetten in Profiel",
    alreadyTitle: "Al bevestigd",
    alreadyBody:
      "Dit adres ontvangt al berichten. U kunt dat altijd wijzigen in Profiel",
    unsubPromptTitle: "Berichten uitzetten?",
    unsubPromptBody:
      "U ontvangt dan geen berichten meer van Westara. Uw account blijft",
    unsubPromptCta: "Berichten uitzetten",
    unsubTitle: "Berichten uit",
    unsubBody:
      "U ontvangt geen berichten van Westara. Zet ze weer aan in Profiel als u van gedachten verandert",
    invalidTitle: "Deze link is niet meer geldig",
    invalidBody:
      "De link is verlopen of al gebruikt. Beheer berichten in Profiel nadat u bent ingelogd",
    signIn: "Inloggen",
  },
  da: {
    pageTitleConfirm: "Bekræft beskeder",
    pageTitleUnsub: "Afmeld beskeder",
    promptTitle: "Bekræft beskeder fra Westara",
    promptBody:
      "Du bad om af og til at få beskeder. Bekræft denne adresse for at modtage dem",
    promptCta: "Bekræft beskeder",
    confirmTitle: "Beskeder bekræftet",
    confirmBody:
      "Vi sender af og til beskeder til denne adresse. Du kan slå dem fra når som helst under Profil",
    alreadyTitle: "Allerede bekræftet",
    alreadyBody:
      "Denne adresse får allerede beskeder. Skift det når som helst under Profil",
    unsubPromptTitle: "Slå beskeder fra?",
    unsubPromptBody:
      "Du holder op med at få beskeder fra Westara. Kontoen bliver",
    unsubPromptCta: "Slå beskeder fra",
    unsubTitle: "Beskeder slået fra",
    unsubBody:
      "Du får ikke beskeder fra Westara. Slå dem til igen under Profil, hvis du skifter mening",
    invalidTitle: "Dette link gælder ikke længere",
    invalidBody:
      "Linket er udløbet eller allerede brugt. Administrer beskeder under Profil, når du er logget ind",
    signIn: "Log ind",
  },
  pl: {
    pageTitleConfirm: "Potwierdź wiadomości",
    pageTitleUnsub: "Wypisz wiadomości",
    promptTitle: "Potwierdź wiadomości Westara",
    promptBody:
      "Poprosiłeś o okazjonalne wiadomości. Potwierdź ten adres, aby je otrzymywać",
    promptCta: "Potwierdź wiadomości",
    confirmTitle: "Wiadomości potwierdzone",
    confirmBody:
      "Wyślemy okazjonalne wiadomości na ten adres. Możesz je wyłączyć w dowolnym momencie w Profilu",
    alreadyTitle: "Już potwierdzone",
    alreadyBody:
      "Ten adres już otrzymuje wiadomości. Zmień to w dowolnym momencie w Profilu",
    unsubPromptTitle: "Wyłączyć wiadomości?",
    unsubPromptBody:
      "Nie będziesz już dostawać wiadomości od Westara. Konto zostaje",
    unsubPromptCta: "Wyłącz wiadomości",
    unsubTitle: "Wiadomości wyłączone",
    unsubBody:
      "Nie będziesz otrzymywać wiadomości Westara. Włącz je ponownie w Profilu, jeśli zmienisz zdanie",
    invalidTitle: "Ten link już nie działa",
    invalidBody:
      "Link wygasł albo został już użyty. Wiadomościami zarządzasz w Profilu po zalogowaniu",
    signIn: "Zaloguj się",
  },
  el: {
    pageTitleConfirm: "Επιβεβαίωση μηνυμάτων",
    pageTitleUnsub: "Διαγραφή μηνυμάτων",
    promptTitle: "Επιβεβαιώστε τα μηνύματα Westara",
    promptBody:
      "Ζητήσατε περιστασιακά μηνύματα. Επιβεβαιώστε αυτή τη διεύθυνση για να τα λαμβάνετε",
    promptCta: "Επιβεβαίωση μηνυμάτων",
    confirmTitle: "Τα μηνύματα επιβεβαιώθηκαν",
    confirmBody:
      "Θα στέλνουμε περιστασιακά μηνύματα σε αυτή τη διεύθυνση. Μπορείτε να τα απενεργοποιήσετε ανά πάσα στιγμή στο Προφίλ",
    alreadyTitle: "Ήδη επιβεβαιωμένο",
    alreadyBody:
      "Αυτή η διεύθυνση λαμβάνει ήδη μηνύματα. Αλλάξτε το ανά πάσα στιγμή στο Προφίλ",
    unsubPromptTitle: "Απενεργοποίηση μηνυμάτων;",
    unsubPromptBody:
      "Δεν θα λαμβάνετε πλέον μηνύματα από τη Westara. Ο λογαριασμός μένει",
    unsubPromptCta: "Απενεργοποίηση",
    unsubTitle: "Τα μηνύματα απενεργοποιήθηκαν",
    unsubBody:
      "Δεν θα λαμβάνετε μηνύματα από τη Westara. Ενεργοποιήστε τα ξανά στο Προφίλ αν αλλάξετε γνώμη",
    invalidTitle: "Αυτός ο σύνδεσμος δεν ισχύει πλέον",
    invalidBody:
      "Ο σύνδεσμος έληξε ή χρησιμοποιήθηκε ήδη. Διαχειριστείτε τα μηνύματα στο Προφίλ μετά τη σύνδεση",
    signIn: "Σύνδεση",
  },
  ru: {
    pageTitleConfirm: "Подтвердить письма",
    pageTitleUnsub: "Отписаться от писем",
    promptTitle: "Подтвердите письма Westara",
    promptBody:
      "Вы попросили иногда получать письма. Подтвердите этот адрес, чтобы их получать",
    promptCta: "Подтвердить письма",
    confirmTitle: "Письма подтверждены",
    confirmBody:
      "Мы будем иногда писать на этот адрес. Отключить можно в любой момент в Профиле",
    alreadyTitle: "Уже подтверждено",
    alreadyBody:
      "Этот адрес уже получает письма. Изменить это можно в любой момент в Профиле",
    unsubPromptTitle: "Отключить письма?",
    unsubPromptBody:
      "Вы перестанете получать письма Westara. Учётная запись останется",
    unsubPromptCta: "Отключить письма",
    unsubTitle: "Письма отключены",
    unsubBody:
      "Вы не будете получать письма Westara. Включить снова можно в Профиле",
    invalidTitle: "Эта ссылка больше не действует",
    invalidBody:
      "Ссылка истекла или уже использована. Управлять письмами можно в Профиле после входа",
    signIn: "Войти",
  },
};

export function emailNotesConfirmMailCopy(
  locale: AppRequestLocale,
): EmailNotesConfirmMailCopy {
  return CONFIRM_MAIL[locale] ?? CONFIRM_MAIL.en;
}

export function emailNotesResultCopy(
  locale: AppRequestLocale,
): EmailNotesResultCopy {
  return RESULT[locale] ?? RESULT.en;
}

export type EmailNotesWelcomeMailCopy = {
  subject: string;
  headline: string;
  introHtml: string;
  ctaLabel: string;
  unsubHtml: string;
};

const WELCOME: Record<AppRequestLocale, EmailNotesWelcomeMailCopy> = {
  en: {
    subject: "Notes from Westara",
    headline: "You're on the list",
    introHtml:
      "You confirmed occasional notes. We will write when there is something useful — family wealth, the product, and education.",
    ctaLabel: "Open Westara",
    unsubHtml: "Unsubscribe anytime.",
  },
  de: {
    subject: "Notizen von Westara",
    headline: "Sie sind dabei",
    introHtml:
      "Sie haben gelegentliche Notizen bestätigt. Wir schreiben, wenn es etwas Nützliches gibt — Vermögen, Produkt und Bildung.",
    ctaLabel: "Westara öffnen",
    unsubHtml: "Abmelden jederzeit möglich.",
  },
  es: {
    subject: "Novedades de Westara",
    headline: "Ya está dentro",
    introHtml:
      "Confirmó las novedades ocasionales. Escribiremos cuando haya algo útil — patrimonio familiar, el producto y la educación.",
    ctaLabel: "Abrir Westara",
    unsubHtml: "Darse de baja cuando quiera.",
  },
  fr: {
    subject: "Vos e-mails Westara",
    headline: "C’est confirmé",
    introHtml:
      "Vous avez confirmé recevoir, de temps à autre, des e-mails utiles — patrimoine familial, produit et éducation.",
    ctaLabel: "Ouvrir Westara",
    unsubHtml: "Désinscription à tout moment.",
  },
  it: {
    subject: "Novità da Westara",
    headline: "Iscrizione confermata",
    introHtml:
      "Ha confermato le novità occasionali. Scriveremo quando c’è qualcosa di utile — patrimonio familiare, prodotto e formazione.",
    ctaLabel: "Apri Westara",
    unsubHtml: "Disiscrizione in qualsiasi momento.",
  },
  pt: {
    subject: "Mensagens da Westara",
    headline: "Está confirmado",
    introHtml:
      "Confirmou mensagens de vez em quando. Escrevemos quando houver algo útil — património, o produto e contexto.",
    ctaLabel: "Abrir Westara",
    unsubHtml: "Cancelar quando quiser.",
  },
  nl: {
    subject: "Berichten van Westara",
    headline: "U bent erbij",
    introHtml:
      "U hebt bevestigd af en toe berichten te willen. We schrijven wanneer er iets nuttigs is — gezinsvermogen, het product en achtergrond.",
    ctaLabel: "Westara openen",
    unsubHtml: "Altijd afmelden.",
  },
  da: {
    subject: "Beskeder fra Westara",
    headline: "Du er med",
    introHtml:
      "Du har bekræftet, at du af og til vil have beskeder. Vi skriver, når der er noget nyttigt — husstandsformue, produktet og baggrund.",
    ctaLabel: "Åbn Westara",
    unsubHtml: "Afmeld når som helst.",
  },
  pl: {
    subject: "Wiadomości Westara",
    headline: "Jesteś na liście",
    introHtml:
      "Potwierdziłeś okazjonalne wiadomości. Napiszemy, gdy będzie coś przydatnego — majątek, produkt i tło.",
    ctaLabel: "Otwórz Westara",
    unsubHtml: "Wypisanie w każdej chwili.",
  },
  el: {
    subject: "Μηνύματα Westara",
    headline: "Είστε στη λίστα",
    introHtml:
      "Επιβεβαιώσατε περιστασιακά μηνύματα. Θα γράφουμε όταν υπάρχει κάτι χρήσιμο — περιουσία, το προϊόν και το πλαίσιό του.",
    ctaLabel: "Άνοιγμα Westara",
    unsubHtml: "Διαγραφή οποιαδήποτε στιγμή.",
  },
  ru: {
    subject: "Письма Westara",
    headline: "Вы в списке",
    introHtml:
      "Вы подтвердили письма. Мы напишем, когда будет что-то полезное — капитал, продукт и обучение.",
    ctaLabel: "Открыть Westara",
    unsubHtml: "Отписаться в любой момент.",
  },
};

export function emailNotesWelcomeMailCopy(
  locale: AppRequestLocale,
): EmailNotesWelcomeMailCopy {
  return WELCOME[locale] ?? WELCOME.en;
}

/** CTA + one-click unsub chrome for operator-authored drafts. */
export function emailNotesDraftChromeCopy(locale: AppRequestLocale): {
  ctaLabel: string;
  unsubHtml: string;
} {
  const welcome = emailNotesWelcomeMailCopy(locale);
  return { ctaLabel: welcome.ctaLabel, unsubHtml: welcome.unsubHtml };
}
