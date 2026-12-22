/** Three example questions for the Ask empty state. Not advice. */

const EXAMPLES = {
  de: [
    "Was ist diesen Monat noch übrig?",
    "Welche Fixkosten gehen als Nächstes ab?",
    "Wie stehen Girokonto und Depot zusammen?",
  ],
  en: [
    "What's left this month?",
    "Which fixed costs go out next?",
    "How do checking and the portfolio sit together?",
  ],
  es: [
    "¿Qué queda este mes?",
    "¿Qué gastos fijos salen ahora?",
    "¿Cómo quedan su cuenta y su cartera juntas?",
  ],
  fr: [
    "Que reste-t-il ce mois-ci ?",
    "Quels frais fixes partent ensuite ?",
    "Comment se tiennent votre compte et votre portefeuille ?",
  ],
  it: [
    "Quanto resta questo mese?",
    "Quali costi fissi escono adesso?",
    "Come stanno insieme i suoi conti e il portafoglio?",
  ],
  pt: [
    "Quanto ainda resta este mês?",
    "Quais custos fixos saem a seguir?",
    "Como ficam a sua conta e a sua carteira juntas?",
  ],
  nl: [
    "Wat blijft er deze maand over?",
    "Welke vaste kosten gaan hierna weg?",
    "Hoe staan uw betaalrekening en portefeuille samen?",
  ],
  da: [
    "Hvad er der tilbage i denne måned?",
    "Hvilke faste udgifter går ud nu?",
    "Hvordan står din konto og din portefølje sammen?",
  ],
  pl: [
    "Ile zostało w tym miesiącu?",
    "Które stałe koszty schodzą teraz?",
    "Jak stoją razem twoje konto i portfel?",
  ],
  el: [
    "Τι μένει αυτόν τον μήνα;",
    "Ποια πάγια έξοδα φεύγουν τώρα;",
    "Πώς στέκονται μαζί ο λογαριασμός και το χαρτοφυλάκιό σας;",
  ],
  ru: [
    "Сколько осталось в этом месяце?",
    "Какие постоянные расходы уходят дальше?",
    "Как вместе выглядят ваш счёт и портфель?",
  ],
} as const satisfies Record<string, readonly [string, string, string]>;

export function introAskExamples(
  locale: string,
): readonly [string, string, string] {
  if (locale in EXAMPLES) {
    return EXAMPLES[locale as keyof typeof EXAMPLES];
  }
  return EXAMPLES.en;
}
