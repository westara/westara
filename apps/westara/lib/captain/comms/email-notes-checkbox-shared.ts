/**
 * Legal checkbox + account-verification paragraph for product notes (L-34).
 * DE / EN / RU are Legal-checked. The other locales are translations of EN
 * and stay LEGAL-REVIEW-PENDING until Legal signs them.
 *
 * The client may send a text key only. The server stores the catalog sentence
 * for the request locale and ignores any client-supplied wording.
 */

import {
  type AppRequestLocale,
  isAppRequestLocale,
} from "@/lib/i18n/app-request-locale-shared";

/** Matches `MARKETING_LEGAL_POLICY_VERSION` in marketing-shared. */
export const NOTES_PRIVACY_POLICY_VERSION = "2026-10-23";

/** Wire key the client may send. It does not select a different sentence. */
export const NOTES_CHECKBOX_TEXT_KEY = "notes-v2.checkbox";

export type NotesCopyLegalReview = "checked" | "LEGAL-REVIEW-PENDING";

export type NotesCheckboxCopy = {
  /** Verbatim catalog sentence. `[linkLabel]` is the privacy-policy link. */
  text: string;
  linkLabel: string;
  legalReview: NotesCopyLegalReview;
};

const CHECKBOX: Record<AppRequestLocale, NotesCheckboxCopy> = {
  de: {
    legalReview: "checked",
    linkLabel: "Datenschutzerklärung",
    text: "Ja, schick mir gelegentlich Notizen von Westara per E-Mail: Neuigkeiten zum Produkt, Tipps und Wissen rund ums Familienvermögen. Für mein Konto ist das nicht nötig. Ich kann mich jederzeit abmelden, im Profil oder über den Link in jeder E-Mail. Mehr dazu in der [Datenschutzerklärung].",
  },
  en: {
    legalReview: "checked",
    linkLabel: "privacy policy",
    text: "Yes, send me occasional notes from Westara by email: product news, tips and know-how on family wealth. This isn't needed for my account. I can unsubscribe at any time in my profile or with the link in every email. More in the [privacy policy].",
  },
  ru: {
    legalReview: "checked",
    linkLabel: "политике конфиденциальности",
    text: "Да, присылайте мне иногда заметки от Westara по электронной почте: новости продукта, советы и полезные материалы о семейных финансах. Для работы аккаунта это не требуется. Я могу отписаться в любой момент в профиле или по ссылке в каждом письме. Подробнее — в [политике конфиденциальности].",
  },
  // LEGAL-REVIEW-PENDING — translated from EN.
  es: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "política de privacidad",
    text: "Sí, envíame notas ocasionales de Westara por correo: novedades del producto, consejos y conocimiento sobre el patrimonio familiar. No hace falta para mi cuenta. Puedo darme de baja en cualquier momento en mi perfil o con el enlace de cada correo. Más en la [política de privacidad].",
  },
  fr: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "politique de confidentialité",
    text: "Oui, envoyez-moi de temps à autre des notes de Westara par e-mail : actualités du produit, conseils et savoir-faire sur le patrimoine familial. Ce n’est pas nécessaire pour mon compte. Je peux me désabonner à tout moment dans mon profil ou avec le lien de chaque e-mail. Plus dans la [politique de confidentialité].",
  },
  it: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "informativa sulla privacy",
    text: "Sì, inviatemi di tanto in tanto aggiornamenti da Westara via e-mail: novità sul prodotto, consigli e know-how sul patrimonio familiare. Non serve per il mio account. Posso disiscrivermi in qualsiasi momento nel profilo o con il link in ogni e-mail. Maggiori informazioni nell’[informativa sulla privacy].",
  },
  pt: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "política de privacidade",
    text: "Sim, enviem-me notas ocasionais da Westara por e-mail: novidades do produto, dicas e conhecimento sobre o património familiar. Isto não é necessário para a minha conta. Posso cancelar a qualquer momento no perfil ou com a ligação em cada e-mail. Mais na [política de privacidade].",
  },
  nl: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "privacybeleid",
    text: "Ja, stuur mij af en toe notities van Westara per e-mail: productnieuws, tips en kennis over gezinsvermogen. Dit is niet nodig voor mijn account. Ik kan me op elk moment afmelden in mijn profiel of via de link in elke e-mail. Meer in het [privacybeleid].",
  },
  da: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "privatlivspolitikken",
    text: "Ja, send mig af og til noter fra Westara på e-mail: produktnyheder, tips og viden om familieformue. Det er ikke nødvendigt for min konto. Jeg kan afmelde mig når som helst i min profil eller via linket i hver e-mail. Mere i [privatlivspolitikken].",
  },
  pl: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "polityce prywatności",
    text: "Tak, wysyłajcie mi czasem notatki od Westara e-mailem: nowości o produkcie, wskazówki i wiedzę o majątku rodzinnym. Nie jest to potrzebne do konta. Mogę zrezygnować w dowolnej chwili w profilu lub linkiem w każdym e-mailu. Więcej w [polityce prywatności].",
  },
  el: {
    legalReview: "LEGAL-REVIEW-PENDING",
    linkLabel: "πολιτική απορρήτου",
    text: "Ναι, στείλτε μου περιστασιακά σημειώσεις από τη Westara με e-mail: νέα προϊόντος, συμβουλές και γνώση για την οικογενειακή περιουσία. Δεν χρειάζεται για τον λογαριασμό μου. Μπορώ να διαγραφώ οποιαδήποτε στιγμή στο προφίλ ή με τον σύνδεσμο σε κάθε e-mail. Περισσότερα στην [πολιτική απορρήτου].",
  },
};

const VERIFY_PARAGRAPH: Record<AppRequestLocale, string> = {
  de: "Du hast außerdem gelegentliche Notizen von Westara angefordert. Wenn du deine E-Mail-Adresse über den Button oben bestätigst, bestätigst du damit auch diese Anmeldung. Ohne Bestätigung schicken wir dir keine Notizen. Abbestellen kannst du sie jederzeit in deinem Profil oder über den Link in jeder Notiz.",
  en: "You also asked for occasional notes from Westara. Confirming your email address with the button above also confirms that request. Without confirmation we won't send you any notes. You can turn them off any time in your profile or with the link in every note.",
  ru: "Вы также отметили, что хотите получать заметки от Westara. Подтверждая адрес электронной почты кнопкой выше, вы подтверждаете и эту подписку. Без подтверждения мы не будем присылать вам заметки. Отписаться можно в любой момент в профиле или по ссылке в каждой заметке.",
  // LEGAL-REVIEW-PENDING — translated from EN.
  es: "También pediste notas ocasionales de Westara. Al confirmar tu correo con el botón de arriba, confirmas también esta solicitud. Sin confirmación no te enviaremos notas. Puedes desactivarlas en cualquier momento en tu perfil o con el enlace de cada nota.",
  fr: "Vous avez aussi demandé des notes occasionnelles de Westara. Confirmer votre adresse e-mail avec le bouton ci-dessus confirme aussi cette demande. Sans confirmation, nous ne vous enverrons aucune note. Vous pouvez les désactiver à tout moment dans votre profil ou avec le lien de chaque note.",
  it: "Ha anche chiesto aggiornamenti occasionali da Westara. Confermare l’indirizzo e-mail con il pulsante sopra conferma anche questa richiesta. Senza conferma non invieremo aggiornamenti. Può disattivarli in qualsiasi momento nel profilo o con il link in ogni messaggio.",
  pt: "Também pediu notas ocasionais da Westara. Confirmar o seu e-mail com o botão acima confirma também este pedido. Sem confirmação não enviaremos notas. Pode desativá-las a qualquer momento no perfil ou com a ligação em cada nota.",
  nl: "U vroeg ook om af en toe notities van Westara. Het bevestigen van uw e-mailadres met de knop hierboven bevestigt ook dit verzoek. Zonder bevestiging sturen we u geen notities. U kunt ze op elk moment uitzetten in uw profiel of met de link in elke notitie.",
  da: "Du bad også om noter fra Westara af og til. Når du bekræfter din e-mail med knappen ovenfor, bekræfter du også denne anmodning. Uden bekræftelse sender vi dig ingen noter. Du kan slå dem fra når som helst i din profil eller med linket i hver note.",
  pl: "Poprosiłeś też o okazjonalne notatki od Westara. Potwierdzenie adresu e-mail przyciskiem powyżej potwierdza też tę prośbę. Bez potwierdzenia nie wyślemy notatek. Możesz je wyłączyć w dowolnym momencie w profilu lub linkiem w każdej notatce.",
  el: "Ζητήσατε επίσης περιστασιακές σημειώσεις από τη Westara. Η επιβεβαίωση του e-mail με το κουμπί παραπάνω επιβεβαιώνει και αυτό το αίτημα. Χωρίς επιβεβαίωση δεν θα σας στέλνουμε σημειώσεις. Μπορείτε να τις απενεργοποιήσετε οποιαδήποτε στιγμή στο προφίλ ή με τον σύνδεσμο σε κάθε σημείωση.",
};

export function notesRequestLocale(
  locale: string | null | undefined,
): AppRequestLocale {
  return isAppRequestLocale(locale) ? locale : "en";
}

export function notesCheckboxCopy(
  locale: string | null | undefined,
): NotesCheckboxCopy {
  return CHECKBOX[notesRequestLocale(locale)];
}

/**
 * Server catalog lookup. `clientText` and `clientTextKey` are accepted and
 * discarded so a tampered body cannot replace the sentence that was shown.
 */
export function resolveNotesCheckboxText(input: {
  locale: string | null | undefined;
  clientText?: string | null;
  clientTextKey?: string | null;
  /** Kept when a prior server write already stored the catalog sentence. */
  storedText?: string | null;
}): string {
  void input.clientText;
  void input.clientTextKey;
  const stored = input.storedText?.trim();
  if (stored) return stored;
  return notesCheckboxCopy(input.locale).text;
}

export function notesVerifyParagraph(
  locale: string | null | undefined,
): string {
  return VERIFY_PARAGRAPH[notesRequestLocale(locale)];
}

export function splitNotesCheckboxText(
  text: string,
  linkLabel: string,
): { before: string; linkLabel: string; after: string } {
  const token = `[${linkLabel}]`;
  const index = text.indexOf(token);
  if (index < 0) return { before: text, linkLabel, after: "" };
  return {
    before: text.slice(0, index),
    linkLabel,
    after: text.slice(index + token.length),
  };
}
