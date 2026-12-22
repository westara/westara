/**
 * Legal 1b / 1c — AI pause line and credit-cost table.
 * DE and EN are verbatim. Other locales translate the meaning.
 * Credits are a monthly allowance. No euro amounts in the credit table.
 * `fixedPrice` is the Legal monthly or yearly price sentence.
 * `ownKey` is Help only.
 */

export const AI_CREDIT_COST_LOCALES = [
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

export type AiCreditCostLocale = (typeof AI_CREDIT_COST_LOCALES)[number];

export type AiCreditCostCopy = {
  pause: string;
  title: string;
  rows: ReadonlyArray<readonly [string, string]>;
  foot: string;
  /** Help only. Names xAI because Legal requires that sentence. */
  ownKey: string;
  /** Fixed monthly or yearly price. Shown on /plans and in the tariffs FAQ. */
  fixedPrice: string;
};

export const AI_CREDIT_COST: Record<AiCreditCostLocale, AiCreditCostCopy> = {
  de: {
    pause:
      "KI-Credits sind im Preis enthalten. Ist dein Kontingent aufgebraucht, pausiert die KI bis zum 1. des nächsten Monats. Westara berechnet dafür keine Zusatzkosten.",
    title:
      "So viele Credits verbraucht eine Aktion (Credits sind ein monatliches Kontingent, kein Geld)",
    rows: [
      ["Frage an Westara", "1"],
      ["KI-Einblick", "1"],
      ["Budget-Analyse", "2"],
      ["Bank-CSV-Analyse", "3"],
      ["Aktienanalyse", "5"],
      ["Regel- und Zuordnungsvorschläge", "1"],
      ["Automatische Hinweise „Neu für dich“", "0"],
    ],
    foot: "Solo: 200 Credits pro Person und Monat. Familie: 300 Credits pro Haushalt und Monat, gemeinsam. Nicht genutzte Credits verfallen am Monatsende; sie haben keinen Geldwert und werden nicht ausgezahlt.",
    ownKey:
      "Nutzt du einen eigenen xAI-Schlüssel, rechnet xAI direkt mit dir ab.",
    fixedPrice:
      "Fester Monats- oder Jahrespreis – keine nutzungsabhängigen Gebühren.",
  },
  en: {
    pause:
      "AI credits are included in the price. When your allowance is used up, AI pauses until the 1st of next month. Westara doesn't charge anything extra.",
    title:
      "Credits used per action (credits are a monthly allowance, not money)",
    rows: [
      ["Question to Westara", "1"],
      ["AI insight", "1"],
      ["Budget analysis", "2"],
      ["Bank CSV analysis", "3"],
      ["Stock analysis", "5"],
      ["Rule and mapping suggestions", "1"],
      ['Automatic "New for you" notes', "0"],
    ],
    foot: "Solo: 200 credits per person per month. Family: 300 credits per household per month, shared. Unused credits lapse at the end of the month; they have no cash value and are not paid out.",
    ownKey: "If you use your own xAI key, xAI bills you directly.",
    fixedPrice: "Fixed monthly or yearly price – no usage-based fees.",
  },
  es: {
    pause:
      "Los créditos de IA están incluidos en el precio. Cuando se agote su contingente, la IA se pausa hasta el día 1 del mes siguiente. Westara no cobra nada adicional por ello.",
    title:
      "Créditos que consume cada acción (los créditos son un contingente mensual, no dinero)",
    rows: [
      ["Pregunta a Westara", "1"],
      ["Perspectiva de IA", "1"],
      ["Análisis del presupuesto", "2"],
      ["Análisis de CSV bancario", "3"],
      ["Análisis de acciones", "5"],
      ["Sugerencias de reglas y asignaciones", "1"],
      ["Avisos automáticos «Nuevo para usted»", "0"],
    ],
    foot: "Solo: 200 créditos por persona y mes. Familia: 300 créditos por hogar y mes, compartidos. Los créditos no usados caducan al final del mes; no tienen valor en dinero y no se pagan.",
    ownKey: "Si utiliza su propia clave de xAI, xAI le factura directamente.",
    fixedPrice: "Precio mensual o anual fijo: sin cargos según el uso.",
  },
  it: {
    pause:
      "I crediti di IA sono inclusi nel prezzo. Quando il Suo contingente è esaurito, l'IA si mette in pausa fino al 1° del mese successivo. Westara non addebita alcun costo aggiuntivo.",
    title:
      "Crediti usati per ogni azione (i crediti sono un contingente mensile, non denaro)",
    rows: [
      ["Domanda a Westara", "1"],
      ["Approfondimento IA", "1"],
      ["Analisi del budget", "2"],
      ["Analisi CSV bancario", "3"],
      ["Analisi azionaria", "5"],
      ["Suggerimenti di regole e assegnazioni", "1"],
      ["Note automatiche «Novità per Lei»", "0"],
    ],
    foot: "Solo: 200 crediti a persona al mese. Famiglia: 300 crediti per nucleo al mese, in comune. I crediti non usati decadono a fine mese; non hanno valore in denaro e non vengono pagati.",
    ownKey: "Se usa una propria chiave xAI, xAI Le fattura direttamente.",
    fixedPrice: "Prezzo mensile o annuale fisso: nessun costo in base all'uso.",
  },
  da: {
    pause:
      "KI-credits er inkluderet i prisen. Når Deres kontingent er brugt op, sættes KI på pause indtil den 1. i næste måned. Westara opkræver ikke noget ekstra for det.",
    title:
      "Så mange credits bruger en handling (credits er et månedligt kontingent, ikke penge)",
    rows: [
      ["Spørgsmål til Westara", "1"],
      ["KI-indsigt", "1"],
      ["Budgetanalyse", "2"],
      ["Bank-CSV-analyse", "3"],
      ["Aktieanalyse", "5"],
      ["Forslag til regler og tilknytning", "1"],
      ["Automatiske noter „Nyt til Dem“", "0"],
    ],
    foot: "Solo: 200 credits pr. person pr. måned. Familie: 300 credits pr. husstand pr. måned, fælles. Ubrugte credits bortfalder ved månedens udgang; de har ingen pengeværdi og udbetales ikke.",
    ownKey: "Bruger De Deres egen xAI-nøgle, afregner xAI direkte med Dem.",
    fixedPrice: "Fast måneds- eller årspris: ingen gebyrer efter forbrug.",
  },
  pl: {
    pause:
      "Kredyty AI są wliczone w cenę. Gdy Państwa limit się wyczerpie, AI wstrzymuje się do 1. dnia następnego miesiąca. Westara nie nalicza za to żadnych dodatkowych opłat.",
    title:
      "Tyle kredytów zużywa jedna czynność (kredyty to miesięczny limit, nie pieniądze)",
    rows: [
      ["Pytanie do Westara", "1"],
      ["Wgląd AI", "1"],
      ["Analiza budżetu", "2"],
      ["Analiza CSV banku", "3"],
      ["Analiza akcji", "5"],
      ["Propozycje reguł i przypisań", "1"],
      ["Automatyczne uwagi „Nowość dla Państwa“", "0"],
    ],
    foot: "Solo: 200 kredytów na osobę miesięcznie. Rodzina: 300 kredytów na gospodarstwo domowe miesięcznie, wspólnie. Niewykorzystane kredyty przepadają z końcem miesiąca; nie mają wartości pieniężnej i nie są wypłacane.",
    ownKey:
      "Jeśli używają Państwo własnego klucza xAI, xAI rozlicza się z Państwem bezpośrednio.",
    fixedPrice:
      "Stała cena miesięczna lub roczna: bez opłat zależnych od użycia.",
  },
  nl: {
    pause:
      "AI-credits zitten in de prijs. Is uw tego op, dan pauzeert de AI tot de 1e van de volgende maand. Westara rekent daar niets extra's voor.",
    title:
      "Zoveel credits verbruikt een actie (credits zijn een maandelijkse tegoed, geen geld)",
    rows: [
      ["Vraag aan Westara", "1"],
      ["AI-inzicht", "1"],
      ["Budgetanalyse", "2"],
      ["Bank-CSV-analyse", "3"],
      ["Aandelenanalyse", "5"],
      ["Voorstellen voor regels en toewijzing", "1"],
      ["Automatische notities „Nieuw voor u“", "0"],
    ],
    foot: "Solo: 200 credits per persoon per maand. Gezin: 300 credits per huishouden per maand, gedeeld. Ongebruikte credits vervallen aan het einde van de maand; ze hebben geen geldwaarde en worden niet uitbetaald.",
    ownKey:
      "Gebruikt u een eigen xAI-sleutel, dan rekent xAI rechtstreeks met u af.",
    fixedPrice: "Vaste maand- of jaarprijs: geen kosten naar gebruik.",
  },
  fr: {
    pause:
      "Les crédits d'IA sont inclus dans le prix. Lorsque votre contingent est épuisé, l'IA se met en pause jusqu'au 1er du mois suivant. Westara ne facture aucun frais supplémentaire.",
    title:
      "Crédits utilisés par action (les crédits sont un contingent mensuel, pas de l'argent)",
    rows: [
      ["Question à Westara", "1"],
      ["Aperçu IA", "1"],
      ["Analyse du budget", "2"],
      ["Analyse CSV bancaire", "3"],
      ["Analyse d'actions", "5"],
      ["Suggestions de règles et d'affectation", "1"],
      ["Notes automatiques « Nouveau pour vous »", "0"],
    ],
    foot: "Solo : 200 crédits par personne et par mois. Famille : 300 crédits par foyer et par mois, en commun. Les crédits non utilisés expirent en fin de mois ; ils n'ont aucune valeur monétaire et ne sont pas versés.",
    ownKey:
      "Si vous utilisez votre propre clé xAI, xAI vous facture directement.",
    fixedPrice: "Prix mensuel ou annuel fixe : pas de frais selon l'usage.",
  },
  pt: {
    pause:
      "Os créditos de IA estão incluídos no preço. Quando o seu contingente se esgota, a IA fica em pausa até ao dia 1 do mês seguinte. A Westara não cobra nada extra por isso.",
    title:
      "Créditos que uma ação consome (os créditos são um contingente mensal, não dinheiro)",
    rows: [
      ["Pergunta à Westara", "1"],
      ["Análise de IA", "1"],
      ["Análise do orçamento", "2"],
      ["Análise de CSV bancário", "3"],
      ["Análise de ações", "5"],
      ["Sugestões de regras e correspondências", "1"],
      ["Notas automáticas «Novidade para si»", "0"],
    ],
    foot: "Solo: 200 créditos por pessoa e mês. Família: 300 créditos por agregado e mês, em conjunto. Os créditos não usados caducam no fim do mês; não têm valor em dinheiro e não são pagos.",
    ownKey: "Se usar a sua própria chave xAI, a xAI fatura-lhe diretamente.",
    fixedPrice: "Preço mensal ou anual fixo: sem taxas conforme o uso.",
  },
  ru: {
    pause:
      "Кредиты ИИ входят в цену. Когда ваш лимит исчерпан, ИИ ставится на паузу до 1-го числа следующего месяца. Westara не берёт за это доплату.",
    title:
      "Сколько кредитов тратит действие (кредиты — это месячный лимит, не деньги)",
    rows: [
      ["Вопрос Westara", "1"],
      ["Обзор ИИ", "1"],
      ["Анализ бюджета", "2"],
      ["Анализ банковского CSV", "3"],
      ["Анализ акций", "5"],
      ["Предложения правил и сопоставлений", "1"],
      ["Автоматические заметки «Новое для вас»", "0"],
    ],
    foot: "Solo: 200 кредитов на человека в месяц. Семья: 300 кредитов на домохозяйство в месяц, общие. Неиспользованные кредиты сгорают в конце месяца; у них нет денежной стоимости, и они не выплачиваются.",
    ownKey:
      "Если вы используете собственный ключ xAI, xAI выставляет счёт вам напрямую.",
    fixedPrice:
      "Фиксированная цена за месяц или год: без платы за использование.",
  },
  el: {
    pause:
      "Οι πιστώσεις AI περιλαμβάνονται στην τιμή. Όταν εξαντληθεί το όριό σας, η AI σταματά μέχρι την 1η του επόμενου μήνα. Η Westara δεν χρεώνει τίποτα επιπλέον.",
    title:
      "Πόσες πιστώσεις καταναλώνει μια ενέργεια (οι πιστώσεις είναι μηνιαίο όριο, όχι χρήματα)",
    rows: [
      ["Ερώτηση στη Westara", "1"],
      ["Ενόραση AI", "1"],
      ["Ανάλυση προϋπολογισμού", "2"],
      ["Ανάλυση τραπεζικού CSV", "3"],
      ["Ανάλυση μετοχών", "5"],
      ["Προτάσεις κανόνων και αντιστοίχισης", "1"],
      ["Αυτόματες σημειώσεις «Νέο για εσάς»", "0"],
    ],
    foot: "Solo: 200 πιστώσεις ανά άτομο τον μήνα. Οικογένεια: 300 πιστώσεις ανά νοικοκυριό τον μήνα, από κοινού. Οι πιστώσεις που δεν χρησιμοποιούνται λήγουν στο τέλος του μήνα· δεν έχουν χρηματική αξία και δεν πληρώνονται.",
    ownKey:
      "Αν χρησιμοποιείτε δικό σας κλειδί xAI, η xAI σάς τιμολογεί απευθείας.",
    fixedPrice:
      "Σταθερή μηνιαία ή ετήσια τιμή: χωρίς χρεώσεις ανάλογα με τη χρήση.",
  },
};

export function aiCreditCostFor(locale: string): AiCreditCostCopy {
  if (locale in AI_CREDIT_COST) {
    return AI_CREDIT_COST[locale as AiCreditCostLocale];
  }
  return AI_CREDIT_COST.en;
}

/** Help answer tail: pause, own-key line, then the credit table and footnote. */
export function aiCreditHelpBlock(locale: string): string {
  const copy = aiCreditCostFor(locale);
  const table = copy.rows
    .map(([action, credits]) => `| ${action} | ${credits} |`)
    .join("\n");
  return `${copy.pause}\n\n${copy.ownKey}\n\n**${copy.title}**\n\n${table}\n\n${copy.foot}`;
}

/** Exact own-key sentences. The Help vendor ban skips only these. */
export function aiCreditOwnKeyLines(): readonly string[] {
  return AI_CREDIT_COST_LOCALES.map((locale) => AI_CREDIT_COST[locale].ownKey);
}
