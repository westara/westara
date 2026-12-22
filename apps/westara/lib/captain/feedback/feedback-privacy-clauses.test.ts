import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const REPO = path.join(process.cwd(), "../..");

const LEGAL_DE = [
  "Feedback, das Sie in der App senden, mit der Seite, von der es kam, und Ihrem Wunsch nach einer Antwort",
  "Bearbeitung und, auf Wunsch, Beantwortung Ihres Feedbacks (lit. b und f).",
  "Feedback aus der App: bis zur Erledigung, höchstens 12 Monate",
  "Öffentliche Hilfe-Seiten: nur der Artikel und Ja oder Nein, plus ein Hash der IP-Adresse statt der Adresse selbst. Eine neue Angabe zum selben Artikel ersetzt die alte.",
] as const;

const LEGAL_EN = [
  "feedback you send in the app, with the page it came from and whether you want a reply",
  "handling your feedback and, if you wish, replying to it ((b) and (f)).",
  "In-app feedback: until handled, at most 12 months",
  "Public help pages: only the article and yes or no, plus a hash of the IP address instead of the address. A new vote on the same article replaces the old one.",
] as const;

const LEGAL_RU = [
  "отзывы, которые вы отправляете в приложении, со страницей, с которой они отправлены, и вашим желанием получить ответ",
  "обработка ваших отзывов и, по вашему желанию, ответ на них ((b) и (f)).",
  "Отзывы из приложения: до обработки, не более 12 месяцев",
  "Публичные страницы помощи: только статья и да или нет, плюс хеш IP-адреса вместо самого адреса. Новый ответ по той же статье заменяет прежний.",
] as const;

const SESSION_PHRASES = [
  "Sitzungs- und Sicherheitsdaten",
  "Showing and managing your active sessions",
  "Данные сеансов и безопасности",
] as const;

describe("in-app feedback privacy clauses", () => {
  it("uses Legal's DE, EN, and RU wording and keeps the sessions texts", () => {
    const legal = readFileSync(
      path.join(REPO, "packages/marketing-shared/src/legal-content-shared.ts"),
      "utf8",
    );
    for (const phrase of [...LEGAL_DE, ...LEGAL_EN, ...LEGAL_RU]) {
      expect(legal).toContain(phrase);
    }
    for (const phrase of SESSION_PHRASES) {
      expect(legal).toContain(phrase);
    }
  });

  it("translates the same three clauses for every other live privacy locale", () => {
    const fr = readFileSync(
      path.join(
        REPO,
        "packages/marketing-shared/src/legal-content-fr-shared.ts",
      ),
      "utf8",
    );
    expect(fr).toContain(
      "les retours que vous envoyez dans l’app, avec la page d’où ils viennent et votre souhait d’une réponse",
    );
    expect(fr).toContain(
      "traitement et, si vous le souhaitez, réponse à votre retour (lit. b et f).",
    );
    expect(fr).toContain(
      "Retour dans l’app : jusqu’au traitement, au plus 12 mois",
    );
    expect(fr).toContain(
      "Pages d’aide publiques : seulement l’article et oui ou non, plus un hash de l’adresse IP à la place de l’adresse. Un nouveau vote sur le même article remplace l’ancien.",
    );
    expect(fr).toContain("sessions actives");

    const rows: Record<string, readonly string[]> = {
      da: [
        "Feedback fra appen: indtil det er behandlet, højst 12 måneder",
        "Offentlige hjælpesider: kun artiklen og ja eller nej, plus et hash af IP-adressen i stedet for selve adressen. En ny stemme på samme artikel erstatter den gamle.",
      ],
      el: [
        "Σχόλια από την εφαρμογή: μέχρι τη διεκπεραίωση, το πολύ 12 μήνες",
        "Δημόσιες σελίδες βοήθειας: μόνο το άρθρο και ναι ή όχι, μαζί με ένα hash της διεύθυνσης IP αντί για την ίδια τη διεύθυνση. Μια νέα ψήφος στο ίδιο άρθρο αντικαθιστά την παλιά.",
      ],
      es: [
        "Comentarios en la app: hasta su tramitación, como máximo 12 meses",
        "Páginas de ayuda públicas: solo el artículo y sí o no, más un hash de la dirección IP en lugar de la dirección. Un voto nuevo sobre el mismo artículo sustituye al anterior.",
      ],
      it: [
        "Feedback dall’app: fino all’evasione, al massimo 12 mesi",
        "Pagine di aiuto pubbliche: solo l’articolo e sì o no, più un hash dell’indirizzo IP al posto dell’indirizzo. Un nuovo voto sullo stesso articolo sostituisce il precedente.",
      ],
      nl: [
        "Feedback uit de app: tot de afhandeling, hoogstens 12 maanden",
        "Openbare hulppagina’s: alleen het artikel en ja of nee, plus een hash van het IP-adres in plaats van het adres. Een nieuwe stem op hetzelfde artikel vervangt de oude.",
      ],
      pl: [
        "Opinie z aplikacji: do załatwienia, najwyżej 12 miesięcy",
        "Publiczne strony pomocy: tylko artykuł oraz tak lub nie, plus skrót adresu IP zamiast samego adresu. Nowy głos przy tym samym artykule zastępuje poprzedni.",
      ],
      pt: [
        "Comentários na aplicação: até à conclusão, no máximo 12 meses",
        "Páginas de ajuda públicas: só o artigo e sim ou não, mais um hash do endereço IP em vez do endereço. Um voto novo no mesmo artigo substitui o anterior.",
      ],
    };
    for (const [locale, phrases] of Object.entries(rows)) {
      const json = readFileSync(
        path.join(
          REPO,
          "packages/marketing-shared/content/legal",
          `${locale}.json`,
        ),
        "utf8",
      );
      for (const row of phrases) expect(json).toContain(row);
      expect(json).not.toContain("Sitzungs- und Sicherheitsdaten");
    }
  });
});
