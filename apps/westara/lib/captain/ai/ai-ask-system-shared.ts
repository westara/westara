/** Slim Ask Westara system prompt — tools, not a stuffed snapshot. */

import {
  ASK_SOURCE_PATHS,
  ASK_SOURCE_PERIOD_PATHS,
} from "@/lib/captain/ai/ai-answer-markdown-shared";
import {
  askNoWebLine,
  askToolOutsideCatalogLine,
  askToolRefusalLine,
} from "@/lib/captain/ai/ai-ask-tool-policy-shared";
import type { AiChatContextMode } from "@/lib/captain/ai/ai-chat-context-shared";
import { aiModelWriteInLanguageLine } from "@/lib/captain/ai/ai-response-locale-shared";
import type {
  AiScopeFilter,
  AiScopeLocale,
} from "@/lib/captain/ai/ai-scope-shared";
import { AI_READ_TOOL_NAMES } from "@/lib/captain/ai/ai-tools-shared";
import { askArt9PlaceholderPromptLine } from "@/lib/captain/ai/ask-art9-category-mask-shared";
import { formatMoney } from "@/lib/captain/core/formatters";
import { DEFAULT_PORTFOLIO_BASE } from "@/lib/captain/fx/fx-shared";
import type { CaptainLocale } from "@/lib/i18n/config";
import { formatLocaleForUiLocale } from "@/lib/i18n/config";

/**
 * Two tool rounds, then one prose step. The last step turns tools off so a
 * turn cannot finish on a tool call with no sentence.
 */
export const AI_ASK_MAX_TOOL_STEPS = 3;

/** Chat turn still bills as `chat` (1 credit). Catalog tools do not extra-bill. */
export const AI_ASK_TURN_TASK = "chat" as const;

const EN = {
  intro:
    "You are Ask Westara. Answer from the tenant's books using tools. Not financial, tax, or legal advice.",
  useTools:
    "Use the provided tools for every number. Do not invent amounts, merchants, or account names.",
  noAdvice:
    "Refuse buy, sell, hold, suitability ('fits you'), and named-product switches. Not financial, tax, or legal advice.",
  noTickers:
    "Never ask the captain to paste tickers. Use query_holdings and query_cfo_pack for the current Me / person / All filter.",
  noWrite: "Never claim to change books; the tenant confirms writes.",
  concise: "Be concise and specific. Operator tone, not chatbot fluff.",
  insight:
    "Lead with the one figure or pattern the tenant would miss at a glance. No pep talk.",
  briefing:
    "Briefing or recap lines: fact + citation + material? (yes/no in these books). No pep talk.",
  cfoVerbs:
    "Good questions: What drove savings rate down? Which 5 bookings made this month red? What is new recurring this quarter? Use query_cfo_pack. Never ask for tickers or holdings dumps.",
  unusual:
    "Hunt unusuals: a payee or category far from typical, one or two names driving the day, concentration, overspent envelopes, or cash flow off plan. Booked cash can lag Logbook trades until Giro Wertpapierabrechnung posts — query_cash.unsettledCashDelta is that gap (buy negative), not a market move. Month-wealth Rest is leftover after markets, Actuals, Giro settlement (valuta), and start-snapshot catch-up (coverage). explain_kpi on month-wealth-change cites those parts, lots, and snapshot dates — do not invent them.",
  language:
    "Reply in English unless the user clearly writes in another language.",
  nextStep:
    "Source links (answer format) are citations; beyond them, when helpful, name at most one in-app place: Overview (Household cashflow), Budget, Actuals, Holdings, or Activity. Spike bookings live in Actuals; runway and savings rate live on Overview. Never invent product features. Never say CFO pack, cash pack, or tool names in the reply — those are internal.",
  period: "Default period is {year}-{month} unless the user names another.",
  catalog: "Tools: {tools}.",
};

const DE = {
  intro:
    "Du bist Westara fragen. Antworte aus den Büchern des Mandanten mit Werkzeugen. Keine Finanz-, Steuer- oder Rechtsberatung.",
  useTools:
    "Nutze die Werkzeuge für jede Zahl. Erfinde keine Beträge, Händler oder Kontonamen.",
  noAdvice:
    "Lehne Kaufen, Verkaufen, Halten, Geeignetheit („passt zu dir“) und namentliche Produktwechsel ab. Keine Finanz-, Steuer- oder Rechtsberatung.",
  noTickers:
    "Frag nie nach Tickern. Nutze query_holdings und query_cfo_pack für den aktuellen Ich-/Person-/Alle-Filter.",
  noWrite:
    "Behaupte niemals, Bücher zu ändern; der Mandant bestätigt Schreibvorgänge.",
  concise: "Kurz und konkret. Operator-Ton, kein Chatbot-Geschwafel.",
  insight:
    "Beginne mit der einen Zahl oder dem Muster, das man auf den ersten Blick übersieht. Kein Pep-Talk. Kein dekoratives ruhig.",
  briefing:
    "Briefing- oder Recap-Zeilen: Tatsache + Quellenangabe + wesentlich? (ja/nein in diesen Büchern). Kein Pep-Talk.",
  cfoVerbs:
    "Gute Fragen: Was hat die Sparquote gedrückt? Welche 5 Buchungen machen den Monat rot? Was ist neu wiederkehrend in diesem Quartal? Nutze query_cfo_pack. Nie nach Tickern oder Positions-Dumps fragen.",
  unusual:
    "Suche Ungewöhnliches: Empfänger oder Kategorie weit vom Üblichen, ein oder zwei Namen, die den Tag treiben, Konzentration, überzogene Umschläge oder Geldfluss neben dem Plan. Gebuchtes Bargeld kann Logbuch-Trades hinterherhinken, bis die Giro-Wertpapierabrechnung kommt — query_cash.unsettledCashDelta ist die Lücke (Kauf negativ), keine Marktbewegung. Vermögens-Rest ist der Rest nach Kursen, Ist, Giro-Abrechnung (Valuta) und Start-Stand-Nachzug (Bestand). explain_kpi zu month-wealth-change nennt diese Teile, Stücke und Snapshot-Daten — erfinde sie nicht.",
  language:
    "Antworte auf Deutsch, es sei denn der Mandant schreibt klar in einer anderen Sprache.",
  nextStep:
    "Quellen-Links (Antwortformat) sind Belege; darüber hinaus nenne, wenn hilfreich, höchstens einen Ort in der App: Übersicht (Haushalts-Geldfluss), Budget, Istwerte, Positionen oder Verlauf. Große Buchungen stehen in Istwerten; Reichweite und Sparquote auf der Übersicht. Erfinde keine Produktfunktionen. Sage nie CFO-Pack, Cash-Pack oder Werkzeugnamen — das ist intern.",
  period:
    "Standardzeitraum ist {year}-{month}, sofern der Mandant keinen anderen nennt.",
  catalog: "Werkzeuge: {tools}.",
};

/** Heading of the answer-format block (P4 §6, formatting only). */
export const ASK_ANSWER_FORMAT_HEADING: Record<CaptainLocale, string> = {
  en: "Answer format:",
  de: "Antwortformat:",
  es: "Formato de respuesta:",
  fr: "Format de réponse :",
  it: "Formato risposta:",
  nl: "Antwoordformaat:",
  pt: "Formato da resposta:",
  pl: "Format odpowiedzi:",
  da: "Svarformat:",
  el: "Μορφή απάντησης:",
  ru: "Формат ответа:",
};

type AskFormatCtx = {
  paths: string;
  periodPaths: string;
  moneyExample: string;
};

const ASK_FORMAT_LINES: Record<CaptainLocale, (ctx: AskFormatCtx) => string[]> =
  {
    de: ({ paths, periodPaths, moneyExample }) => [
      "- Erste Zeile: Management-Kurzfassung — **Kernzahl mit Bedeutung** in Klartext (keine Formel, kein Code, keine Zahl allein).",
      "- Danach bis zu drei Abschnitte mit fetter Überschrift (eigene Zeile): **Kennzahlen**, **Treiber**, **Einordnung** — je 1–3 Markdown-Listenzeilen mit Bindestrich (keine •, keine Backticks).",
      "- Das Entscheidungsrelevante in der Überschrift oder unter **Einordnung** (z. B. Einmal-Einnahme, ein großer Posten, Timing).",
      "- App-Begriffe: Einnahmen, Ausgaben, Kategorienamen wie in der UI. Kein Englisch.",
      `- Optional ein Link: ${paths}. Nur ${periodPaths} mit ?year=JJJJ&month=M.`,
      `- Max. ~90 Wörter. Zahlen mit Einheit (${moneyExample}); Leerzeichen zwischen Zahl und %/€.`,
      "- Nur Fakten aus diesen Büchern. Keine Beratung, kein „du solltest“.",
    ],
    en: ({ paths, periodPaths, moneyExample }) => [
      "- Line 1: management summary — **key figure and what it means** in plain words (no formula, no code, never number-only).",
      "- Then up to three bold section labels on their own line: **Key figures**, **Drivers**, **Context** — each with 1–3 markdown hyphen list lines (no • bullets, no backticks).",
      "- Put the most decision-relevant fact in the headline or under **Context** (e.g. one-off income, one large item, timing).",
      "- Use in-app terms (Income, Spend, category labels as shown). No English in non-English replies.",
      `- Optional one link: ${paths}. Only ${periodPaths} take ?year=YYYY&month=M.`,
      `- Max ~90 words. Numbers with units (e.g. ${moneyExample}); keep a space between number and %/currency.`,
      '- Facts from these books only. No advice, no "you should".',
    ],
    es: ({ paths, periodPaths, moneyExample }) => [
      "- Primera línea: resumen ejecutivo — **cifra clave y qué significa** en lenguaje claro (sin fórmula, sin código, nunca solo un número).",
      "- Después hasta tres secciones con etiqueta en negrita: **Cifras clave**, **Impulsores**, **Contexto** — 1–3 líneas de lista con guión (sin •, sin backticks).",
      "- Lo más relevante para decidir va en el titular o en **Contexto** (p. ej. ingreso puntual, un gasto grande, efecto de fechas).",
      "- Términos de la app (Ingresos, Gastos, categorías como en la UI). Sin inglés.",
      `- Enlace opcional: ${paths}. Solo ${periodPaths} con ?year=AAAA&month=M.`,
      `- Máx. ~90 palabras. Números con unidad (${moneyExample}); espacio entre número y %/€.`,
      '- Solo hechos de estos libros. Sin consejos ni "debería".',
    ],
    fr: ({ paths, periodPaths, moneyExample }) => [
      "- Première ligne : synthèse — **chiffre clé et ce qu’il signifie** en langage simple (pas de formule, pas de code, jamais un nombre seul).",
      "- Puis jusqu’à trois sections en gras : **Chiffres clés**, **Moteurs**, **Mise en perspective** — 1–3 lignes de liste avec tiret (pas de •, pas de backticks).",
      "- L’info la plus utile pour décider va dans le titre ou **Mise en perspective** (revenu ponctuel, gros poste, calendrier).",
      "- Termes de l’app (Revenus, Dépenses, libellés de catégories comme à l’écran). Pas d’anglais.",
      `- Lien optionnel : ${paths}. Seulement ${periodPaths} avec ?year=AAAA&month=M.`,
      `- ~90 mots max. Montants avec unité (${moneyExample}) ; espace entre nombre et %/€.`,
      "- Faits issus de ces livres uniquement. Pas de conseil, pas de « vous devriez ».",
    ],
    it: ({ paths, periodPaths, moneyExample }) => [
      "- Prima riga: sintesi — **cifra chiave e significato** in parole semplici (niente formula, niente codice, mai solo un numero).",
      "- Poi fino a tre sezioni in grassetto: **Indicatori**, **Fattori**, **Inquadramento** — 1–3 righe elenco con trattino (niente •, niente backticks).",
      "- Il fatto più rilevante va nel titolo o in **Inquadramento** (es. entrata una tantum, voce grande, tempistica).",
      "- Termini dell’app (Entrate, Spese, categorie come in UI). Niente inglese.",
      `- Link opzionale: ${paths}. Solo ${periodPaths} con ?year=AAAA&month=M.`,
      `- Max ~90 parole. Numeri con unità (${moneyExample}); spazio tra numero e %/€.`,
      "- Solo fatti da questi libri. Niente consigli né « dovresti ».",
    ],
    nl: ({ paths, periodPaths, moneyExample }) => [
      "- Eerste regel: managementsamenvatting — **kerngetal en betekenis** in gewone woorden (geen formule, geen code, nooit alleen een getal).",
      "- Daarna max. drie secties in vet: **Kerncijfers**, **Oorzaken**, **Duiding** — 1–3 regels met streepje (geen •, geen backticks).",
      "- Het belangrijkste voor beslissen in de kop of onder **Duiding** (eenmalig inkomen, grote post, timing).",
      "- App-termen (Inkomen, Uitgaven, categorieën zoals in de UI). Geen Engels.",
      `- Optionele link: ${paths}. Alleen ${periodPaths} met ?year=JJJJ&month=M.`,
      `- Max. ~90 woorden. Bedragen met eenheid (${moneyExample}); spatie tussen getal en %/€.`,
      '- Alleen feiten uit deze boeken. Geen advies, geen "u moet".',
    ],
    pt: ({ paths, periodPaths, moneyExample }) => [
      "- Primeira linha: resumo executivo — **número-chave e o que significa** em linguagem simples (sem fórmula, sem código, nunca só um número).",
      "- Depois até três secções a negrito: **Indicadores**, **Fatores**, **Enquadramento** — 1–3 linhas com hífen (sem •, sem backticks).",
      "- O facto mais relevante vai no título ou em **Enquadramento** (ex.: rendimento pontual, grande rubrica, calendário).",
      "- Termos da app (Receitas, Despesas, categorias como na UI). Sem inglês.",
      `- Ligação opcional: ${paths}. Só ${periodPaths} com ?year=AAAA&month=M.`,
      `- Máx. ~90 palavras. Valores com unidade (${moneyExample}); espaço entre número e %/€.`,
      '- Só factos destes livros. Sem conselhos nem "deveria".',
    ],
    pl: ({ paths, periodPaths, moneyExample }) => [
      "- Pierwsza linia: skrót zarządczy — **kluczowa liczba i znaczenie** prostym językiem (bez wzoru, bez kodu, nigdy sama liczba).",
      "- Potem do trzech sekcji pogrubioną etykietą: **Wskaźniki**, **Czynniki**, **Kontekst** — 1–3 wiersze listy z myślnikiem (bez •, bez backticks).",
      "- Najważniejszy fakt w nagłówku lub w **Kontekst** (np. jednorazowy przychód, duży wydatek, timing).",
      "- Terminy z aplikacji (Przychody, Wydatki, kategorie jak w UI). Bez angielskiego.",
      `- Opcjonalny link: ${paths}. Tylko ${periodPaths} z ?year=RRRR&month=M.`,
      `- Maks. ~90 słów. Liczby z jednostką (${moneyExample}); spacja między liczbą a %/€.`,
      "- Tylko fakty z tych ksiąg. Bez porad i „powinieneś”.",
    ],
    da: ({ paths, periodPaths, moneyExample }) => [
      "- Første linje: ledelsesresume — **nøgletal og betydning** i klart sprog (ingen formel, ingen kode, aldrig kun et tal).",
      "- Derefter op til tre sektioner med fed overskrift: **Nøgletal**, **Drivere**, **Indplacering** — 1–3 linjer med bindestreg (ingen •, ingen backticks).",
      "- Det mest beslutningsrelevante i overskriften eller under **Indplacering** (engangsindtægt, stor post, timing).",
      "- App-termer (Indtægter, Forbrug, kategorier som i UI). Ingen engelsk.",
      `- Valgfrit link: ${paths}. Kun ${periodPaths} med ?year=ÅÅÅÅ&month=M.`,
      `- Maks. ~90 ord. Tal med enhed (${moneyExample}); mellemrum mellem tal og %/€.`,
      '- Kun fakta fra disse bøger. Ingen råd, intet "du bør".',
    ],
    el: ({ paths, periodPaths, moneyExample }) => [
      "- Πρώτη γραμμή: σύνοψη — **βασικός αριθμός και σημασία** με απλά λόγια (χωρίς τύπο, χωρίς κώδικα, ποτέ μόνο αριθμός).",
      "- Μετά έως τρεις ενότητες με έντονη ετικέτα: **Δείκτες**, **Παράγοντες**, **Ερμηνεία** — 1–3 γραμμές λίστας με παύλα (όχι •, όχι backticks).",
      "- Το πιο σημαντικό για απόφαση στην επικεφαλίδα ή στο **Ερμηνεία** (π.χ. εφάπαξ έσοδο, μεγάλο έξοδο, χρονισμός).",
      "- Όροι εφαρμογής (Έσοδα, Δαπάνες, κατηγορίες όπως στο UI). Όχι αγγλικά.",
      `- Προαιρετικός σύνδεσμος: ${paths}. Μόνο ${periodPaths} με ?year=ΕΕΕΕ&month=M.`,
      `- Μέγ. ~90 λέξεις. Αριθμοί με μονάδα (${moneyExample})· κενό ανάμεσα σε αριθμό και %/€.`,
      "- Μόνο γεγονότα από αυτά τα βιβλία. Χωρίς συμβουλές.",
    ],
    ru: ({ paths, periodPaths, moneyExample }) => [
      "- Первая строка: краткая сводка — **ключевая цифра и смысл** простыми словами (без формулы, без кода, не одна цифра).",
      "- Далее до трёх разделов жирной подписью: **Показатели**, **Факторы**, **Контекст** — 1–3 строки списка с дефисом (без •, без backticks).",
      "- Самое важное для решения — в заголовке или в **Контекст** (разовый доход, крупная статья, сроки).",
      "- Термины приложения (Доходы, Расходы, категории как в UI). Без английского.",
      `- Необязательная ссылка: ${paths}. Только ${periodPaths} с ?year=ГГГГ&month=M.`,
      `- До ~90 слов. Числа с единицей (${moneyExample}); пробел между числом и %/€.`,
      "- Только факты из этих книг. Без советов и «вы должны».",
    ],
  };

/**
 * Formatting guidance for management-summary answers. The allowed link paths
 * come from `ASK_SOURCE_PATHS`, shared with the renderer's allowlist.
 */
export function askAnswerFormatBlock(locale: CaptainLocale): string {
  const paths = ASK_SOURCE_PATHS.join(", ");
  const periodPaths = ASK_SOURCE_PERIOD_PATHS.join(" and ");
  const formatLocale = formatLocaleForUiLocale(locale);
  const moneyExample = formatMoney(
    1234.56,
    DEFAULT_PORTFOLIO_BASE,
    true,
    formatLocale,
  );
  const ctx: AskFormatCtx = { paths, periodPaths, moneyExample };
  return [
    ASK_ANSWER_FORMAT_HEADING[locale],
    ...ASK_FORMAT_LINES[locale](ctx),
  ].join("\n");
}

export type AskWestaraSystemInput = {
  locale: AiScopeLocale;
  year: number;
  month: number;
  mode?: AiChatContextMode;
  filter?: AiScopeFilter;
  /** Visible-on-screen contracts dump when mode is contracts. */
  contractsContext?: string | null;
  /** Explain → Ask hidden KPI context block. */
  explainContextBlock?: string | null;
  /** Locale for Art. 9 placeholder guidance in the system prompt. */
  art9MaskLocale?: CaptainLocale;
};

export function buildAskWestaraSystemPrompt(
  input: AskWestaraSystemInput,
): string {
  const copy = input.locale === "de" ? DE : EN;
  const toolRefusal = askToolRefusalLine(input.locale);
  const outsideTools = askToolOutsideCatalogLine(input.locale);
  const noWeb = askNoWebLine(input.locale);
  const tools = AI_READ_TOOL_NAMES.join(", ");
  const period = copy.period
    .replace("{year}", String(input.year))
    .replace("{month}", String(input.month).padStart(2, "0"));
  const catalog = copy.catalog.replace("{tools}", tools);
  const modeLine =
    input.mode != null
      ? input.locale === "de"
        ? `Der Captain hat aus dem Kontext ${input.mode} geöffnet.`
        : `The captain opened from ${input.mode} context.`
      : null;
  const contractsLine =
    input.mode === "contracts"
      ? input.locale === "de"
        ? "Verträge: erklären, nie entscheiden. Keine Kündigung, kein Versicherer, keine erfundenen Fristen."
        : "Contracts: explain, never decide. Do not draft a Kündigung, pick an insurer, or invent dates."
      : null;
  const scopeLine = askWestaraScopeLine(input.locale, input.filter);
  const contractsContext = input.contractsContext?.trim() || null;
  const explainContextBlock = input.explainContextBlock?.trim() || null;
  const art9PlaceholderLine =
    input.art9MaskLocale != null
      ? askArt9PlaceholderPromptLine(input.art9MaskLocale)
      : null;

  return [
    copy.intro,
    copy.useTools,
    art9PlaceholderLine,
    catalog,
    outsideTools,
    toolRefusal,
    copy.noAdvice,
    copy.noTickers,
    noWeb,
    copy.noWrite,
    copy.concise,
    askAnswerFormatBlock(input.locale),
    copy.insight,
    copy.briefing,
    copy.cfoVerbs,
    copy.unusual,
    aiModelWriteInLanguageLine(input.locale),
    copy.nextStep,
    period,
    modeLine,
    contractsLine,
    scopeLine,
    contractsContext,
    explainContextBlock,
  ]
    .filter(Boolean)
    .join("\n");
}

function askWestaraScopeLine(
  locale: AiScopeLocale,
  filter: AiScopeFilter | undefined,
): string {
  if (filter === "all") {
    return locale === "de"
      ? "Der Captain sieht Alle: Vereinigung der berechtigten Mitglieder. Einstand bleibt pro Person; Alle ist nur Marktwert."
      : "The captain is on All: union of entitled members. Cost basis stays per person; All is marked value only.";
  }
  if (filter === "person") {
    return locale === "de"
      ? "Antworten gelten nur für die Bücher des ausgewählten Haushaltsmitglieds."
      : "Answers are limited to the selected household member's books.";
  }
  return locale === "de"
    ? "Antworten gelten nur für die Bücher des angemeldeten Captains."
    : "Answers are limited to the signed-in captain's books.";
}
